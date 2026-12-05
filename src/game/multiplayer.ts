import {
  RemotePlayerState,
  SharedRoomMapState,
} from './types';

export const DEFAULT_ROOM_ID = 'GENEL';
export const ASSET_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function sanitizeRoomId(raw: string | null | undefined): string {
  const cleaned = (raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 16);
  return cleaned.length >= 2 ? cleaned : DEFAULT_ROOM_ID;
}

export function sanitizePlayerName(raw: string | null | undefined, fallbackSuffix = '101'): string {
  const cleaned = (raw ?? '')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .trim()
    .slice(0, 18);
  return cleaned.length >= 2 ? cleaned : `Sürücü-${fallbackSuffix}`;
}

export function sanitizeChatText(raw: string | null | undefined): string {
  return (raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 180);
}

export function isValidAssetId(assetId: unknown): assetId is string {
  return typeof assetId === 'string' && ASSET_ID_PATTERN.test(assetId);
}

export function resolveSafeAssetUrl(
  assetId?: string | null,
  externalUrl?: string | null,
): string | null {
  if (isValidAssetId(assetId)) {
    return `/api/assets/${assetId}`;
  }
  if (typeof externalUrl === 'string' && externalUrl.trim().length > 0) {
    const trimmed = externalUrl.trim();
    if (trimmed.startsWith('/api/assets/')) {
      const id = trimmed.slice('/api/assets/'.length);
      return isValidAssetId(id) ? trimmed : null;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function clampFiniteNumber(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

export function normalizeHexColor(raw: unknown, fallback = '#c81422'): string {
  if (typeof raw !== 'string') return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : fallback;
}

export function interpolateAngle(fromRad: number, toRad: number, alpha: number): number {
  let diff = (toRad - fromRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return fromRad + diff * alpha;
}

export function interpolateRemotePose(
  current: RemotePlayerState,
  target: RemotePlayerState,
  dt: number,
): RemotePlayerState {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
  // Snap cleanly if far teleport occurred (> 45m)
  const distSq =
    (target.x - current.x) * (target.x - current.x) +
    (target.y - current.y) * (target.y - current.y) +
    (target.z - current.z) * (target.z - current.z);
  if (distSq > 45 * 45) {
    return { ...target };
  }
  const posAlpha = 1 - Math.exp(-12 * safeDt);
  const rotAlpha = 1 - Math.exp(-14 * safeDt);
  return {
    ...target,
    x: current.x + (target.x - current.x) * posAlpha,
    y: current.y + (target.y - current.y) * posAlpha,
    z: current.z + (target.z - current.z) * posAlpha,
    rotation: interpolateAngle(current.rotation, target.rotation, rotAlpha),
    pitch: current.pitch + (target.pitch - current.pitch) * rotAlpha,
    roll: current.roll + (target.roll - current.roll) * rotAlpha,
    steerAngle: current.steerAngle + (target.steerAngle - current.steerAngle) * rotAlpha,
  };
}

export function upsertRemotePlayer(
  list: RemotePlayerState[],
  incoming: RemotePlayerState,
  selfId: string | null,
): RemotePlayerState[] {
  if (selfId && incoming.id === selfId) return list;
  const idx = list.findIndex((p) => p.id === incoming.id);
  if (idx >= 0) {
    const next = list.slice();
    next[idx] = incoming;
    return next;
  }
  return [...list, incoming];
}

export function removeRemotePlayer(
  list: RemotePlayerState[],
  playerId: string,
): RemotePlayerState[] {
  if (!list.some((p) => p.id === playerId)) return list;
  return list.filter((p) => p.id !== playerId);
}

export function isSameSharedMap(a: SharedRoomMapState, b: SharedRoomMapState): boolean {
  return (
    a.mapId === b.mapId &&
    (a.customMapAssetId ?? '') === (b.customMapAssetId ?? '') &&
    (a.customMapUrl ?? '') === (b.customMapUrl ?? '') &&
    Math.abs((a.customMapScale || 1) - (b.customMapScale || 1)) < 0.01
  );
}
