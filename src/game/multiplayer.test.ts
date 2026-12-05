import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ROOM_ID,
  interpolateAngle,
  interpolateRemotePose,
  isSameSharedMap,
  isValidAssetId,
  removeRemotePlayer,
  resolveSafeAssetUrl,
  sanitizeChatText,
  sanitizePlayerName,
  sanitizeRoomId,
  upsertRemotePlayer,
} from './multiplayer';
import { RemotePlayerState } from './types';

function makeRemotePlayer(overrides: Partial<RemotePlayerState> = {}): RemotePlayerState {
  return {
    id: 'player-2',
    name: 'Ahmet',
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
    carVariant: 'coupe',
    modelId: 'coupe_sport',
    colorHex: '#c81422',
    rimStyle: 'sport5',
    ...overrides,
  };
}

test('sanitizeRoomId and sanitizePlayerName normalize invalid input cleanly', () => {
  assert.equal(sanitizeRoomId('  istanbul-1!! '), 'ISTANBUL-1');
  assert.equal(sanitizeRoomId('a'), DEFAULT_ROOM_ID);
  assert.equal(sanitizeRoomId(''), DEFAULT_ROOM_ID);
  assert.equal(sanitizePlayerName('<script>Mehmet</script>', '999'), 'scriptMehmet/scrip');
  assert.equal(sanitizePlayerName('  ', '42'), 'Sürücü-42');
  assert.equal(sanitizeChatText('  Selam\u0007 millet!  '), 'Selam millet!');
});

test('resolveSafeAssetUrl allows server asset UUIDs and http/https URLs while rejecting javascript:/data:', () => {
  const validId = '550e8400-e29b-41d4-a716-446655440000';
  assert.equal(isValidAssetId(validId), true);
  assert.equal(resolveSafeAssetUrl(validId), `/api/assets/${validId}`);
  assert.equal(resolveSafeAssetUrl(null, 'https://example.com/city.glb'), 'https://example.com/city.glb');
  assert.equal(resolveSafeAssetUrl(null, 'javascript:alert(1)'), null);
  assert.equal(resolveSafeAssetUrl(null, 'data:text/html,xss'), null);
  assert.equal(resolveSafeAssetUrl('../etc/passwd', null), null);
});

test('interpolateAngle takes shortest wrap-around path across +/-PI', () => {
  const res = interpolateAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(res) - Math.PI) < 0.05, `Expected near +/-PI, got ${res}`);
});

test('interpolateRemotePose smoothly blends nearby moves and snaps teleports', () => {
  const curr = makeRemotePlayer({ x: 0, z: 0 });
  const nearTarget = makeRemotePlayer({ x: 10, z: 0 });
  const blended = interpolateRemotePose(curr, nearTarget, 0.05);
  assert.ok(blended.x > 0 && blended.x < 10);

  const farTarget = makeRemotePlayer({ x: 200, z: 200 });
  const snapped = interpolateRemotePose(curr, farTarget, 0.05);
  assert.equal(snapped.x, 200);
  assert.equal(snapped.z, 200);
});

test('upsertRemotePlayer and removeRemotePlayer are idempotent and exclude self', () => {
  const p2 = makeRemotePlayer({ id: 'p2', x: 5 });
  const p2Updated = makeRemotePlayer({ id: 'p2', x: 12 });
  const self = makeRemotePlayer({ id: 'self' });

  let list = upsertRemotePlayer([], self, 'self');
  assert.equal(list.length, 0);

  list = upsertRemotePlayer(list, p2, 'self');
  list = upsertRemotePlayer(list, p2, 'self');
  assert.equal(list.length, 1);

  list = upsertRemotePlayer(list, p2Updated, 'self');
  assert.equal(list.length, 1);
  assert.equal(list[0].x, 12);

  list = removeRemotePlayer(list, 'missing');
  assert.equal(list.length, 1);
  list = removeRemotePlayer(list, 'p2');
  assert.equal(list.length, 0);
});

test('isSameSharedMap compares map id, asset id, url, and scale', () => {
  const id = '550e8400-e29b-41d4-a716-446655440000';
  assert.equal(
    isSameSharedMap(
      { mapId: 'custom_3d', customMapAssetId: id, customMapScale: 6 },
      { mapId: 'custom_3d', customMapAssetId: id, customMapScale: 6 },
    ),
    true,
  );
  assert.equal(
    isSameSharedMap(
      { mapId: 'custom_3d', customMapAssetId: id, customMapScale: 6 },
      { mapId: 'custom_3d', customMapAssetId: id, customMapScale: 4 },
    ),
    false,
  );
});
