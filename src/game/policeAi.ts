import {
  CityBuilding,
  ControlMode,
  EnterablePlace,
  PoliceCarState,
  PoliceReason,
} from './types';
import {
  groundHeightAt,
  ROAD_XS,
  ROAD_ZS,
  SEA_LEVEL,
  WORLD_BOUND,
} from './worldData';
import { resolvePrisonCompoundCollision } from './physics';

export const CITY_SPEED_LIMIT_KMH = 180;
export const SPEEDING_HOLD_THRESHOLD_S = 0.75;
export const RECKLESS_HIT_THRESHOLD = 3;
export const HIT_DEBOUNCE_S = 0.45;
export const PURSUIT_ESCAPE_DIST_M = 115;
export const PURSUIT_COOLDOWN_S = 5.0;
export const POLICE_CONTACT_DIST_M = 6.5;
export const POLICE_CONTACT_STOP_S = 12.0;
export const POLICE_TOUCH_CAR_DIST_M = 4.7;
export const POLICE_TOUCH_CAR_MAX_KMH = 28;
export const POLICE_TOUCH_FOOT_DIST_M = 3.4;
export const CAPTURE_DIST_M = 9.5;
export const CAPTURE_HOLD_S = 1.5;
export const CAPTURE_MAX_PLAYER_KMH = 18;
export const POLICE_CHASE_MAX_SPEED_MS = 27.5; // ~99 km/h, clearly slower than player (220 km/h)
export const POLICE_DEADLY_CHASE_MAX_SPEED_MS = 38.5; // ~139 km/h deadly manslaughter pursuit
export const FATAL_PED_SPEED_KMH = 50;
export const TICKET_FINE_TL = 150;
export const TICKET_CAPTURE_DIST_M = CAPTURE_DIST_M;
export const TICKET_CAPTURE_HOLD_S = CAPTURE_HOLD_S;
export const IMMUNITY_AFTER_TICKET_S = 4.0;
export const SEVAP_PER_PRAYER = 100;
export const SEVAP_PARDON_MIN = 200;
export const POLICE_PARDON_MESSAGE =
  'İyi adammışsın, namazın niyazın yerindeymiş. Bu seferlik affettim!';

export function shouldPolicePardon(
  sevapPoints: number,
  pardonAlreadyUsed: boolean,
  reason?: PoliceReason,
): boolean {
  if (reason === 'manslaughter') return false;
  return sevapPoints > SEVAP_PARDON_MIN && !pardonAlreadyUsed;
}

export interface PoliceManagerState {
  wantedLevel: number;
  reason: PoliceReason;
  speedingTimer: number;
  collisionCount: number;
  hitDebounceTimer: number;
  contactTimer: number;
  isImmobilized: boolean;
  cooldownTimer: number;
  captureTimer: number;
  immunityTimer: number;
  ticketNoticeTimer: number;
}

export function createInitialPoliceManagerState(): PoliceManagerState {
  return {
    wantedLevel: 0,
    reason: 'none',
    speedingTimer: 0,
    collisionCount: 0,
    hitDebounceTimer: 0,
    contactTimer: 0,
    isImmobilized: false,
    cooldownTimer: 0,
    captureTimer: 0,
    immunityTimer: 0,
    ticketNoticeTimer: 0,
  };
}

