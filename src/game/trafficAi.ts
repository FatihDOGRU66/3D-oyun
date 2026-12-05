import { TrafficAgent, TrafficReactionState } from './types';

export interface TrafficObstacleBox {
  x: number;
  z: number;
  speed?: number;
}

export interface TrafficStepContext {
  playerX: number;
  playerZ: number;
  playerSpeedKmh: number;
  playerInVehicle: boolean;
  obstacles: readonly TrafficObstacleBox[];
  dt: number;
}

export interface TrafficStepResult {
  agent: TrafficAgent;
  honkedNow: boolean;
  hornPattern: 'short' | 'double' | 'angry';
  distanceToPlayer: number;
  noticeText: string | null;
}

export function triggerTrafficCollision(
  agent: TrafficAgent,
  impactSpeed: number,
): TrafficAgent {
  const baseSpeed = agent.baseSpeed ?? (agent.speed > 1 ? agent.speed : 13);
  const severity = Math.min(1, Math.max(0.25, impactSpeed / 18));
  return {
    ...agent,
    baseSpeed,
    speed: 0,
    reactionState: 'honk_stop',
    reactionTimer: 2.6 + severity * 2.0,
    hornTimer: 1.35,
    hornCooldown: 2.2,
    brakeLightsOn: true,
    hazardsOn: true,
    brakeDivePitch: -0.065,
  };
}

