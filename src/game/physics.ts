import {
  BoatState,
  CharacterState,
  CityBuilding,
  ControlInputs,
  DayNightInfo,
  EnterablePlace,
  PlaneSpec,
  PlaneState,
  PlaneVariant,
  PrayerName,
  VehicleState,
} from './types';
import {
  AIRPORT_RUNWAY,
  FTH_BRIDGE_TOWER_X,
  groundHeightAt,
  isOnBridgeDeck,
  PRISON_COMPOUND,
  projectOntoBridge,
  SEA_LEVEL,
  WORLD_BOUND,
} from './worldData';

export const VEHICLE_CONFIG = {
  mass: 1350,
  engineForce: 10800,
  reverseForce: 5800,
  brakeForce: 15500,
  handbrakeForce: 9200,
  maxForwardSpeedMs: 220 / 3.6,
  maxReverseSpeedMs: 35 / 3.6,
  // Reworked gentle progressive steering (no twitchy over-rotation)
  maxSteerAngle: 0.35, // ~20 deg
  steerRackSpeed: 5.2,
  wheelBase: 2.95,
  dragCoeff: 0.42,
  rollingResistance: 320,
  normalLateralGrip: 10.5,
  driftLateralGrip: 2.6,
  vehicleRadius: 1.55,
};

export const PLANE_SPECS: Record<PlaneVariant, PlaneSpec> = {
  // F-16 Şahin Jet: Supersonic interceptor — explosive thrust, agile roll/turn, high top speed
  fighter: {
    massKg: 9200,
    maxSpeedMs: 128,
    stallSpeedMs: 26,
    liftSpeedMs: 34,
    accel: 44,
    dragCoeff: 0.0024,
    wingLiftFactor: 1.15,
    maxBankRad: 0.96,
    turnRate: 1.25,
    pitchRate: 1.15,
    groundOffset: 1.15,
    wheelBrakeDecel: 32,
  },
  // Anadolu 737 Yolcu: Heavy commercial twin-jet — long runway roll, wide smooth turns, gentle pitch
  airliner: {
    massKg: 42000,
    maxSpeedMs: 92,
    stallSpeedMs: 25,
    liftSpeedMs: 32,
    accel: 19,
    dragCoeff: 0.0021,
    wingLiftFactor: 1.0,
    maxBankRad: 0.48,
    turnRate: 0.52,
    pitchRate: 0.58,
    groundOffset: 1.95,
    wheelBrakeDecel: 22,
  },
  // Cessna Akrobasi: Light STOL propeller plane — ultra-short takeoff, nimble low-speed handling
  prop: {
    massKg: 1150,
    maxSpeedMs: 64,
    stallSpeedMs: 13,
    liftSpeedMs: 19,
    accel: 24,
    dragCoeff: 0.0048,
    wingLiftFactor: 1.28,
    maxBankRad: 0.88,
    turnRate: 1.05,
    pitchRate: 1.05,
    groundOffset: 1.05,
    wheelBrakeDecel: 28,
  },
  // Kartal Özel Jet: Sleek twin-engine business jet — fast cruise, responsive executive handling
  bizjet: {
    massKg: 8400,
    maxSpeedMs: 102,
    stallSpeedMs: 22,
    liftSpeedMs: 28,
    accel: 30,
    dragCoeff: 0.0025,
    wingLiftFactor: 1.1,
    maxBankRad: 0.68,
    turnRate: 0.88,
    pitchRate: 0.86,
    groundOffset: 1.25,
    wheelBrakeDecel: 27,
  },
};

export const PRAYER_SCHEDULE: { name: PrayerName; hour: number; minute: number }[] = [
  { name: 'İmsak', hour: 5, minute: 15 },
  { name: 'Öğle', hour: 12, minute: 45 },
  { name: 'İkindi', hour: 16, minute: 15 },
  { name: 'Akşam', hour: 19, minute: 45 },
  { name: 'Yatsı', hour: 21, minute: 15 },
];

export function resolveDayNightState(cycleProgress: number): DayNightInfo {
  // Asymmetric clock mapping:
  // 0.00..0.75 of real cycle -> 06:00..20:00 (14 hours of bright daytime!)
  // 0.75..1.00 of real cycle -> 20:00..06:00 (10 hours of dusk/night/dawn)
  const p = ((cycleProgress % 1) + 1) % 1;
  let hourFloat: number;
  if (p < 0.75) {
    hourFloat = 6 + (p / 0.75) * 14; // 6.0 -> 20.0
  } else {
    hourFloat = 20 + ((p - 0.75) / 0.25) * 10; // 20.0 -> 30.0 (wraps at 24)
  }
  const wrappedHour = hourFloat % 24;
  const hour = Math.floor(wrappedHour);
  const minute = Math.floor((wrappedHour - hour) * 60);
  const clockLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  const isDaytime = wrappedHour >= 6 && wrappedHour < 20;
  // Smooth sun elevation (-1 at midnight, +1 at 13:00 solar noon)
  const sunElevation = Math.sin(((wrappedHour - 6) / 14) * Math.PI);
  const clampedElev = isDaytime ? Math.max(0.08, sunElevation) : -0.35;

  // Determine current/just-started prayer window (within 35 in-game minutes)
  const totalMins = hour * 60 + minute;
  let activePrayer: PrayerName | null = null;
  for (const ps of PRAYER_SCHEDULE) {
    const targetMins = ps.hour * 60 + ps.minute;
    if (totalMins >= targetMins && totalMins <= targetMins + 35) {
      activePrayer = ps.name;
      break;
    }
  }

  return {
    timeOfDay: wrappedHour / 24,
    hour,
    minute,
    clockLabel,
    isDaytime,
    sunElevation: clampedElev,
    activePrayer,
  };
}

export function createInitialVehicleState(): VehicleState {
  return {
    id: 'car-player',
    variant: 'coupe',
    colorHex: '#c81422',
    x: 0,
    y: groundHeightAt(0, 0),
    z: 0,
    vx: 0,
    vz: 0,
    rotation: 0,
    speedKmh: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    gear: 'N (BOŞ)',
    rpmRatio: 0.12,
    isDrifting: false,
    isBraking: false,
    vy: 0,
    isAirborne: false,
  };
}

export function resolveGearLabel(
  forwardSpeed: number,
  inputs: ControlInputs,
): VehicleState['gear'] {
  if (inputs.handbrake > 0.5 && Math.abs(forwardSpeed) < 1.0) {
    return 'P (EL FRENİ)';
  }
  if (
    forwardSpeed < -0.6 ||
    (Math.abs(forwardSpeed) <= 0.6 && inputs.brake > 0.3 && inputs.throttle < 0.1)
  ) {
    return 'R (GERİ)';
  }
  if (forwardSpeed > 0.6 || inputs.throttle > 0.1) {
    return 'D (OTOMATİK)';
  }
  return 'N (BOŞ)';
}

