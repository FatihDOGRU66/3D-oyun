import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  clampFiniteNumber,
  isValidAssetId,
  normalizeHexColor,
  resolveSafeAssetUrl,
  sanitizeChatText,
  sanitizePlayerName,
  sanitizeRoomId,
} from './src/game/multiplayer';
import {
  CarModelId,
  CarVariant,
  ControlMode,
  MultiplayerChatMessage,
  PlaneVariant,
  RemotePlayerState,
  RimStyle,
  SharedRoomMapState,
} from './src/game/types';

interface StoredAsset {
  id: string;
  kind: 'car' | 'map';
  format: 'glb' | 'fbx';
  name: string;
  buffer: Buffer;
  size: number;
  createdAt: number;
  lastAccessedAt: number;
}

interface ServerPlayer {
  state: RemotePlayerState;
  ws: WebSocket;
}

interface ServerRoom {
  id: string;
  players: Map<string, ServerPlayer>;
  mapState: SharedRoomMapState;
  chatHistory: MultiplayerChatMessage[];
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_ASSET_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_ASSET_CACHE_BYTES = 256 * 1024 * 1024;

const CAR_VARIANTS = new Set<CarVariant>(['coupe', 'sedan', 'suv', 'taxi', 'muscle']);
const MODEL_IDS = new Set<CarModelId>([
  'bmw_m5',
  'npc_bmw_m4',
  'npc_renault_megane',
  'coupe_sport',
  'opel_mokka',
  'mercedes_elegance',
  'shadow_aventador',
  'hyundai_ix35',
  'midnight_motorsport',
  'custom_3d',
]);
const RIM_STYLES = new Set<RimStyle>(['sport5', 'turbine', 'mesh', 'star']);
const CONTROL_MODES = new Set<ControlMode>(['car', 'foot', 'boat', 'plane']);
const PLANE_VARIANTS = new Set<PlaneVariant>(['fighter', 'airliner', 'prop', 'bizjet']);

const assetStore = new Map<string, StoredAsset>();
let totalAssetBytes = 0;

const rooms = new Map<string, ServerRoom>();

function getOrCreateRoom(roomId: string): ServerRoom {
  const id = sanitizeRoomId(roomId);
  let room = rooms.get(id);
  if (!room) {
    room = {
      id,
      players: new Map(),
      mapState: {
        mapId: 'default_city',
        customMapScale: 6,
      },
      chatHistory: [],
    };
    rooms.set(id, room);
  }
  return room;
}

function getPinnedAssetIds(): Set<string> {
  const pinned = new Set<string>();
  for (const room of rooms.values()) {
    if (isValidAssetId(room.mapState.customMapAssetId)) {
      pinned.add(room.mapState.customMapAssetId);
    }
    for (const p of room.players.values()) {
      if (isValidAssetId(p.state.customModelAssetId)) {
        pinned.add(p.state.customModelAssetId);
      }
    }
  }
  return pinned;
}

function evictAssetsIfNeeded(incomingSize: number) {
  if (totalAssetBytes + incomingSize <= MAX_TOTAL_ASSET_CACHE_BYTES) return;
  const pinned = getPinnedAssetIds();
  const candidates = Array.from(assetStore.values())
    .filter((a) => !pinned.has(a.id))
    .sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);

  for (const item of candidates) {
    if (totalAssetBytes + incomingSize <= MAX_TOTAL_ASSET_CACHE_BYTES) break;
    assetStore.delete(item.id);
    totalAssetBytes -= item.size;
  }

  // If still over budget even with pinned assets, evict oldest overall
  if (totalAssetBytes + incomingSize > MAX_TOTAL_ASSET_CACHE_BYTES) {
    const allSorted = Array.from(assetStore.values()).sort(
      (a, b) => a.lastAccessedAt - b.lastAccessedAt,
    );
    for (const item of allSorted) {
      if (totalAssetBytes + incomingSize <= MAX_TOTAL_ASSET_CACHE_BYTES) break;
      assetStore.delete(item.id);
      totalAssetBytes -= item.size;
    }
  }
}