export function stepTrafficAgentAI(
  prev: TrafficAgent,
  ctx: TrafficStepContext,
): TrafficStepResult {
  const safeDt = Math.min(Math.max(ctx.dt, 0.0001), 0.05);
  const baseSpeed = prev.baseSpeed ?? (prev.speed > 1 ? prev.speed : 13);
  let speed = prev.speed;
  let x = prev.x;
  let z = prev.z;
  let dir = prev.dir;
  let rotation = prev.rotation;

  let reactionState: TrafficReactionState = prev.reactionState ?? 'cruise';
  let reactionTimer = Math.max(0, (prev.reactionTimer ?? 0) - safeDt);
  let hornTimer = Math.max(0, (prev.hornTimer ?? 0) - safeDt);
  let hornCooldown = Math.max(0, (prev.hornCooldown ?? 0) - safeDt);
  let swerveOffset = prev.swerveOffset ?? 0;
  let brakeDivePitch = prev.brakeDivePitch ?? 0;

  let honkedNow = false;
  let hornPattern: 'short' | 'double' | 'angry' = 'short';
  let noticeText: string | null = null;

  const distToPlayer = Math.hypot(ctx.playerX - x, ctx.playerZ - z);

  // Measure forward & lateral offset of any obstacle along this agent's travel axis
  const checkAhead = (ox: number, oz: number): { ahead: number; lat: number } => {
    if (prev.axis === 'z') {
      return {
        ahead: (oz - z) * dir,
        lat: ox - prev.lanePos,
      };
    }
    return {
      ahead: (ox - x) * dir,
      lat: oz - prev.lanePos,
    };
  };

  let minAheadDist = Infinity;
  let playerBlocking = false;
  let playerLat = 0;

  const playerRel = checkAhead(ctx.playerX, ctx.playerZ);
  if (playerRel.ahead > 1.2 && playerRel.ahead < 22 && Math.abs(playerRel.lat) < 3.1) {
    minAheadDist = playerRel.ahead;
    playerBlocking = true;
    playerLat = playerRel.lat;
  }

  for (let i = 0; i < ctx.obstacles.length; i++) {
    const ob = ctx.obstacles[i];
    if (Math.hypot(ob.x - x, ob.z - z) < 0.5) continue;
    const rel = checkAhead(ob.x, ob.z);
    if (rel.ahead > 1.8 && rel.ahead < 19 && Math.abs(rel.lat) < 2.6) {
      if (rel.ahead < minAheadDist) {
        minAheadDist = rel.ahead;
      }
    }
  }

  // Near-miss high-speed player flyby or close cut-in trigger
  const highSpeedNearMiss =
    ctx.playerInVehicle &&
    distToPlayer < 11.5 &&
    ctx.playerSpeedKmh > 105 &&
    reactionState === 'cruise';

  let brakeLightsOn = false;
  let hazardsOn = prev.hazardsOn ?? false;
  let targetSwerve = 0;

  if (reactionState === 'honk_stop' && reactionTimer > 0) {
    // Post-crash full stop with hazard lights on
    speed = Math.max(0, speed - 30 * safeDt);
    brakeLightsOn = true;
    hazardsOn = true;
    if (hornCooldown <= 0 && distToPlayer < 45) {
      hornTimer = 0.85;
      hornCooldown = 2.8;
      honkedNow = true;
      hornPattern = 'angry';
    }
  } else if (minAheadDist < 20) {
    // Reactive emergency braking for obstacle/player ahead
    const targetSpeed = minAheadDist < 9.5 ? 0 : Math.min(baseSpeed * 0.45, (minAheadDist - 8) * 1.1);
    if (speed > targetSpeed) {
      speed = Math.max(targetSpeed, speed - 29 * safeDt);
      brakeLightsOn = true;
    } else {
      speed = targetSpeed;
      brakeLightsOn = targetSpeed < 2.5;
    }
    reactionState = 'emergency_brake';
    reactionTimer = Math.max(reactionTimer, 0.45);
    hazardsOn = minAheadDist < 7.5;

    // Slight defensive swerve away from player if blocking close
    if (playerBlocking && minAheadDist < 14) {
      targetSwerve = playerLat >= 0 ? -0.95 : 0.95;
      if (hornCooldown <= 0) {
        hornTimer = 0.6;
        hornCooldown = 2.4;
        honkedNow = true;
        hornPattern = minAheadDist < 8.5 ? 'double' : 'short';
        if (distToPlayer < 28) {
          noticeText = 'Trafik Tepkisi: Sürücü ani fren yaptı ve korna çaldı!';
        }
      }
    }
  } else if (highSpeedNearMiss) {
    reactionState = 'swerve_avoid';
    reactionTimer = 1.1;
    speed = Math.max(4, speed - 18 * safeDt);
    brakeLightsOn = true;
    targetSwerve = playerRel.lat >= 0 ? -1.1 : 1.1;
    if (hornCooldown <= 0) {
      hornTimer = 0.5;
      hornCooldown = 2.5;
      honkedNow = true;
      hornPattern = 'double';
      noticeText = 'Tehlikeli Sürüş! Yakındaki sürücü korna çaldı!';
    }
  } else if (reactionState === 'swerve_avoid' && reactionTimer > 0) {
    speed = Math.min(baseSpeed * 0.75, speed + 5 * safeDt);
    brakeLightsOn = speed < baseSpeed * 0.55;
    targetSwerve = prev.swerveOffset ?? 0;
  } else {
    // Path clear -> smoothly recover back to cruising speed & center of lane
    hazardsOn = false;
    brakeLightsOn = false;
    if (speed < baseSpeed - 0.2) {
      reactionState = 'recovering';
      speed = Math.min(baseSpeed, speed + 8.5 * safeDt);
    } else {
      reactionState = 'cruise';
      speed = baseSpeed;
    }
  }

  // Smooth lateral swerve & suspension nose-dive under hard braking
  const swerveLerp = 1 - Math.exp(-7 * safeDt);
  swerveOffset += (targetSwerve - swerveOffset) * swerveLerp;
  if (Math.abs(swerveOffset) < 0.01 && targetSwerve === 0) swerveOffset = 0;

  const targetPitch = brakeLightsOn && speed > 1.5 ? -0.055 : 0;
  brakeDivePitch += (targetPitch - brakeDivePitch) * (1 - Math.exp(-10 * safeDt));

  // Advance position along lane axis + swerve offset
  if (prev.axis === 'z') {
    z += dir * speed * safeDt;
    x = prev.lanePos + swerveOffset;
    if (z > prev.maxLimit) {
      z = prev.maxLimit;
      dir = -1;
      rotation = Math.PI;
    } else if (z < prev.minLimit) {
      z = prev.minLimit;
      dir = 1;
      rotation = 0;
    }
  } else {
    x += dir * speed * safeDt;
    z = prev.lanePos + swerveOffset;
    if (x > prev.maxLimit) {
      x = prev.maxLimit;
      dir = -1;
      rotation = -Math.PI / 2;
    } else if (x < prev.minLimit) {
      x = prev.minLimit;
      dir = 1;
      rotation = Math.PI / 2;
    }
  }

  return {
    agent: {
      ...prev,
      x,
      z,
      dir,
      rotation,
      speed,
      baseSpeed,
      reactionState,
      reactionTimer,
      hornTimer,
      hornCooldown,
      brakeLightsOn,
      hazardsOn,
      swerveOffset,
      brakeDivePitch,
    },
    honkedNow,
    hornPattern,
    distanceToPlayer: distToPlayer,
    noticeText,
  };
}