function resolveCircleAABB(
  x: number,
  z: number,
  vx: number,
  vz: number,
  r: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  bounce: number,
): { x: number; z: number; vx: number; vz: number; hit: boolean; impact: number } {
  const closestX = Math.max(minX, Math.min(x, maxX));
  const closestZ = Math.max(minZ, Math.min(z, maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= r * r) {
    return { x, z, vx, vz, hit: false, impact: 0 };
  }

  let nx = 0;
  let nz = 0;
  let penetration = 0;
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    nz = dz / dist;
    penetration = r - dist;
  } else {
    const penL = Math.abs(x - minX);
    const penR = Math.abs(maxX - x);
    const penB = Math.abs(z - minZ);
    const penT = Math.abs(maxZ - z);
    const minP = Math.min(penL, penR, penB, penT);
    if (minP === penL) {
      nx = -1;
      penetration = penL + r;
    } else if (minP === penR) {
      nx = 1;
      penetration = penR + r;
    } else if (minP === penB) {
      nz = -1;
      penetration = penB + r;
    } else {
      nz = 1;
      penetration = penT + r;
    }
  }

  const nextX = x + nx * penetration;
  const nextZ = z + nz * penetration;
  let nextVx = vx;
  let nextVz = vz;
  let impact = 0;

  const vn = vx * nx + vz * nz;
  if (vn < 0) {
    impact = -vn;
    nextVx -= (1 + bounce) * vn * nx;
    nextVz -= (1 + bounce) * vn * nz;
    nextVx *= 0.78;
    nextVz *= 0.78;
  }

  return { x: nextX, z: nextZ, vx: nextVx, vz: nextVz, hit: true, impact };
}

export function resolvePrisonCompoundCollision(
  x: number,
  z: number,
  vx: number,
  vz: number,
  radius: number,
  wallBreached: boolean,
  bounce = 0.2,
): { x: number; z: number; vx: number; vz: number; hit: boolean; impact: number } {
  let nx = x;
  let nz = z;
  let nvx = vx;
  let nvz = vz;
  let hit = false;
  let impact = 0;

  // Quick broad-phase bounds check around prison block (-200, -280)
  if (
    nx + radius < PRISON_COMPOUND.outerMinX - 1 ||
    nx - radius > PRISON_COMPOUND.outerMaxX + 1 ||
    nz + radius < PRISON_COMPOUND.outerMinZ - 1 ||
    nz - radius > PRISON_COMPOUND.outerMaxZ + 1
  ) {
    return { x: nx, z: nz, vx: nvx, vz: nvz, hit: false, impact: 0 };
  }

  const wallBoxes: [number, number, number, number][] = [
    // Cellblock building mass (North half of prison compound)
    [PRISON_COMPOUND.outerMinX, PRISON_COMPOUND.outerMaxX, PRISON_COMPOUND.outerMinZ, PRISON_COMPOUND.yardMinZ],
    // South courtyard perimeter fence
    [PRISON_COMPOUND.yardMinX - 1.2, PRISON_COMPOUND.outerMaxX, PRISON_COMPOUND.yardMaxZ, PRISON_COMPOUND.outerMaxZ],
    // East courtyard perimeter fence
    [PRISON_COMPOUND.yardMaxX, PRISON_COMPOUND.outerMaxX, PRISON_COMPOUND.yardMinZ, PRISON_COMPOUND.outerMaxZ],
    // West wall north of breach corridor
    [PRISON_COMPOUND.breachWallX - 0.8, PRISON_COMPOUND.breachWallX + 0.8, PRISON_COMPOUND.yardMinZ - 0.8, PRISON_COMPOUND.breachMinZ],
    // West wall south of breach corridor
    [PRISON_COMPOUND.breachWallX - 0.8, PRISON_COMPOUND.breachWallX + 0.8, PRISON_COMPOUND.breachMaxZ, PRISON_COMPOUND.outerMaxZ],
  ];

  if (!wallBreached) {
    wallBoxes.push([
      PRISON_COMPOUND.breachWallX - 0.8,
      PRISON_COMPOUND.breachWallX + 0.8,
      PRISON_COMPOUND.breachMinZ,
      PRISON_COMPOUND.breachMaxZ,
    ]);
  }

  for (const [minX, maxX, minZ, maxZ] of wallBoxes) {
    const res = resolveCircleAABB(nx, nz, nvx, nvz, radius, minX, maxX, minZ, maxZ, bounce);
    if (res.hit) {
      nx = res.x;
      nz = res.z;
      nvx = res.vx;
      nvz = res.vz;
      hit = true;
      impact = Math.max(impact, res.impact);
    }
  }

  return { x: nx, z: nz, vx: nvx, vz: nvz, hit, impact };
}

export interface CarCollisionHit {
  index: number;
  pushX: number;
  pushZ: number;
  dvx: number;
  dvz: number;
  yawDelta: number;
  impact: number;
}

export interface TrafficCollisionHit {
  index: number;
  pushX: number;
  pushZ: number;
  impact: number;
}

export interface SimpleCarObstacle {
  id?: string;
  x: number;
  z: number;
  vx?: number;
  vz?: number;
  rotation: number;
}

export interface SimpleTrafficObstacle {
  x: number;
  z: number;
  rotation: number;
  speed?: number;
  dir?: number;
  axis?: 'x' | 'z';
}