function sanitizeIncomingPlayerState(
  raw: Record<string, unknown> | undefined,
  existing: RemotePlayerState,
): RemotePlayerState {
  if (!raw) return existing;
  const controlMode = CONTROL_MODES.has(raw.controlMode as ControlMode)
    ? (raw.controlMode as ControlMode)
    : existing.controlMode;
  const carVariant = CAR_VARIANTS.has(raw.carVariant as CarVariant)
    ? (raw.carVariant as CarVariant)
    : existing.carVariant;
  const modelId = MODEL_IDS.has(raw.modelId as CarModelId)
    ? (raw.modelId as CarModelId)
    : existing.modelId;
  const rimStyle = RIM_STYLES.has(raw.rimStyle as RimStyle)
    ? (raw.rimStyle as RimStyle)
    : existing.rimStyle;
  const planeVariant = PLANE_VARIANTS.has(raw.planeVariant as PlaneVariant)
    ? (raw.planeVariant as PlaneVariant)
    : existing.planeVariant;

  const customModelAssetId = isValidAssetId(raw.customModelAssetId)
    ? raw.customModelAssetId
    : modelId === 'custom_3d'
      ? existing.customModelAssetId
      : undefined;

  const customModelFormat =
    raw.customModelFormat === 'glb' || raw.customModelFormat === 'fbx'
      ? raw.customModelFormat
      : modelId === 'custom_3d'
        ? existing.customModelFormat
        : undefined;

  const rawUrl = typeof raw.customModelUrl === 'string' ? raw.customModelUrl : undefined;
  const safeCustomUrl =
    modelId === 'custom_3d'
      ? resolveSafeAssetUrl(customModelAssetId, rawUrl) ?? existing.customModelUrl
      : undefined;

  const customModelLabel =
    typeof raw.customModelLabel === 'string'
      ? raw.customModelLabel.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 60)
      : modelId === 'custom_3d'
        ? existing.customModelLabel
        : undefined;

  return {
    id: existing.id,
    name:
      typeof raw.name === 'string'
        ? sanitizePlayerName(raw.name, existing.id.slice(0, 4))
        : existing.name,
    controlMode,
    x: clampFiniteNumber(raw.x, -5000, 5000, existing.x),
    y: clampFiniteNumber(raw.y, -500, 3000, existing.y),
    z: clampFiniteNumber(raw.z, -5000, 5000, existing.z),
    rotation: clampFiniteNumber(raw.rotation, -100, 100, existing.rotation),
    pitch: clampFiniteNumber(raw.pitch, -3.2, 3.2, existing.pitch),
    roll: clampFiniteNumber(raw.roll, -3.2, 3.2, existing.roll),
    steerAngle: clampFiniteNumber(raw.steerAngle, -1.5, 1.5, existing.steerAngle),
    wheelSpin: clampFiniteNumber(raw.wheelSpin, -1e6, 1e6, existing.wheelSpin),
    speedKmh: clampFiniteNumber(raw.speedKmh, 0, 900, existing.speedKmh),
    isDrifting: Boolean(raw.isDrifting),
    isBraking: Boolean(raw.isBraking),
    carVariant,
    modelId,
    colorHex: normalizeHexColor(raw.colorHex, existing.colorHex),
    rimStyle,
    customModelLabel,
    customModelAssetId,
    customModelFormat,
    customModelUrl: safeCustomUrl,
    planeVariant,
  };
}

