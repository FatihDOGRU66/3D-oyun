import {
  DEFAULT_ROOM_ID,
  removeRemotePlayer,
  sanitizeChatText,
  sanitizePlayerName,
  sanitizeRoomId,
  upsertRemotePlayer,
} from './multiplayer';
import {
  MultiplayerChatMessage,
  RemotePlayerState,
  SharedRoomMapState,
} from './types';

export interface UploadedAssetInfo {
  assetId: string;
  url: string;
  kind: 'car' | 'map';
  format: 'glb' | 'fbx';
  name: string;
  size: number;
}

export async function uploadCustomAsset(
  buffer: ArrayBuffer,
  kind: 'car' | 'map',
  format: 'glb' | 'fbx',
  name: string,
): Promise<UploadedAssetInfo> {
  const response = await fetch('/api/assets', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Asset-Kind': kind,
      'X-Asset-Format': format,
      'X-Asset-Name': encodeURIComponent(name.slice(0, 72)),
    },
    body: buffer,
  });
  if (!response.ok) {
    throw new Error(`Sunucu dosya yükleme hatası (${response.status})`);
  }
  return (await response.json()) as UploadedAssetInfo;
}

export interface MultiplayerSnapshot {
  connected: boolean;
  connecting: boolean;
  playerId: string | null;
  playerName: string;
  roomId: string;
  remotePlayers: RemotePlayerState[];
  roomMap: SharedRoomMapState;
  chatMessages: MultiplayerChatMessage[];
  statusNotice: string | null;
}