export type WallCollisionResolver = (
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

export function computeLandingShakeTrauma(landingImpact: number): number {
  if (landingImpact <= 5.5) return 0;
  return Math.min(0.85, (landingImpact - 4.0) * 0.048);
}

export function stepVehiclePhysics(
  prev: VehicleState,
  inputs: ControlInputs,
  dt: number,
  buildings: readonly CityBuilding[],
  enterables: readonly EnterablePlace[] = [],
  otherCars: readonly SimpleCarObstacle[] = [],
  traffic: readonly SimpleTrafficObstacle[] = [],
  groundFn: (x: number, z: number, refY?: number) => number = groundHeightAt,
  skipSeaGuard = false,
  wallCollisionFn?: WallCollisionResolver,
): {
  state: VehicleState;
  collided: boolean;
  impactSpeed: number;
  landingImpact: number;
  carHits: CarCollisionHit[];
  trafficHits: TrafficCollisionHit[];
} {
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
  const cfg = VEHICLE_CONFIG;

  const prevVy = prev.vy ?? 0;
  const wasAirborne = prev.isAirborne ?? false;
  const throttle = Math.min(1, Math.max(0, inputs.throttle));
  const brake = Math.min(1, Math.max(0, inputs.brake));
  const steerInput = Math.min(1, Math.max(-1, inputs.steer));
  const handbrake = inputs.handbrake > 0.5 ? 1 : 0;

  const sinR = Math.sin(prev.rotation);
  const cosR = Math.cos(prev.rotation);

  let forwardSpeed = prev.vx * sinR + prev.vz * cosR;
  let lateralSpeed = prev.vx * cosR - prev.vz * sinR;

  // Smooth, non-twitchy steering curve
  const speedRatio = Math.min(1, Math.abs(forwardSpeed) / cfg.maxForwardSpeedMs);
  const maxSteerAtSpeed = cfg.maxSteerAngle * (1 - 0.68 * Math.pow(speedRatio, 0.85));
  const targetSteerAngle = -steerInput * maxSteerAtSpeed;
  const steerLerp = 1 - Math.exp(-cfg.steerRackSpeed * safeDt);
  const steerAngle = prev.steerAngle + (targetSteerAngle - prev.steerAngle) * steerLerp;

  let longForce = 0;
  let isBraking = false;
  let longAccel = 0;
  let slopeAngle = 0;
  let hCenter = prev.y;
  let hBack = prev.y;

  if (!wasAirborne) {
    if (throttle > 0.01) {
      if (forwardSpeed < -0.5) {
        longForce += cfg.brakeForce * throttle;
        isBraking = true;
      } else {
        const powerFactor = 1 - 0.35 * Math.pow(speedRatio, 1.8);
        longForce += cfg.engineForce * throttle * powerFactor;
      }
    }

    if (brake > 0.01) {
      if (forwardSpeed > 0.5) {
        longForce -= cfg.brakeForce * brake;
        isBraking = true;
      } else {
        longForce -= cfg.reverseForce * brake;
      }
    }

    if (handbrake) {
      isBraking = true;
      if (Math.abs(forwardSpeed) > 0.25) {
        longForce -= Math.sign(forwardSpeed) * cfg.handbrakeForce;
      } else {
        forwardSpeed = 0;
      }
    }

    // Slope gravity contribution from terrain grade & ramp climb rate
    hCenter = groundFn(prev.x, prev.z, prev.y);
    const hAhead = groundFn(prev.x + sinR * 1.6, prev.z + cosR * 1.6, prev.y);
    hBack = groundFn(prev.x - sinR * 1.6, prev.z - cosR * 1.6, prev.y);
    slopeAngle = Math.atan2(hAhead - hBack, 3.2);
    const slopeGravityForce = -cfg.mass * 9.81 * Math.sin(slopeAngle) * 0.65;

    const aeroDrag = -cfg.dragCoeff * forwardSpeed * Math.abs(forwardSpeed) * 1.4;
    const rolling =
      Math.abs(forwardSpeed) > 0.05
        ? -Math.sign(forwardSpeed) * cfg.rollingResistance
        : 0;

    longAccel =
      (longForce + slopeGravityForce + aeroDrag + rolling) / cfg.mass;
    forwardSpeed += longAccel * safeDt;
    forwardSpeed = Math.max(
      -cfg.maxReverseSpeedMs,
      Math.min(cfg.maxForwardSpeedMs, forwardSpeed),
    );
    if (
      throttle < 0.02 &&
      brake < 0.02 &&
      Math.abs(forwardSpeed) < 0.15 &&
      Math.abs(slopeAngle) < 0.03
    ) {
      forwardSpeed = 0;
    }
  } else {
    // Mid-air flight: tires off asphalt, preserve horizontal jump/glide momentum with light aero drag
    const airDrag = -cfg.dragCoeff * forwardSpeed * Math.abs(forwardSpeed) * 0.42;
    longAccel = airDrag / cfg.mass;
    forwardSpeed += longAccel * safeDt;
  }

  // Smooth bicycle yaw kinematics on ground, or subtle mid-air yaw trim while flying
  let rotation = prev.rotation;
  if (!wasAirborne) {
    if (Math.abs(forwardSpeed) > 0.15) {
      const angularVel = (forwardSpeed / cfg.wheelBase) * Math.tan(steerAngle) * 0.78;
      const driftYawBoost = handbrake && Math.abs(forwardSpeed) > 5 ? 1.32 : 1.0;
      rotation += angularVel * driftYawBoost * safeDt;
    }
  } else {
    rotation -= steerInput * 0.4 * safeDt;
  }

  const isSliding =
    !wasAirborne &&
    ((handbrake === 1 && Math.abs(forwardSpeed) > 5) ||
      Math.abs(lateralSpeed) > 3.5);
  const lateralGrip = wasAirborne
    ? 0.35
    : handbrake
      ? cfg.driftLateralGrip
      : cfg.normalLateralGrip;
  lateralSpeed *= Math.exp(-lateralGrip * safeDt);
  if (!wasAirborne && handbrake && Math.abs(forwardSpeed) > 6 && Math.abs(steerAngle) > 0.06) {
    lateralSpeed += Math.sign(steerAngle) * Math.abs(forwardSpeed) * 0.22 * safeDt * 6;
  }

  const newSin = Math.sin(rotation);
  const newCos = Math.cos(rotation);
  let vx = forwardSpeed * newSin + lateralSpeed * newCos;
  let vz = forwardSpeed * newCos - lateralSpeed * newSin;

  let x = prev.x + vx * safeDt;
  let z = prev.z + vz * safeDt;
  let collided = false;
  let impactSpeed = 0;
  const carHits: CarCollisionHit[] = [];
  const trafficHits: TrafficCollisionHit[] = [];

  // Keep grounded land vehicles on road/bridge/land and guard curved bridge rails smoothly
  if (!skipSeaGuard) {
    const bridgeProj = projectOntoBridge(x, z);
    const onBridgePrev = isOnBridgeDeck(prev.x, prev.z);
    const railHalf = bridgeProj.halfWidth - 0.45;

    if (bridgeProj.onDeck && bridgeProj.s > 0.02 && bridgeProj.s < 0.98) {
      if (Math.abs(bridgeProj.lateral) > railHalf) {
        const sign = Math.sign(bridgeProj.lateral);
        const excess = Math.abs(bridgeProj.lateral) - railHalf;
        const rnx = -bridgeProj.tangentZ;
        const rnz = bridgeProj.tangentX;
        x -= rnx * sign * excess;
        z -= rnz * sign * excess;
        const vLat = vx * (rnx * sign) + vz * (rnz * sign);
        if (vLat > 0) {
          impactSpeed = Math.max(impactSpeed, vLat);
          vx -= 1.35 * vLat * (rnx * sign);
          vz -= 1.35 * vLat * (rnz * sign);
          collided = true;
        }
      }
    } else if (!bridgeProj.onDeck && !onBridgePrev && !wasAirborne && prev.y <= SEA_LEVEL + 1.5) {
      // Keep grounded land vehicles from driving deep into sea or valley lake
      const nextH = groundFn(x, z, prev.y);
      if (nextH < SEA_LEVEL + 0.15) {
        x = prev.x;
        z = prev.z;
        vx *= -0.3;
        vz *= -0.3;
        collided = true;
      }
    }
  }

  // Collide against decorative buildings
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const res = resolveCircleAABB(
      x,
      z,
      vx,
      vz,
      cfg.vehicleRadius,
      b.x - b.width * 0.5,
      b.x + b.width * 0.5,
      b.z - b.depth * 0.5,
      b.z + b.depth * 0.5,
      0.35,
    );
    if (res.hit) {
      x = res.x;
      z = res.z;
      vx = res.vx;
      vz = res.vz;
      collided = true;
      impactSpeed = Math.max(impactSpeed, res.impact);
    }
  }

  // Collide against enterable shops/home/mosque exteriors (cars park outside)
  for (let i = 0; i < enterables.length; i++) {
    const ep = enterables[i];
    const res = resolveCircleAABB(
      x,
      z,
      vx,
      vz,
      cfg.vehicleRadius,
      ep.x - ep.width * 0.5,
      ep.x + ep.width * 0.5,
      ep.z - ep.depth * 0.5,
      ep.z + ep.depth * 0.5,
      0.3,
    );
    if (res.hit) {
      x = res.x;
      z = res.z;
      vx = res.vx;
      vz = res.vz;
      collided = true;
      impactSpeed = Math.max(impactSpeed, res.impact);
    }
  }

  if (!skipSeaGuard) {
    const prisonRes = resolvePrisonCompoundCollision(x, z, vx, vz, cfg.vehicleRadius, false, 0.3);
    if (prisonRes.hit) {
      x = prisonRes.x;
      z = prisonRes.z;
      vx = prisonRes.vx;
      vz = prisonRes.vz;
      collided = true;
      impactSpeed = Math.max(impactSpeed, prisonRes.impact);
    }
  }

  // Collide against custom 3D map walls/buildings if provided
  if (wallCollisionFn) {
    const wallRes = wallCollisionFn(x, z, prev.y, vx, vz, cfg.vehicleRadius);
    if (wallRes.collided) {
      x = wallRes.x;
      z = wallRes.z;
      vx = wallRes.vx;
      vz = wallRes.vz;
      collided = true;
      impactSpeed = Math.max(impactSpeed, wallRes.impactSpeed);
    }
  }

  // Collide against other parked/owned cars (2-circle hull per vehicle)
  const hullOffset = 1.05;
  const hullR = 1.0;
  const minHullDist = hullR * 2;
  for (let i = 0; i < otherCars.length; i++) {
    const oc = otherCars[i];
    if (oc.id && oc.id === prev.id) continue;
    const oSin = Math.sin(oc.rotation);
    const oCos = Math.cos(oc.rotation);
    let bestPen = 0;
    let bestNx = 0;
    let bestNz = 0;
    let bestHitOffsetX = 0;
    let bestHitOffsetZ = 0;

    for (const sa of [-hullOffset, hullOffset]) {
      const ax = x + newSin * sa;
      const az = z + newCos * sa;
      for (const so of [-hullOffset, hullOffset]) {
        const ox = oc.x + oSin * so;
        const oz = oc.z + oCos * so;
        const dx = ax - ox;
        const dz = az - oz;
        const dist = Math.hypot(dx, dz);
        if (dist < minHullDist) {
          const pen = minHullDist - dist;
          if (pen > bestPen) {
            bestPen = pen;
            if (dist > 1e-4) {
              bestNx = dx / dist;
              bestNz = dz / dist;
            } else {
              bestNx = -newSin;
              bestNz = -newCos;
            }
            bestHitOffsetX = ox - oc.x;
            bestHitOffsetZ = oz - oc.z;
          }
        }
      }
    }

    if (bestPen > 0) {
      // Separate both vehicles cleanly
      x += bestNx * bestPen * 0.65;
      z += bestNz * bestPen * 0.65;
      const ovx = oc.vx ?? 0;
      const ovz = oc.vz ?? 0;
      const rvx = vx - ovx;
      const rvz = vz - ovz;
      const vn = rvx * bestNx + rvz * bestNz;
      let hitImpact = 0;
      let dvx = 0;
      let dvz = 0;
      let yawDelta = 0;

      if (vn < 0) {
        hitImpact = -vn;
        const bounce = 0.45;
        const j = -(1 + bounce) * vn * 0.55;
        vx += j * bestNx;
        vz += j * bestNz;
        vx *= 0.85;
        vz *= 0.85;
        dvx = -j * bestNx;
        dvz = -j * bestNz;
        const torqueCross =
          bestHitOffsetX * (-bestNz) - bestHitOffsetZ * (-bestNx);
        yawDelta = Math.max(
          -0.16,
          Math.min(0.16, torqueCross * hitImpact * 0.012),
        );
      } else {
        hitImpact = Math.max(hitImpact, bestPen * 4);
      }

      collided = true;
      impactSpeed = Math.max(impactSpeed, hitImpact);
      carHits.push({
        index: i,
        pushX: -bestNx * bestPen * 0.35,
        pushZ: -bestNz * bestPen * 0.35,
        dvx,
        dvz,
        yawDelta,
        impact: hitImpact,
      });
    }
  }

  // Collide against moving AI traffic cars
  for (let i = 0; i < traffic.length; i++) {
    const tr = traffic[i];
    const tSin = Math.sin(tr.rotation);
    const tCos = Math.cos(tr.rotation);
    const tSpeed = tr.speed ?? 0;
    const tvx = tSin * tSpeed;
    const tvz = tCos * tSpeed;

    let bestPen = 0;
    let bestNx = 0;
    let bestNz = 0;
    for (const sa of [-hullOffset, hullOffset]) {
      const ax = x + newSin * sa;
      const az = z + newCos * sa;
      for (const st of [-hullOffset, hullOffset]) {
        const tx = tr.x + tSin * st;
        const tz = tr.z + tCos * st;
        const dx = ax - tx;
        const dz = az - tz;
        const dist = Math.hypot(dx, dz);
        if (dist < minHullDist) {
          const pen = minHullDist - dist;
          if (pen > bestPen) {
            bestPen = pen;
            if (dist > 1e-4) {
              bestNx = dx / dist;
              bestNz = dz / dist;
            } else {
              bestNx = -newSin;
              bestNz = -newCos;
            }
          }
        }
      }
    }

    if (bestPen > 0) {
      x += bestNx * bestPen * 0.72;
      z += bestNz * bestPen * 0.72;
      const rvx = vx - tvx;
      const rvz = vz - tvz;
      const vn = rvx * bestNx + rvz * bestNz;
      let hitImpact = bestPen * 4;
      if (vn < 0) {
        hitImpact = -vn;
        const bounce = 0.45;
        const j = -(1 + bounce) * vn * 0.62;
        vx += j * bestNx;
        vz += j * bestNz;
        vx *= 0.84;
        vz *= 0.84;
      }
      collided = true;
      impactSpeed = Math.max(impactSpeed, hitImpact);
      trafficHits.push({
        index: i,
        pushX: -bestNx * bestPen * 0.35,
        pushZ: -bestNz * bestPen * 0.35,
        impact: hitImpact,
      });
    }
  }

  // World bounds (expanded for large scaled custom 3D maps)
  const bound = skipSeaGuard ? 2400 : WORLD_BOUND - 10;
  if (x > bound) { x = bound; vx *= -0.4; collided = true; }
  if (x < -bound) { x = -bound; vx *= -0.4; collided = true; }
  if (z > bound) { z = bound; vz *= -0.4; collided = true; }
  if (z < -bound) { z = -bound; vz *= -0.4; collided = true; }

  const groundY = groundFn(x, z, prev.y);
  forwardSpeed = vx * newSin + vz * newCos;
  lateralSpeed = vx * newCos - vz * newSin;
  const horizSpeed = Math.hypot(vx, vz);
  const speedKmh = horizSpeed * 3.6;

  // Vertical airborne ballistic trajectory, ramp launch, and heavy landing physics
  let y = groundY;
  let vy = 0;
  let isAirborne = false;
  let landingImpact = 0;
  let landingImpactPitch = 0;
  const airGravity = 15.8;

  if (!wasAirborne) {
    const rampSlope = (hCenter - hBack) / 1.6;
    const rampVy = Math.max(-4, Math.min(16, rampSlope * forwardSpeed));
    const projectedY = prev.y + Math.max(0, rampVy) * safeDt;
    if (projectedY - groundY > 0.14) {
      // Launched off a ramp, hill crest, cliff, or elevated ledge!
      vy = Math.max(-48, Math.max(0, rampVy) - airGravity * safeDt);
      y = prev.y + vy * safeDt;
      if (y <= groundY) {
        y = groundY;
        vy = 0;
        isAirborne = false;
      } else {
        isAirborne = true;
      }
    } else {
      y = groundY;
      isAirborne = false;
      vy = Math.max(-6, Math.min(16, (groundY - prev.y) / safeDt));
    }
  } else {
    vy = Math.max(-48, prevVy - airGravity * safeDt);
    y = prev.y + vy * safeDt;
    if (y <= groundY) {
      const landingSpeed = Math.max(0, -vy);
      y = groundY;
      isAirborne = false;
      vy = 0;
      if (landingSpeed > 5.5) {
        landingImpact = landingSpeed;
        landingImpactPitch = Math.min(0.22, landingSpeed * 0.013);
      }
    } else {
      isAirborne = true;
    }
  }

  // Terrain slope / ballistic trajectory pitch + dynamic suspension / mid-air bank roll
  let targetPitch: number;
  let targetRoll: number;
  if (isAirborne) {
    const flightPitch = -Math.atan2(vy, Math.max(8, horizSpeed)) * 0.55;
    targetPitch = Math.max(-0.42, Math.min(0.45, flightPitch));
    targetRoll = steerInput * 0.14;
  } else {
    const hF = groundFn(x + newSin * 1.6, z + newCos * 1.6, y);
    const hB = groundFn(x - newSin * 1.6, z - newCos * 1.6, y);
    const terrainPitch = -Math.atan2(hF - hB, 3.2);
    const suspPitch = Math.max(-0.04, Math.min(0.04, -longAccel * 0.0034));
    targetPitch = terrainPitch + suspPitch + landingImpactPitch;
    const yawRateApprox = (forwardSpeed / cfg.wheelBase) * Math.tan(steerAngle);
    targetRoll = Math.max(-0.065, Math.min(0.065, yawRateApprox * forwardSpeed * 0.0026));
  }

  const suspLerp = 1 - Math.exp(-(isAirborne ? 6.5 : 10) * safeDt);
  const pitch = prev.pitch + (targetPitch - prev.pitch) * suspLerp;
  const roll = prev.roll + (targetRoll - prev.roll) * suspLerp;

  const wheelSpin = prev.wheelSpin + (forwardSpeed / 0.35) * safeDt;

  const gearWindow = (speedKmh % 42) / 42;
  const targetRpm = Math.min(
    1,
    0.14 + (speedKmh > 2 ? 0.25 + gearWindow * 0.55 : 0) + throttle * 0.2,
  );
  const rpmRatio =
    prev.rpmRatio + (targetRpm - prev.rpmRatio) * (1 - Math.exp(-8 * safeDt));

  return {
    state: {
      ...prev,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      isAirborne,
      rotation,
      speedKmh,
      forwardSpeed,
      lateralSpeed,
      steerAngle,
      pitch,
      roll,
      wheelSpin,
      gear: resolveGearLabel(forwardSpeed, inputs),
      rpmRatio,
      isDrifting: isSliding && speedKmh > 18,
      isBraking,
    },
    collided,
    impactSpeed,
    landingImpact,
    carHits,
    trafficHits,
  };
}