function sanitizeIncomingMapState(
  raw: Record<string, unknown> | undefined,
  senderName: string,
): SharedRoomMapState {
  if (!raw || raw.mapId !== 'custom_3d') {
    return {
      mapId: 'default_city',
      customMapScale: 6,
      sharedByName: senderName,
    };
  }
  const assetId = isValidAssetId(raw.customMapAssetId) ? raw.customMapAssetId : undefined;
  const rawUrl = typeof raw.customMapUrl === 'string' ? raw.customMapUrl : undefined;
  const safeUrl = resolveSafeAssetUrl(assetId, rawUrl);
  if (!safeUrl && !assetId) {
    return {
      mapId: 'default_city',
      customMapScale: 6,
      sharedByName: senderName,
    };
  }
  const format = raw.customMapFormat === 'fbx' ? 'fbx' : 'glb';
  const scale = clampFiniteNumber(raw.customMapScale, 0.25, 12, 6);
  const label =
    typeof raw.customMapLabel === 'string'
      ? raw.customMapLabel.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 64) ||
        'Paylaşılan Harita'
      : 'Paylaşılan Harita';
  return {
    mapId: 'custom_3d',
    customMapLabel: label,
    customMapScale: scale,
    customMapAssetId: assetId,
    customMapFormat: format,
    customMapUrl: safeUrl ?? undefined,
    sharedByName: senderName,
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: ServerRoom, payload: unknown, excludePlayerId?: string) {
  const encoded = JSON.stringify(payload);
  for (const [pid, client] of room.players.entries()) {
    if (excludePlayerId && pid === excludePlayerId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(encoded);
    }
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // Health & room summary endpoint
  app.get('/api/multiplayer/status', (_req, res) => {
    const roomSummary = Array.from(rooms.values()).map((r) => ({
      id: r.id,
      playerCount: r.players.size,
      mapId: r.mapState.mapId,
      customMapLabel: r.mapState.customMapLabel ?? null,
    }));
    res.json({ ok: true, rooms: roomSummary, cachedAssets: assetStore.size });
  });

  // Upload custom 3D car or map binary so all players in multiplayer rooms can fetch & render it
  app.post(
    '/api/assets',
    express.raw({
      type: ['application/octet-stream', 'model/gltf-binary', '*/*'],
      limit: `${Math.round(MAX_ASSET_BYTES / (1024 * 1024))}mb`,
    }),
    (req, res) => {
      const kindHeader = String(req.headers['x-asset-kind'] ?? '').toLowerCase();
      const formatHeader = String(req.headers['x-asset-format'] ?? '').toLowerCase();
      const rawNameHeader = String(req.headers['x-asset-name'] ?? '');

      if (kindHeader !== 'car' && kindHeader !== 'map') {
        res.status(400).json({ error: 'Invalid asset kind' });
        return;
      }
      if (formatHeader !== 'glb' && formatHeader !== 'fbx') {
        res.status(400).json({ error: 'Invalid asset format' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty asset payload' });
        return;
      }
      if (req.body.length > MAX_ASSET_BYTES) {
        res.status(413).json({ error: 'Asset exceeds 64MB limit' });
        return;
      }

      let decodedName = rawNameHeader;
      try {
        decodedName = decodeURIComponent(rawNameHeader);
      } catch {
        // Keep raw header
      }
      const cleanName =
        decodedName.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 72) ||
        `${kindHeader}.${formatHeader}`;

      evictAssetsIfNeeded(req.body.length);

      const id = crypto.randomUUID();
      const now = Date.now();
      const asset: StoredAsset = {
        id,
        kind: kindHeader,
        format: formatHeader,
        name: cleanName,
        buffer: req.body,
        size: req.body.length,
        createdAt: now,
        lastAccessedAt: now,
      };
      assetStore.set(id, asset);
      totalAssetBytes += asset.size;

      res.status(201).json({
        assetId: id,
        url: `/api/assets/${id}`,
        kind: asset.kind,
        format: asset.format,
        name: asset.name,
        size: asset.size,
      });
    },
  );

  // Serve stored custom 3D car or map binaries safely by validated UUID
  app.get('/api/assets/:assetId', (req, res) => {
    const assetId = req.params.assetId;
    if (!isValidAssetId(assetId)) {
      res.status(400).json({ error: 'Invalid asset id' });
      return;
    }
    const item = assetStore.get(assetId);
    if (!item) {
      res.status(404).json({ error: 'Asset not found' });
      return;
    }
    item.lastAccessedAt = Date.now();
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(item.buffer);
  });

  // Serve /models/*.glb reliably in both dev (even when file watching is disabled) and prod
  const ROOT_GLB_ALIASES: Record<string, string> = {
    'fth_bridge.glb': 'bridge_road_lowpoly.glb',
    'stylized_mosque.glb': 'stylized_mosque.glb',
    'low_poly_prison.glb': 'low_poly_prison.glb',
    'wong_character_rigged.glb': 'wong-_3d_character_model_rigged.glb',
    'airplane_crj900_cityjet.glb': 'airplane_crj900_cityjet.glb',
    'background_buildings.glb': 'super_low-poly_background_buildings.glb',
    'road_complete.glb': 'road_complete.glb',
  };
  app.get('/models/:filename', (req, res, next) => {
    const filename = path.basename(req.params.filename);
    const candidates = [
      path.resolve(process.cwd(), 'public', 'models', filename),
      path.resolve(process.cwd(), 'dist', 'models', filename),
      ...(ROOT_GLB_ALIASES[filename]
        ? [path.resolve(process.cwd(), ROOT_GLB_ALIASES[filename])]
        : []),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        res.setHeader(
          'Content-Type',
          filename.endsWith('.glb') ? 'model/gltf-binary' : 'application/octet-stream',
        );
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(filePath);
        return;
      }
    }
    next();
  });

  const ROOT_TEXTURE_ALIASES: Record<string, string> = {
    'grass_turf.jpg': '11946971d5138e0b56ab9f46290ba4b8.jpg',
  };
  app.get('/textures/:filename', (req, res, next) => {
    const filename = path.basename(req.params.filename);
    const candidates = [
      path.resolve(process.cwd(), 'public', 'textures', filename),
      path.resolve(process.cwd(), 'dist', 'textures', filename),
      ...(ROOT_TEXTURE_ALIASES[filename]
        ? [path.resolve(process.cwd(), ROOT_TEXTURE_ALIASES[filename])]
        : []),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const lower = filename.toLowerCase();
        const contentType = lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(filePath);
        return;
      }
    }
    next();
  });

  const ROOT_AUDIO_ALIASES: Record<string, string> = {
    'car_engine.mp3': 'freesound_community-car-engine-revving-94831.mp3',
  };
  app.get('/audio/:filename', (req, res, next) => {
    const filename = path.basename(req.params.filename);
    const candidates = [
      path.resolve(process.cwd(), 'public', 'audio', filename),
      path.resolve(process.cwd(), 'dist', 'audio', filename),
      ...(ROOT_AUDIO_ALIASES[filename]
        ? [path.resolve(process.cwd(), ROOT_AUDIO_ALIASES[filename])]
        : []),
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const lower = filename.toLowerCase();
        const contentType = lower.endsWith('.wav')
          ? 'audio/wav'
          : lower.endsWith('.ogg')
            ? 'audio/ogg'
            : 'audio/mpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.sendFile(filePath);
        return;
      }
    }
    next();
  });

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const playerId = crypto.randomUUID();
    const initialRoomId = sanitizeRoomId(reqUrl.searchParams.get('room'));
    const initialName = sanitizePlayerName(
      reqUrl.searchParams.get('name'),
      playerId.slice(0, 4).toUpperCase(),
    );

    let activeRoom = getOrCreateRoom(initialRoomId);
    let playerState: RemotePlayerState = {
      id: playerId,
      name: initialName,
      controlMode: 'car',
      x: 0,
      y: 0,
      z: 0,
      rotation: 0,
      pitch: 0,
      roll: 0,
      steerAngle: 0,
      wheelSpin: 0,
      speedKmh: 0,
      isDrifting: false,
      isBraking: false,
      carVariant: 'sedan',
      modelId: 'bmw_m5',
      colorHex: '#991b1b',
      rimStyle: 'sport5',
    };

    const joinActiveRoom = () => {
      activeRoom.players.set(playerId, { state: playerState, ws });
      const others = Array.from(activeRoom.players.values())
        .filter((p) => p.state.id !== playerId)
        .map((p) => p.state);

      sendJson(ws, {
        type: 'room:welcome',
        playerId,
        roomId: activeRoom.id,
        mapState: activeRoom.mapState,
        players: others,
        chat: activeRoom.chatHistory,
      });

      broadcastRoom(
        activeRoom,
        {
          type: 'player:joined',
          player: playerState,
        },
        playerId,
      );
    };

    joinActiveRoom();

    ws.on('message', (rawBuf) => {
      if (rawBuf.toString().length > 32_768) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'room:join') {
        const nextRoomId = sanitizeRoomId(typeof msg.roomId === 'string' ? msg.roomId : '');
        const nextName =
          typeof msg.name === 'string'
            ? sanitizePlayerName(msg.name, playerId.slice(0, 4).toUpperCase())
            : playerState.name;

        playerState = sanitizeIncomingPlayerState(
          msg.player as Record<string, unknown> | undefined,
          { ...playerState, name: nextName },
        );

        if (nextRoomId !== activeRoom.id) {
          activeRoom.players.delete(playerId);
          broadcastRoom(activeRoom, { type: 'player:left', playerId });
          if (activeRoom.players.size === 0 && activeRoom.id !== 'GENEL') {
            rooms.delete(activeRoom.id);
          }
          activeRoom = getOrCreateRoom(nextRoomId);
          joinActiveRoom();
        } else {
          activeRoom.players.set(playerId, { state: playerState, ws });
          sendJson(ws, {
            type: 'room:welcome',
            playerId,
            roomId: activeRoom.id,
            mapState: activeRoom.mapState,
            players: Array.from(activeRoom.players.values())
              .filter((p) => p.state.id !== playerId)
              .map((p) => p.state),
            chat: activeRoom.chatHistory,
          });
          broadcastRoom(
            activeRoom,
            { type: 'player:updated', playerId, state: playerState },
            playerId,
          );
        }
        return;
      }

      if (type === 'player:update') {
        playerState = sanitizeIncomingPlayerState(
          msg.state as Record<string, unknown> | undefined,
          playerState,
        );
        activeRoom.players.set(playerId, { state: playerState, ws });
        broadcastRoom(
          activeRoom,
          {
            type: 'player:updated',
            playerId,
            state: playerState,
          },
          playerId,
        );
        return;
      }

      if (type === 'room:set_map') {
        const nextMap = sanitizeIncomingMapState(
          msg.mapState as Record<string, unknown> | undefined,
          playerState.name,
        );
        activeRoom.mapState = nextMap;
        broadcastRoom(activeRoom, {
          type: 'room:map_updated',
          mapState: nextMap,
          updatedBy: playerState.name,
        });
        return;
      }

      if (type === 'player:chat') {
        const text = sanitizeChatText(typeof msg.text === 'string' ? msg.text : '');
        if (!text) return;
        const chatMsg: MultiplayerChatMessage = {
          id: crypto.randomUUID(),
          senderId: playerId,
          senderName: playerState.name,
          text,
          ts: Date.now(),
        };
        activeRoom.chatHistory.push(chatMsg);
        if (activeRoom.chatHistory.length > 30) {
          activeRoom.chatHistory.shift();
        }
        broadcastRoom(activeRoom, {
          type: 'room:chat',
          message: chatMsg,
        });
      }
    });

    ws.on('close', () => {
      activeRoom.players.delete(playerId);
      broadcastRoom(activeRoom, { type: 'player:left', playerId });
      if (activeRoom.players.size === 0 && activeRoom.id !== 'GENEL') {
        rooms.delete(activeRoom.id);
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Street Life server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