export function nextSeed(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

function laneOffsetFor(axis: 'x' | 'z', dir: 1 | -1): { dx: number; dz: number } {
  if (axis === 'z') {
    return { dx: dir === 1 ? -3.8 : 3.8, dz: 0 };
  }
  return { dx: 0, dz: dir === 1 ? 3.8 : -3.8 };
}

function nearestIndex(arr: readonly number[], val: number): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < arr.length; i++) {
    const d = Math.abs(arr[i] - val);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function isDryRoadPoint(x: number, z: number): boolean {
  const h = groundHeightAt(x, z);
  if (h < 1.35) return false;
  // Also check midpoint won't cross deep lake/water
  return true;
}

export function pickNextPatrolWaypoint(
  curX: number,
  curZ: number,
  curAxis: 'x' | 'z',
  curDir: 1 | -1,
  seed: number,
): {
  targetX: number;
  targetZ: number;
  patrolAxis: 'x' | 'z';
  patrolDir: 1 | -1;
  nextSeedVal: number;
} {
  const ix = nearestIndex(ROAD_XS, curX);
  const iz = nearestIndex(ROAD_ZS, curZ);
  const rx = ROAD_XS[ix];
  const rz = ROAD_ZS[iz];

  interface Candidate {
    tx: number;
    tz: number;
    axis: 'x' | 'z';
    dir: 1 | -1;
    isReverse: boolean;
  }

  const candidates: Candidate[] = [];
  const tryPush = (nxIdx: number, nzIdx: number, axis: 'x' | 'z', dir: 1 | -1) => {
    if (nxIdx < 0 || nxIdx >= ROAD_XS.length || nzIdx < 0 || nzIdx >= ROAD_ZS.length) {
      return;
    }
    const tx = ROAD_XS[nxIdx];
    const tz = ROAD_ZS[nzIdx];
    const midX = (rx + tx) * 0.5;
    const midZ = (rz + tz) * 0.5;
    if (!isDryRoadPoint(tx, tz) || !isDryRoadPoint(midX, midZ)) return;
    const isReverse = axis === curAxis && dir === -curDir;
    candidates.push({ tx, tz, axis, dir, isReverse });
  };

  tryPush(ix + 1, iz, 'x', 1);
  tryPush(ix - 1, iz, 'x', -1);
  tryPush(ix, iz + 1, 'z', 1);
  tryPush(ix, iz - 1, 'z', -1);

  const nonReverse = candidates.filter((c) => !c.isReverse);
  const pool = nonReverse.length > 0 ? nonReverse : candidates;
  const s1 = nextSeed(seed);
  if (pool.length === 0) {
    return {
      targetX: rx,
      targetZ: rz,
      patrolAxis: curAxis,
      patrolDir: (curDir === 1 ? -1 : 1) as 1 | -1,
      nextSeedVal: s1,
    };
  }
  const chosen = pool[s1 % pool.length];
  return {
    targetX: chosen.tx,
    targetZ: chosen.tz,
    patrolAxis: chosen.axis,
    patrolDir: chosen.dir,
    nextSeedVal: s1,
  };
}

export function evaluatePoliceTrigger(
  prev: PoliceManagerState,
  params: {
    controlMode: ControlMode;
    speedKmh: number;
    hitTrafficCount: number;
    hitCarCount: number;
    hitPoliceCount: number;
    hitFatalPedestrian?: boolean;
    nearestPoliceDistM: number;
    dt: number;
  },
): { state: PoliceManagerState; triggeredNow: boolean; caughtNow: boolean } {
  const safeDt = Math.min(Math.max(params.dt, 0.0001), 0.05);
  let {
    wantedLevel,
    reason,
    speedingTimer,
    collisionCount,
    hitDebounceTimer,
    contactTimer,
    isImmobilized,
    cooldownTimer,
    captureTimer,
    immunityTimer,
    ticketNoticeTimer,
  } = prev;

  immunityTimer = Math.max(0, immunityTimer - safeDt);
  ticketNoticeTimer = Math.max(0, ticketNoticeTimer - safeDt);
  hitDebounceTimer = Math.max(0, hitDebounceTimer - safeDt);

  let triggeredNow = false;
  let caughtNow = false;

  const isDriving = params.controlMode === 'car';
  const canCommitOffense = params.controlMode === 'car' || params.controlMode === 'foot';

  if (params.hitFatalPedestrian && isDriving) {
    if (wantedLevel < 3) triggeredNow = true;
    wantedLevel = 3;
    reason = 'manslaughter';
    cooldownTimer = PURSUIT_COOLDOWN_S;
    captureTimer = 0;
    immunityTimer = 0;
  }

  const anyCarCollision =
    isDriving &&
    (params.hitTrafficCount > 0 ||
      params.hitCarCount > 0 ||
      params.hitPoliceCount > 0);

  if (anyCarCollision && immunityTimer <= 0 && hitDebounceTimer <= 0) {
    collisionCount += 1;
    hitDebounceTimer = HIT_DEBOUNCE_S;
    if (collisionCount >= RECKLESS_HIT_THRESHOLD) {
      if (wantedLevel === 0) triggeredNow = true;
      if (wantedLevel < 2) {
        wantedLevel = 2;
        reason = 'reckless';
      }
      cooldownTimer = PURSUIT_COOLDOWN_S;
      captureTimer = 0;
    }
  }

  if (isDriving && params.speedKmh > CITY_SPEED_LIMIT_KMH && immunityTimer <= 0) {
    speedingTimer += safeDt;
    if (speedingTimer >= SPEEDING_HOLD_THRESHOLD_S) {
      if (wantedLevel === 0) triggeredNow = true;
      if (wantedLevel < 1) {
        wantedLevel = 1;
        reason = 'speeding';
      }
      cooldownTimer = PURSUIT_COOLDOWN_S;
    }
  } else {
    speedingTimer = Math.max(0, speedingTimer - safeDt * 1.5);
  }

  if (wantedLevel > 0) {
    const inPoliceContact =
      params.hitPoliceCount > 0 || params.nearestPoliceDistM <= POLICE_CONTACT_DIST_M;

    if (inPoliceContact) {
      contactTimer = Math.min(POLICE_CONTACT_STOP_S, contactTimer + safeDt);
      if (contactTimer >= POLICE_CONTACT_STOP_S) {
        isImmobilized = true;
      }
    } else if (!isImmobilized && params.nearestPoliceDistM > POLICE_CONTACT_DIST_M + 1.5) {
      contactTimer = Math.max(0, contactTimer - safeDt * 0.35);
    }

    const touchedOnFoot =
      params.controlMode === 'foot' &&
      (params.hitPoliceCount > 0 || params.nearestPoliceDistM <= POLICE_TOUCH_FOOT_DIST_M);
    const touchedInSlowCar =
      params.controlMode === 'car' &&
      (params.hitPoliceCount > 0 || params.nearestPoliceDistM <= POLICE_TOUCH_CAR_DIST_M) &&
      params.speedKmh <= POLICE_TOUCH_CAR_MAX_KMH;
    const stoppedAfterImmobilized =
      params.controlMode === 'car' && isImmobilized && params.speedKmh <= 12;

    if (touchedOnFoot || touchedInSlowCar || stoppedAfterImmobilized) {
      caughtNow = true;
      wantedLevel = 0;
      reason = 'none';
      speedingTimer = 0;
      collisionCount = 0;
      contactTimer = 0;
      isImmobilized = false;
      cooldownTimer = 0;
      captureTimer = 0;
    } else if (
      canCommitOffense &&
      params.nearestPoliceDistM <= CAPTURE_DIST_M &&
      params.speedKmh < CAPTURE_MAX_PLAYER_KMH
    ) {
      captureTimer += isImmobilized ? safeDt * 2.0 : safeDt;
      if (captureTimer >= CAPTURE_HOLD_S) {
        caughtNow = true;
        wantedLevel = 0;
        reason = 'none';
        speedingTimer = 0;
        collisionCount = 0;
        contactTimer = 0;
        isImmobilized = false;
        cooldownTimer = 0;
        captureTimer = 0;
      }
    } else {
      captureTimer = Math.max(0, captureTimer - safeDt * 0.8);
    }

    if (wantedLevel > 0 && !caughtNow && !isImmobilized && reason !== 'manslaughter') {
      const canCoolDown =
        !isDriving ||
        (params.speedKmh <= CITY_SPEED_LIMIT_KMH &&
          params.nearestPoliceDistM > PURSUIT_ESCAPE_DIST_M);
      if (canCoolDown) {
        cooldownTimer = Math.max(0, cooldownTimer - safeDt * (!isDriving ? 1.5 : 1.0));
        if (cooldownTimer <= 0) {
          wantedLevel = 0;
          reason = 'none';
          speedingTimer = 0;
          collisionCount = 0;
          contactTimer = 0;
          isImmobilized = false;
          captureTimer = 0;
        }
      } else {
        cooldownTimer = Math.max(cooldownTimer, PURSUIT_COOLDOWN_S * 0.45);
      }
    }
  }

  return {
    state: {
      wantedLevel,
      reason,
      speedingTimer,
      collisionCount,
      hitDebounceTimer,
      contactTimer,
      isImmobilized,
      cooldownTimer,
      captureTimer,
      immunityTimer,
      ticketNoticeTimer,
    },
    triggeredNow,
    caughtNow,
  };
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function resolveSimpleBoxCollision(
  x: number,
  z: number,
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): { x: number; z: number; hit: boolean } {
  const cx = Math.max(minX, Math.min(x, maxX));
  const cz = Math.max(minZ, Math.min(z, maxZ));
  const dx = x - cx;
  const dz = z - cz;
  const dSq = dx * dx + dz * dz;
  if (dSq >= r * r) return { x, z, hit: false };
  if (dSq > 1e-6) {
    const d = Math.sqrt(dSq);
    const pen = r - d;
    return { x: x + (dx / d) * pen, z: z + (dz / d) * pen, hit: true };
  }
  return { x: x - r, z, hit: true };
}

export type PoliceWallCollisionResolver = (
  x: number,
  z: number,
  y: number,
  vx: number,
  vz: number,
  radius: number,
) => {
  x: number;
  z: number;
  vx: number;
  vz: number;
  collided: boolean;
  impactSpeed: number;
};

function isPointBlocked(
  px: number,
  pz: number,
  buildings: readonly CityBuilding[],
  enterables: readonly EnterablePlace[],
  isCustomMap = false,
  wallCollisionFn?: PoliceWallCollisionResolver,
  refY = 0,
): boolean {
  if (!isCustomMap) {
    if (px > 132 || px < -610 || Math.abs(pz) > 590) return true;
    if (groundHeightAt(px, pz) < SEA_LEVEL + 0.9) return true;
  }
  const margin = 2.0;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (
      Math.abs(px - b.x) < b.width * 0.5 + margin &&
      Math.abs(pz - b.z) < b.depth * 0.5 + margin
    ) {
      return true;
    }
  }
  for (let i = 0; i < enterables.length; i++) {
    const ep = enterables[i];
    if (
      Math.abs(px - ep.x) < ep.width * 0.5 + margin &&
      Math.abs(pz - ep.z) < ep.depth * 0.5 + margin
    ) {
      return true;
    }
  }
  if (wallCollisionFn) {
    const wallHit = wallCollisionFn(px, pz, refY, 0, 0, 1.5);
    if (wallHit.collided) return true;
  }
  return false;
}

function pickNextCustomWaypoint(
  curX: number,
  curZ: number,
  waypoints: readonly { x: number; z: number }[],
  seed: number,
): { targetX: number; targetZ: number; nextSeedVal: number } {
  const s1 = nextSeed(seed);
  if (waypoints.length === 0) {
    return { targetX: curX, targetZ: curZ, nextSeedVal: s1 };
  }
  if (waypoints.length === 1) {
    return { targetX: waypoints[0].x, targetZ: waypoints[0].z, nextSeedVal: s1 };
  }
  let nearestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < waypoints.length; i++) {
    const d = Math.hypot(waypoints[i].x - curX, waypoints[i].z - curZ);
    if (d < bestDist) {
      bestDist = d;
      nearestIdx = i;
    }
  }
  const step = bestDist < 8 ? 1 : 0;
  const nextIdx = (nearestIdx + step) % waypoints.length;
  return {
    targetX: waypoints[nextIdx].x,
    targetZ: waypoints[nextIdx].z,
    nextSeedVal: s1,
  };
}