export function stepParkedCarCoast(
  prev: VehicleState,
  dt: number,
  buildings: readonly CityBuilding[],
  enterables: readonly EnterablePlace[] = [],
  groundFn: (x: number, z: number, refY?: number) => number = groundHeightAt,
  skipSeaGuard = false,
  wallCollisionFn?: WallCollisionResolver,
): VehicleState {
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
  const damp = Math.exp(-3.2 * safeDt);
  let vx = prev.vx * damp;
  let vz = prev.vz * damp;
  if (Math.hypot(vx, vz) < 0.08) {
    vx = 0;
    vz = 0;
  }

  let x = prev.x + vx * safeDt;
  let z = prev.z + vz * safeDt;

  if (!skipSeaGuard && !isOnBridgeDeck(x, z) && groundFn(x, z, prev.y) < SEA_LEVEL + 0.15) {
    x = prev.x;
    z = prev.z;
    vx *= -0.35;
    vz *= -0.35;
  }

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const res = resolveCircleAABB(
      x,
      z,
      vx,
      vz,
      VEHICLE_CONFIG.vehicleRadius,
      b.x - b.width * 0.5,
      b.x + b.width * 0.5,
      b.z - b.depth * 0.5,
      b.z + b.depth * 0.5,
      0.35,
    );
    if (res.hit) {
      x = res.x;
      z = res.z;
      vx = res.vx;
      vz = res.vz;
    }
  }

  for (let i = 0; i < enterables.length; i++) {
    const ep = enterables[i];
    const res = resolveCircleAABB(
      x,
      z,
      vx,
      vz,
      VEHICLE_CONFIG.vehicleRadius,
      ep.x - ep.width * 0.5,
      ep.x + ep.width * 0.5,
      ep.z - ep.depth * 0.5,
      ep.z + ep.depth * 0.5,
      0.3,
    );
    if (res.hit) {
      x = res.x;
      z = res.z;
      vx = res.vx;
      vz = res.vz;
    }
  }

  if (!skipSeaGuard) {
    const prisonRes = resolvePrisonCompoundCollision(x, z, vx, vz, VEHICLE_CONFIG.vehicleRadius, false, 0.3);
    if (prisonRes.hit) {
      x = prisonRes.x;
      z = prisonRes.z;
      vx = prisonRes.vx;
      vz = prisonRes.vz;
    }
  }

  if (wallCollisionFn) {
    const wallRes = wallCollisionFn(x, z, prev.y, vx, vz, VEHICLE_CONFIG.vehicleRadius);
    if (wallRes.collided) {
      x = wallRes.x;
      z = wallRes.z;
      vx = wallRes.vx;
      vz = wallRes.vz;
    }
  }

  const sinR = Math.sin(prev.rotation);
  const cosR = Math.cos(prev.rotation);
  const forwardSpeed = vx * sinR + vz * cosR;
  const speedKmh = Math.hypot(vx, vz) * 3.6;

  return {
    ...prev,
    x,
    y: groundFn(x, z, prev.y),
    z,
    vx,
    vz,
    speedKmh,
    forwardSpeed,
    lateralSpeed: vx * cosR - vz * sinR,
    wheelSpin: prev.wheelSpin + (forwardSpeed / 0.35) * safeDt,
  };
}