export interface MultiplayerCallbacks {
  onStateChange: (snapshot: MultiplayerSnapshot) => void;
  onRemoteMapChanged: (mapState: SharedRoomMapState, updatedBy?: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private disposed = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private callbacks: MultiplayerCallbacks;
  private latestLocalState: Omit<RemotePlayerState, 'id'> | null = null;

  public state: MultiplayerSnapshot;

  constructor(
    initialRoomId: string,
    initialName: string,
    callbacks: MultiplayerCallbacks,
  ) {
    this.callbacks = callbacks;
    this.state = {
      connected: false,
      connecting: true,
      playerId: null,
      playerName: sanitizePlayerName(initialName),
      roomId: sanitizeRoomId(initialRoomId || DEFAULT_ROOM_ID),
      remotePlayers: [],
      roomMap: { mapId: 'default_city', customMapScale: 6 },
      chatMessages: [],
      statusNotice: 'Çok oyunculu sunucusuna bağlanılıyor...',
    };
  }

  public connect() {
    if (this.disposed || typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws?room=${encodeURIComponent(
      this.state.roomId,
    )}&name=${encodeURIComponent(this.state.playerName)}`;

    this.state = {
      ...this.state,
      connecting: true,
    };
    this.callbacks.onStateChange(this.state);

    try {
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.disposed) {
          socket.close();
          return;
        }
        this.reconnectAttempts = 0;
        this.state = {
          ...this.state,
          connected: true,
          connecting: false,
          statusNotice: `${this.state.roomId} odasına bağlandı.`,
        };
        this.callbacks.onStateChange(this.state);
        if (this.latestLocalState) {
          this.sendJson({
            type: 'player:update',
            state: {
              ...this.latestLocalState,
              name: this.state.playerName,
            },
          });
        }
      };

      socket.onmessage = (evt) => {
        if (this.disposed) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'room:welcome') {
          const playerId = typeof msg.playerId === 'string' ? msg.playerId : null;
          const roomId = sanitizeRoomId(typeof msg.roomId === 'string' ? msg.roomId : this.state.roomId);
          const playersRaw = Array.isArray(msg.players)
            ? (msg.players as RemotePlayerState[])
            : [];
          const chatRaw = Array.isArray(msg.chat)
            ? (msg.chat as MultiplayerChatMessage[])
            : [];
          const mapState = (msg.mapState as SharedRoomMapState | undefined) ?? {
            mapId: 'default_city',
            customMapScale: 6,
          };

          let deduped: RemotePlayerState[] = [];
          for (const p of playersRaw) {
            deduped = upsertRemotePlayer(deduped, p, playerId);
          }

          this.state = {
            ...this.state,
            connected: true,
            connecting: false,
            playerId,
            roomId,
            remotePlayers: deduped,
            roomMap: mapState,
            chatMessages: chatRaw,
            statusNotice: `${roomId} odasında (${deduped.length + 1} oyuncu)`,
          };
          this.callbacks.onStateChange(this.state);
          this.callbacks.onRemoteMapChanged(mapState);
          return;
        }

        if (msg.type === 'player:joined') {
          const incoming = msg.player as RemotePlayerState | undefined;
          if (!incoming || !incoming.id) return;
          const next = upsertRemotePlayer(
            this.state.remotePlayers,
            incoming,
            this.state.playerId,
          );
          this.state = {
            ...this.state,
            remotePlayers: next,
            statusNotice: `${incoming.name} odaya katıldı.`,
          };
          this.callbacks.onStateChange(this.state);
          return;
        }

        if (msg.type === 'player:updated') {
          const updated = msg.state as RemotePlayerState | undefined;
          if (!updated || !updated.id) return;
          const next = upsertRemotePlayer(
            this.state.remotePlayers,
            updated,
            this.state.playerId,
          );
          this.state = {
            ...this.state,
            remotePlayers: next,
          };
          this.callbacks.onStateChange(this.state);
          return;
        }

        if (msg.type === 'player:left') {
          const leftId = typeof msg.playerId === 'string' ? msg.playerId : '';
          if (!leftId) return;
          const leftPlayer = this.state.remotePlayers.find((p) => p.id === leftId);
          const next = removeRemotePlayer(this.state.remotePlayers, leftId);
          this.state = {
            ...this.state,
            remotePlayers: next,
            statusNotice: leftPlayer ? `${leftPlayer.name} odadan ayrıldı.` : this.state.statusNotice,
          };
          this.callbacks.onStateChange(this.state);
          return;
        }

        if (msg.type === 'room:map_updated') {
          const mapState = msg.mapState as SharedRoomMapState | undefined;
          if (!mapState) return;
          const updatedBy = typeof msg.updatedBy === 'string' ? msg.updatedBy : undefined;
          this.state = {
            ...this.state,
            roomMap: mapState,
            statusNotice: updatedBy
              ? `${updatedBy} oda haritasını güncelledi.`
              : 'Oda haritası güncellendi.',
          };
          this.callbacks.onStateChange(this.state);
          this.callbacks.onRemoteMapChanged(mapState, updatedBy);
          return;
        }

        if (msg.type === 'room:chat') {
          const chatMsg = msg.message as MultiplayerChatMessage | undefined;
          if (!chatMsg || !chatMsg.id) return;
          if (this.state.chatMessages.some((m) => m.id === chatMsg.id)) return;
          const nextChat = [...this.state.chatMessages, chatMsg].slice(-30);
          this.state = {
            ...this.state,
            chatMessages: nextChat,
          };
          this.callbacks.onStateChange(this.state);
        }
      };

      socket.onclose = () => {
        if (this.disposed) return;
        this.ws = null;
        this.state = {
          ...this.state,
          connected: false,
          connecting: false,
          statusNotice: 'Bağlantı koptu, yeniden bağlanılıyor...',
        };
        this.callbacks.onStateChange(this.state);
        this.scheduleReconnect();
      };

      socket.onerror = () => {
        // Closed handler handles reconnect
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer !== null) return;
    const delayMs = Math.min(8000, 900 * Math.pow(1.6, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private sendJson(payload: unknown) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public joinRoom(
    roomId: string,
    playerName: string,
    localPlayer?: Omit<RemotePlayerState, 'id'>,
  ) {
    const cleanRoom = sanitizeRoomId(roomId);
    const cleanName = sanitizePlayerName(playerName);
    this.state = {
      ...this.state,
      roomId: cleanRoom,
      playerName: cleanName,
      remotePlayers: cleanRoom !== this.state.roomId ? [] : this.state.remotePlayers,
    };
    if (localPlayer) {
      this.latestLocalState = { ...localPlayer, name: cleanName };
    }
    this.callbacks.onStateChange(this.state);
    this.sendJson({
      type: 'room:join',
      roomId: cleanRoom,
      name: cleanName,
      player: this.latestLocalState,
    });
  }

  public sendPlayerUpdate(localPlayer: Omit<RemotePlayerState, 'id'>) {
    this.latestLocalState = {
      ...localPlayer,
      name: this.state.playerName,
    };
    this.sendJson({
      type: 'player:update',
      state: this.latestLocalState,
    });
  }

  public publishRoomMap(mapState: SharedRoomMapState) {
    this.sendJson({
      type: 'room:set_map',
      mapState,
    });
  }

  public sendChat(rawText: string) {
    const text = sanitizeChatText(rawText);
    if (!text) return;
    this.sendJson({
      type: 'player:chat',
      text,
    });
  }

  public dispose() {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }
}