export function stepPoliceCarAI(
  prev: PoliceCarState,
  params: {
    wantedLevel: number;
    playerX: number;
    playerZ: number;
    playerVx: number;
    playerVz: number;
    dt: number;
    buildings: readonly CityBuilding[];
    enterables: readonly EnterablePlace[];
    groundFn?: (x: number, z: number, refY?: number) => number;
    wallCollisionFn?: PoliceWallCollisionResolver;
    customWaypoints?: readonly { x: number; z: number }[];
    worldBound?: number;
  },
): PoliceCarState {
  const safeDt = Math.min(Math.max(params.dt, 0.0001), 0.05);
  const { wantedLevel, playerX, playerZ, playerVx, playerVz, buildings, enterables } =
    params;
  const activeGroundFn = params.groundFn ?? groundHeightAt;
  const customWaypoints = params.customWaypoints;
  const isCustomMap = Boolean(
    (customWaypoints && customWaypoints.length > 0) || params.groundFn || params.wallCollisionFn,
  );

  // Police patrol & pursue on the mainland city road grid or custom 3D map streets
  const shouldChase = wantedLevel > 0 && (isCustomMap || playerX <= 145);
  const mode: 'patrol' | 'chase' = shouldChase ? 'chase' : 'patrol';
  let targetX = prev.targetX;
  let targetZ = prev.targetZ;
  let patrolAxis = prev.patrolAxis;
  let patrolDir = prev.patrolDir;
  let seed = prev.seed;

  // Re-anchor to nearest intersection/waypoint when returning from chase to patrol
  if (prev.mode === 'chase' && mode === 'patrol') {
    if (customWaypoints && customWaypoints.length > 0) {
      const picked = pickNextCustomWaypoint(prev.x, prev.z, customWaypoints, seed);
      targetX = picked.targetX;
      targetZ = picked.targetZ;
      seed = picked.nextSeedVal;
    } else {
      const ix = nearestIndex(ROAD_XS, prev.x);
      const iz = nearestIndex(ROAD_ZS, prev.z);
      const picked = pickNextPatrolWaypoint(
        ROAD_XS[ix],
        ROAD_ZS[iz],
        patrolAxis,
        patrolDir,
        seed,
      );
      targetX = picked.targetX;
      targetZ = picked.targetZ;
      patrolAxis = picked.patrolAxis;
      patrolDir = picked.patrolDir;
      seed = picked.nextSeedVal;
    }
  }

  let aimX: number;
  let aimZ: number;
  let desiredSpeed: number;
  let accelRate: number;
  let turnRate: number;

  if (mode === 'chase') {
    const distToPlayer = Math.hypot(playerX - prev.x, playerZ - prev.z);
    const leadT = Math.min(0.32, distToPlayer / 75);
    aimX = isCustomMap ? playerX + playerVx * leadT : Math.min(126, playerX + playerVx * leadT);
    aimZ = playerZ + playerVz * leadT;
    const deadlyPursuit = wantedLevel >= 3;
    desiredSpeed =
      distToPlayer < 3.8
        ? deadlyPursuit
          ? 16.0
          : 14.0
        : deadlyPursuit
          ? POLICE_DEADLY_CHASE_MAX_SPEED_MS
          : POLICE_CHASE_MAX_SPEED_MS;
    accelRate = deadlyPursuit ? 17.5 : 12.5;
    turnRate = deadlyPursuit ? 3.15 : 2.55;
  } else if (customWaypoints && customWaypoints.length > 0) {
    aimX = targetX;
    aimZ = targetZ;
    if (Math.hypot(aimX - prev.x, aimZ - prev.z) < 6.0) {
      const picked = pickNextCustomWaypoint(targetX, targetZ, customWaypoints, seed);
      targetX = picked.targetX;
      targetZ = picked.targetZ;
      seed = picked.nextSeedVal;
      aimX = targetX;
      aimZ = targetZ;
    }
    desiredSpeed = 14.5;
    accelRate = 9.0;
    turnRate = 2.2;
  } else {
    const lane = laneOffsetFor(patrolAxis, patrolDir);
    aimX = targetX + lane.dx;
    aimZ = targetZ + lane.dz;
    if (Math.hypot(aimX - prev.x, aimZ - prev.z) < 3.5) {
      const picked = pickNextPatrolWaypoint(
        targetX,
        targetZ,
        patrolAxis,
        patrolDir,
        seed,
      );
      targetX = picked.targetX;
      targetZ = picked.targetZ;
      patrolAxis = picked.patrolAxis;
      patrolDir = picked.patrolDir;
      seed = picked.nextSeedVal;
      const nextLane = laneOffsetFor(patrolAxis, patrolDir);
      aimX = targetX + nextLane.dx;
      aimZ = targetZ + nextLane.dz;
    }
    desiredSpeed = 14.5;
    accelRate = 9.0;
    turnRate = 2.2;
  }

  let desiredYaw = Math.atan2(aimX - prev.x, aimZ - prev.z);

  // Whisker obstacle avoidance when chasing off-axis
  if (mode === 'chase') {
    const probeOffsets = [0, 0.55, -0.55, 1.1, -1.1];
    for (const offset of probeOffsets) {
      const testYaw = desiredYaw + offset;
      const s = Math.sin(testYaw);
      const c = Math.cos(testYaw);
      const blockedNear = isPointBlocked(
        prev.x + s * 8.5,
        prev.z + c * 8.5,
        buildings,
        enterables,
        isCustomMap,
        params.wallCollisionFn,
        prev.y,
      );
      const blockedFar = isPointBlocked(
        prev.x + s * 16.0,
        prev.z + c * 16.0,
        buildings,
        enterables,
        isCustomMap,
        params.wallCollisionFn,
        prev.y,
      );
      if (!blockedNear && !blockedFar) {
        desiredYaw = testYaw;
        break;
      }
    }
  }

  const diff = normalizeAngleDiff(desiredYaw, prev.rotation);
  const maxStep = turnRate * safeDt;
  const rotation =
    prev.rotation + Math.max(-maxStep, Math.min(maxStep, diff));

  // Reduce forward speed through sharp turns
  const turnBrake = Math.abs(diff) > 1.0 ? 0.55 : 1.0;
  const targetSpd = desiredSpeed * turnBrake;
  let speed =
    prev.speed +
    Math.sign(targetSpd - prev.speed) *
      Math.min(Math.abs(targetSpd - prev.speed), accelRate * safeDt);

  const sinR = Math.sin(rotation);
  const cosR = Math.cos(rotation);
  const vx = sinR * speed;
  const vz = cosR * speed;
  let x = prev.x + vx * safeDt;
  let z = prev.z + vz * safeDt;

  // Prevent entering deep sea/lake water on default city map
  if (!isCustomMap && activeGroundFn(x, z, prev.y) < SEA_LEVEL + 0.5) {
    x = prev.x;
    z = prev.z;
    speed *= 0.3;
  }

  // Collide cleanly against buildings & enterables
  const r = 1.5;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const res = resolveSimpleBoxCollision(
      x,
      z,
      r,
      b.x - b.width * 0.5,
      b.x + b.width * 0.5,
      b.z - b.depth * 0.5,
      b.z + b.depth * 0.5,
    );
    if (res.hit) {
      x = res.x;
      z = res.z;
      speed *= 0.72;
    }
  }
  for (let i = 0; i < enterables.length; i++) {
    const ep = enterables[i];
    const res = resolveSimpleBoxCollision(
      x,
      z,
      r,
      ep.x - ep.width * 0.5,
      ep.x + ep.width * 0.5,
      ep.z - ep.depth * 0.5,
      ep.z + ep.depth * 0.5,
    );
    if (res.hit) {
      x = res.x;
      z = res.z;
      speed *= 0.72;
    }
  }

  if (!isCustomMap) {
    const prisonRes = resolvePrisonCompoundCollision(x, z, vx, vz, r, false, 0.25);
    if (prisonRes.hit) {
      x = prisonRes.x;
      z = prisonRes.z;
      speed *= 0.65;
    }
  }

  if (params.wallCollisionFn) {
    const wallRes = params.wallCollisionFn(x, z, prev.y, vx, vz, r);
    if (wallRes.collided) {
      x = wallRes.x;
      z = wallRes.z;
      speed *= 0.65;
    }
  }

  const bound = params.worldBound ?? (isCustomMap ? 2350 : WORLD_BOUND - 25);
  x = isCustomMap ? Math.max(-bound, Math.min(bound, x)) : Math.max(-bound, Math.min(130, x));
  z = Math.max(-bound, Math.min(bound, z));

  return {
    ...prev,
    x,
    y: activeGroundFn(x, z, prev.y),
    z,
    vx,
    vz,
    rotation,
    speed,
    mode,
    targetX,
    targetZ,
    patrolAxis,
    patrolDir,
    sirenActive: mode === 'chase',
    sirenPhase: prev.sirenPhase + safeDt,
    seed,
  };
}