export const CHARACTER_TURN_SPEED_RAD_S = 1.85;

export function stepCharacterPhysics(
  prev: CharacterState,
  inputs: ControlInputs,
  cameraYaw: number,
  dt: number,
  buildings: readonly CityBuilding[],
  enterables: readonly EnterablePlace[],
  otherCars: readonly SimpleCarObstacle[] = [],
  traffic: readonly SimpleTrafficObstacle[] = [],
  groundFn: (x: number, z: number, refY?: number) => number = groundHeightAt,
  skipSeaGuard = false,
  wallCollisionFn?: WallCollisionResolver,
  prisonWallBreached = false,
): CharacterState {
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);

  if (prev.isPraying) {
    const nextTimer = prev.prayerTimer + safeDt;
    return {
      ...prev,
      prayerTimer: nextTimer,
      isPraying: nextTimer < 6.0,
      isMoving: false,
    };
  }

  // Direct, slow, comfortable yaw turning (A = turn left, D = turn right) + forward/back walking
  const steer = Math.max(-1, Math.min(1, inputs.steer));
  const fwd = Math.max(-1, Math.min(1, inputs.throttle - inputs.brake));
  const moveSpeed = inputs.sprint > 0.5 ? 10.2 : 6.0;

  let x = prev.x;
  let z = prev.z;
  let rotation = prev.rotation - steer * CHARACTER_TURN_SPEED_RAD_S * safeDt;
  let isMoving = false;
  let isSprinting = false;
  let isMovingBackward = false;
  let walkCycle = prev.walkCycle;

  // Use facing yaw (matches cameraYaw when third-person camera follows character)
  const heading = Math.abs(steer) > 0.02 ? rotation : cameraYaw;
  if (Math.abs(fwd) > 0.05) {
    isMoving = true;
    isSprinting = inputs.sprint > 0.5 && fwd > 0.05;
    isMovingBackward = fwd < -0.05;
    const dirSign = fwd > 0 ? 1 : -0.65;
    const stepSpeed = Math.abs(fwd) * moveSpeed * dirSign;
    x += Math.sin(heading) * stepSpeed * safeDt;
    z += Math.cos(heading) * stepSpeed * safeDt;
    walkCycle += Math.abs(stepSpeed) * safeDt * 1.45;
  } else if (Math.abs(steer) > 0.08) {
    // Subtle step animation while pivoting on foot
    isMoving = true;
    walkCycle += Math.abs(steer) * 2.8 * safeDt;
  }

  // Jump & Gravity
  let vy = prev.vy;
  let y = prev.y;
  if (inputs.handbrake > 0.5 && prev.isGrounded) {
    vy = 6.6;
  }
  vy -= 18.0 * safeDt;
  y += vy * safeDt;

  // Prevent walking into deep water unless on harbor pier (z in 18..36) or FTH Bridge
  let floorY = Math.max(0.0, groundFn(x, z, prev.y));
  if (!skipSeaGuard) {
    const onPier = x >= 130 && x <= 156 && z >= 18 && z <= 36;
    const bridgeProjChar = projectOntoBridge(x, z);
    const onBridgeChar = bridgeProjChar.onDeck || isOnBridgeDeck(prev.x, prev.z);
    if (bridgeProjChar.onDeck && bridgeProjChar.s > 0.02 && bridgeProjChar.s < 0.98) {
      const charRailHalf = bridgeProjChar.halfWidth - 0.35;
      if (Math.abs(bridgeProjChar.lateral) > charRailHalf) {
        const sign = Math.sign(bridgeProjChar.lateral);
        const excess = Math.abs(bridgeProjChar.lateral) - charRailHalf;
        const rnx = -bridgeProjChar.tangentZ;
        const rnz = bridgeProjChar.tangentX;
        x -= rnx * sign * excess;
        z -= rnz * sign * excess;
      }
    }
    const terrainH = onPier ? Math.max(1.2, groundFn(x, z, prev.y)) : groundFn(x, z, prev.y);
    if (terrainH < SEA_LEVEL + 0.05 && !onPier && !onBridgeChar) {
      x = prev.x;
      z = prev.z;
    }
    floorY = onPier ? 1.2 : Math.max(0.1, groundFn(x, z, prev.y));
  }
  let isGrounded = false;
  if (y <= floorY) {
    y = floorY;
    vy = 0;
    isGrounded = true;
  }

  // Collide against decorative solid buildings
  const charR = 0.55;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const res = resolveCircleAABB(
      x,
      z,
      0,
      0,
      charR,
      b.x - b.width * 0.5,
      b.x + b.width * 0.5,
      b.z - b.depth * 0.5,
      b.z + b.depth * 0.5,
      0,
    );
    if (res.hit) {
      x = res.x;
      z = res.z;
    }
  }

  // Collide against enterable building exterior walls EXCEPT the doorway opening!
  for (let i = 0; i < enterables.length; i++) {
    const ep = enterables[i];
    const hw = ep.width * 0.5;
    const hd = ep.depth * 0.5;
    const wallT = 0.45;
    const doorHalf = 2.0;

    // 4 walls around the room
    const walls: [number, number, number, number][] = [];
    if (ep.doorFacing !== 'N') walls.push([ep.x - hw, ep.x + hw, ep.z + hd - wallT, ep.z + hd]);
    else {
      walls.push([ep.x - hw, ep.x - doorHalf, ep.z + hd - wallT, ep.z + hd]);
      walls.push([ep.x + doorHalf, ep.x + hw, ep.z + hd - wallT, ep.z + hd]);
    }
    if (ep.doorFacing !== 'S') walls.push([ep.x - hw, ep.x + hw, ep.z - hd, ep.z - hd + wallT]);
    else {
      walls.push([ep.x - hw, ep.x - doorHalf, ep.z - hd, ep.z - hd + wallT]);
      walls.push([ep.x + doorHalf, ep.x + hw, ep.z - hd, ep.z - hd + wallT]);
    }
    if (ep.doorFacing !== 'E') walls.push([ep.x + hw - wallT, ep.x + hw, ep.z - hd, ep.z + hd]);
    else {
      walls.push([ep.x + hw - wallT, ep.x + hw, ep.z - hd, ep.z - doorHalf]);
      walls.push([ep.x + hw - wallT, ep.x + hw, ep.z + doorHalf, ep.z + hd]);
    }
    if (ep.doorFacing !== 'W') walls.push([ep.x - hw, ep.x - hw + wallT, ep.z - hd, ep.z + hd]);
    else {
      walls.push([ep.x - hw, ep.x - hw + wallT, ep.z - hd, ep.z - doorHalf]);
      walls.push([ep.x - hw, ep.x - hw + wallT, ep.z + doorHalf, ep.z + hd]);
    }

    for (const [wMinX, wMaxX, wMinZ, wMaxZ] of walls) {
      const res = resolveCircleAABB(x, z, 0, 0, charR, wMinX, wMaxX, wMinZ, wMaxZ, 0);
      if (res.hit) {
        x = res.x;
        z = res.z;
      }
    }
  }

  if (!skipSeaGuard) {
    const prisonRes = resolvePrisonCompoundCollision(x, z, 0, 0, charR, prisonWallBreached, 0);
    if (prisonRes.hit) {
      x = prisonRes.x;
      z = prisonRes.z;
    }
  }

  if (wallCollisionFn) {
    const wallRes = wallCollisionFn(x, z, y, 0, 0, charR);
    if (wallRes.collided) {
      x = wallRes.x;
      z = wallRes.z;
    }
  }

  // Collide against parked/owned cars and traffic cars so pedestrians can't walk through vehicles
  const carCircleR = 0.95;
  const charCarMinDist = charR + carCircleR;
  const pushOutCar = (cx: number, cz: number, crot: number) => {
    const cSin = Math.sin(crot);
    const cCos = Math.cos(crot);
    for (const sc of [-1.05, 1.05]) {
      const ox = cx + cSin * sc;
      const oz = cz + cCos * sc;
      const dx = x - ox;
      const dz = z - oz;
      const dist = Math.hypot(dx, dz);
      if (dist < charCarMinDist && dist > 1e-4) {
        const pen = charCarMinDist - dist;
        x += (dx / dist) * pen;
        z += (dz / dist) * pen;
      }
    }
  };
  for (let i = 0; i < otherCars.length; i++) {
    pushOutCar(otherCars[i].x, otherCars[i].z, otherCars[i].rotation);
  }
  for (let i = 0; i < traffic.length; i++) {
    pushOutCar(traffic[i].x, traffic[i].z, traffic[i].rotation);
  }

  return {
    ...prev,
    x,
    y,
    z,
    vy,
    rotation,
    walkCycle,
    isMoving,
    isSprinting,
    isMovingBackward,
    isGrounded,
  };
}

export function stepBoatPhysics(
  prev: BoatState,
  inputs: ControlInputs,
  dt: number,
  elapsed: number,
): BoatState {
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
  const sinR = Math.sin(prev.rotation);
  const cosR = Math.cos(prev.rotation);

  let forward = prev.vx * sinR + prev.vz * cosR;
  const thrust = inputs.throttle * 26 - inputs.brake * 14;
  forward += (thrust - forward * 0.72) * safeDt;
  forward = Math.max(-12, Math.min(34, forward));

  const turnRate = -inputs.steer * 1.15 * Math.min(1, (Math.abs(forward) + 4) / 14);
  const rotation = prev.rotation + turnRate * safeDt;

  const newSin = Math.sin(rotation);
  const newCos = Math.cos(rotation);
  const vx = forward * newSin;
  const vz = forward * newCos;

  let x = prev.x + vx * safeDt;
  let z = prev.z + vz * safeDt;

  // Boat stays on water (cannot beach onto mainland/island terrain above water level)
  const isWater = (tx: number, tz: number) => {
    if (isOnBridgeDeck(tx, tz)) return true; // Can pass UNDER FTH Bridge!
    return groundHeightAt(tx, tz) <= 0.1;
  };
  if (!isWater(x, z)) {
    x = prev.x;
    z = prev.z;
    forward *= -0.25;
  }

  const bound = WORLD_BOUND - 15;
  x = Math.max(-bound, Math.min(bound, x));
  z = Math.max(-bound, Math.min(bound, z));

  const waveY = SEA_LEVEL + 0.18 + Math.sin(elapsed * 2.4 + x * 0.12) * 0.09;
  const speedKmh = Math.abs(forward) * 3.6;

  return {
    x,
    y: waveY,
    z,
    vx: forward * newSin,
    vz: forward * newCos,
    rotation,
    speedKmh,
    roll: -inputs.steer * 0.16 * Math.min(1, speedKmh / 45),
    pitch: -(forward / 34) * 0.08 + Math.cos(elapsed * 2.1 + z * 0.1) * 0.02,
  };
}

export function stepPlanePhysics(
  prev: PlaneState,
  inputs: ControlInputs,
  dt: number,
  buildings: readonly CityBuilding[],
): { state: PlaneState; crashedJustNow: boolean } {
  const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
  const spec = PLANE_SPECS[prev.variant];

  // Active Fire Crash Spiral State
  if (prev.isCrashing) {
    const nextTimer = prev.crashTimer - safeDt;
    const sinkY = Math.max(
      Math.max(SEA_LEVEL, groundHeightAt(prev.x, prev.z)) + 0.4,
      prev.y - 16 * safeDt,
    );
    const sinY = Math.sin(prev.yaw);
    const cosY = Math.cos(prev.yaw);
    const fwd = Math.max(8, prev.speedMs * (1 - 0.5 * safeDt));
    return {
      state: {
        ...prev,
        x: prev.x + sinY * fwd * safeDt,
        y: sinkY,
        z: prev.z + cosY * fwd * safeDt,
        roll: prev.roll + 2.6 * safeDt,
        pitch: Math.max(-0.85, prev.pitch - 0.9 * safeDt),
        speedMs: fwd,
        crashTimer: nextTimer,
      },
      crashedJustNow: false,
    };
  }

  let throttle = prev.throttle;
  if (inputs.throttle > 0.1) throttle = Math.min(1, throttle + 0.55 * safeDt);
  else if (inputs.brake > 0.1) throttle = Math.max(0, throttle - 0.65 * safeDt);

  // Thrust vs aerodynamic drag + gravity pitch component
  const thrustAccel = throttle * spec.accel;
  const aeroDrag = spec.dragCoeff * prev.speedMs * prev.speedMs;
  const pitchGravityAccel = prev.isAirborne ? -Math.sin(prev.pitch) * 6.5 : 0;
  let speedMs = Math.max(
    0,
    Math.min(
      spec.maxSpeedMs,
      prev.speedMs + (thrustAccel - aeroDrag + pitchGravityAccel) * safeDt,
    ),
  );
  if (!prev.isAirborne && throttle < 0.05 && inputs.brake > 0.1) {
    speedMs = Math.max(0, speedMs - spec.wheelBrakeDecel * 0.6 * safeDt);
  }
  if (inputs.handbrake > 0.5 && !prev.isAirborne) {
    speedMs = Math.max(0, speedMs - spec.wheelBrakeDecel * safeDt);
  } else if (inputs.handbrake > 0.5 && prev.isAirborne) {
    // Airbrake slows aircraft in mid-air
    speedMs = Math.max(spec.stallSpeedMs * 0.8, speedMs - 14 * safeDt);
  }

  let pitch = prev.pitch;
  let roll = prev.roll;
  let yaw = prev.yaw;
  let isAirborne = prev.isAirborne;

  // Pitch input (ArrowUp / Q pitches nose up; ArrowDown / Z pitches down)
  const pitchCmd = inputs.pitchUp - inputs.pitchDown;
  if (isAirborne || speedMs >= spec.liftSpeedMs * 0.82) {
    pitch += pitchCmd * spec.pitchRate * safeDt;
    pitch = Math.max(-0.68, Math.min(0.72, pitch));
    if (Math.abs(pitchCmd) < 0.05) {
      pitch *= Math.exp(-1.15 * safeDt);
    }
  } else {
    pitch = 0;
  }

  // Aerodynamic stall recovery nose-drop if airborne below stall speed
  if (isAirborne && speedMs < spec.stallSpeedMs) {
    const stallSeverity = 1 - speedMs / spec.stallSpeedMs;
    pitch = Math.max(-0.55, pitch - stallSeverity * 0.75 * safeDt);
  }

  // Coordinated bank & turn
  if (isAirborne) {
    const targetRoll = -inputs.steer * spec.maxBankRad;
    roll += (targetRoll - roll) * (1 - Math.exp(-4.8 * safeDt));
    const bankTurnRatio = Math.sin(roll) / Math.max(0.35, Math.sin(spec.maxBankRad));
    yaw += (-inputs.steer * 0.35 + bankTurnRatio * 0.85) * spec.turnRate * safeDt;
  } else {
    roll *= Math.exp(-8 * safeDt);
    if (speedMs > 1.2) {
      const groundSteer = Math.min(1, speedMs / 18);
      yaw += -inputs.steer * 0.62 * groundSteer * safeDt;
    }
  }

  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  const x = prev.x + sinY * cosP * speedMs * safeDt;
  const z = prev.z + cosY * cosP * speedMs * safeDt;

  // Wing lift vs gravity vertical displacement
  let vyAir = sinP * speedMs;
  if (isAirborne) {
    const bankPenalty = Math.max(0.5, Math.cos(roll));
    const liftRatio = Math.pow(speedMs / spec.liftSpeedMs, 1.35) * spec.wingLiftFactor * bankPenalty;
    if (speedMs < spec.stallSpeedMs) {
      // Stall sink when speed drops below stall threshold
      const deficit = (spec.stallSpeedMs - speedMs) / spec.stallSpeedMs;
      vyAir -= (4.5 + deficit * 11.0);
    } else if (liftRatio < 0.85) {
      vyAir -= (0.85 - liftRatio) * 5.0;
    }
  }
  let y = prev.y + vyAir * safeDt;

  // Natural takeoff liftoff once past liftSpeedMs (rotated nose up OR wing speed lift)
  if (!isAirborne && speedMs >= spec.liftSpeedMs && (pitch > 0.04 || speedMs >= spec.liftSpeedMs * 1.18)) {
    isAirborne = true;
    y += 0.55;
  }

  const nextGroundY = Math.max(SEA_LEVEL, groundHeightAt(x, z)) + spec.groundOffset;

  // Check crash vs smooth touchdown on Wide Airport Runway or Apron
  let crashedJustNow = false;
  let isCrashing = false;
  if (y <= nextGroundY) {
    const onWideRunway =
      Math.abs(x - AIRPORT_RUNWAY.centerX) <= AIRPORT_RUNWAY.halfWidth + 4 &&
      Math.abs(z) <= AIRPORT_RUNWAY.halfLength + 6;
    const onApron =
      x >= AIRPORT_RUNWAY.apronMinX &&
      x <= AIRPORT_RUNWAY.apronMaxX &&
      Math.abs(z) <= AIRPORT_RUNWAY.apronHalfZ;

    if (
      isAirborne &&
      ((!onWideRunway && !onApron) ||
        pitch < -0.26 ||
        Math.abs(roll) > 0.38 ||
        speedMs > spec.liftSpeedMs * 1.6)
    ) {
      isCrashing = true;
      crashedJustNow = true;
    } else {
      y = nextGroundY;
      isAirborne = false;
      if (pitch < 0) pitch = 0;
    }
  }

  // Hitting any building or FTH bridge tower while flying or fast taxiing
  if (!isCrashing && speedMs > 8) {
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      const baseH = groundHeightAt(b.x, b.z);
      if (
        Math.abs(x - b.x) < b.width * 0.5 + 2.2 &&
        Math.abs(z - b.z) < b.depth * 0.5 + 2.2 &&
        y < baseH + b.height + 1.5
      ) {
        isCrashing = true;
        crashedJustNow = true;
        break;
      }
    }
    if (
      !isCrashing &&
      Math.abs(x - FTH_BRIDGE_TOWER_X) < 5 &&
      Math.abs(z) < 10 &&
      y < 49
    ) {
      isCrashing = true;
      crashedJustNow = true;
    }
  }

  // World bounds clamp
  const bound = WORLD_BOUND + 120;
  const clampedX = Math.max(-bound, Math.min(bound, x));
  const clampedZ = Math.max(-bound, Math.min(bound, z));

  return {
    state: {
      ...prev,
      x: clampedX,
      y: Math.min(180, y),
      z: clampedZ,
      yaw,
      pitch,
      roll,
      speedMs,
      throttle,
      isAirborne,
      isCrashing,
      crashTimer: isCrashing ? 2.2 : 0,
      propSpin: prev.propSpin + (4 + throttle * 46) * safeDt,
    },
    crashedJustNow,
  };
}
