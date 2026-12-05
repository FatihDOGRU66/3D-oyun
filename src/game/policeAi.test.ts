import assert from 'node:assert/strict';
import test from 'node:test';
import { VEHICLE_CONFIG } from './physics';
import {
  CAPTURE_DIST_M,
  CAPTURE_HOLD_S,
  CITY_SPEED_LIMIT_KMH,
  createInitialPoliceManagerState,
  evaluatePoliceTrigger,
  FATAL_PED_SPEED_KMH,
  HIT_DEBOUNCE_S,
  pickNextPatrolWaypoint,
  POLICE_CHASE_MAX_SPEED_MS,
  POLICE_CONTACT_DIST_M,
  POLICE_CONTACT_STOP_S,
  POLICE_DEADLY_CHASE_MAX_SPEED_MS,
  POLICE_PARDON_MESSAGE,
  POLICE_TOUCH_CAR_DIST_M,
  POLICE_TOUCH_FOOT_DIST_M,
  PURSUIT_COOLDOWN_S,
  PURSUIT_ESCAPE_DIST_M,
  RECKLESS_HIT_THRESHOLD,
  SEVAP_PER_PRAYER,
  SEVAP_PARDON_MIN,
  shouldPolicePardon,
  SPEEDING_HOLD_THRESHOLD_S,
  stepPoliceCarAI,
} from './policeAi';
import {
  CITY_BUILDINGS,
  ENTERABLE_PLACES,
  groundHeightAt,
  INITIAL_POLICE_CARS,
  ROAD_XS,
  ROAD_ZS,
  SEA_LEVEL,
} from './worldData';

test('pickNextPatrolWaypoint selects connected dry road intersection', () => {
  const start = INITIAL_POLICE_CARS[0];
  let seed = start.seed;
  let curX = start.targetX;
  let curZ = start.targetZ;
  let axis = start.patrolAxis;
  let dir = start.patrolDir;

  for (let i = 0; i < 12; i++) {
    const next = pickNextPatrolWaypoint(curX, curZ, axis, dir, seed);
    assert.ok(ROAD_XS.includes(next.targetX as (typeof ROAD_XS)[number]));
    assert.ok(ROAD_ZS.includes(next.targetZ as (typeof ROAD_ZS)[number]));
    assert.ok(groundHeightAt(next.targetX, next.targetZ) >= SEA_LEVEL + 0.5);
    curX = next.targetX;
    curZ = next.targetZ;
    axis = next.patrolAxis;
    dir = next.patrolDir;
    seed = next.nextSeedVal;
  }
});

test('city speed limit is 180 km/h and triggers pursuit only above 180 km/h', () => {
  assert.equal(CITY_SPEED_LIMIT_KMH, 180);
  let mgr = createInitialPoliceManagerState();

  // Driving at 175 km/h stays under the 180 km/h limit
  for (let i = 0; i < 40; i++) {
    const res = evaluatePoliceTrigger(mgr, {
      controlMode: 'car',
      speedKmh: 175,
      hitTrafficCount: 0,
      hitCarCount: 0,
      hitPoliceCount: 0,
      nearestPoliceDistM: 60,
      dt: 0.05,
    });
    mgr = res.state;
  }
  assert.equal(mgr.wantedLevel, 0);
  assert.equal(mgr.reason, 'none');

  // Exceeding 180 km/h for >= 0.75s triggers wantedLevel 1 (speeding)
  let triggered = false;
  const steps = Math.ceil((SPEEDING_HOLD_THRESHOLD_S + 0.1) / 0.05);
  for (let i = 0; i < steps; i++) {
    const res = evaluatePoliceTrigger(mgr, {
      controlMode: 'car',
      speedKmh: CITY_SPEED_LIMIT_KMH + 15,
      hitTrafficCount: 0,
      hitCarCount: 0,
      hitPoliceCount: 0,
      nearestPoliceDistM: 50,
      dt: 0.05,
    });
    mgr = res.state;
    if (res.triggeredNow) triggered = true;
  }
  assert.equal(triggered, true);
  assert.equal(mgr.wantedLevel, 1);
  assert.equal(mgr.reason, 'speeding');
});

test('evaluatePoliceTrigger requires 3 car collisions, cools down on escape, immobilizes after 12s contact, and triggers WASTED on police touch', () => {
  assert.equal(RECKLESS_HIT_THRESHOLD, 3);
  assert.equal(POLICE_CONTACT_STOP_S, 12.0);
  let mgr = createInitialPoliceManagerState();

  // Hit 1 -> no chase yet
  mgr = evaluatePoliceTrigger(mgr, {
    controlMode: 'car',
    speedKmh: 45,
    hitTrafficCount: 1,
    hitCarCount: 0,
    hitPoliceCount: 0,
    nearestPoliceDistM: 40,
    dt: 0.05,
  }).state;
  assert.equal(mgr.collisionCount, 1);
  assert.equal(mgr.wantedLevel, 0);

  // Wait past debounce, then Hit 2 -> still no chase
  const waitSteps = Math.ceil((HIT_DEBOUNCE_S + 0.05) / 0.05);
  for (let i = 0; i < waitSteps; i++) {
    mgr = evaluatePoliceTrigger(mgr, {
      controlMode: 'car',
      speedKmh: 45,
      hitTrafficCount: 0,
      hitCarCount: 0,
      hitPoliceCount: 0,
      nearestPoliceDistM: 40,
      dt: 0.05,
    }).state;
  }
  mgr = evaluatePoliceTrigger(mgr, {
    controlMode: 'car',
    speedKmh: 45,
    hitTrafficCount: 0,
    hitCarCount: 1,
    hitPoliceCount: 0,
    nearestPoliceDistM: 40,
    dt: 0.05,
  }).state;
  assert.equal(mgr.collisionCount, 2);
  assert.equal(mgr.wantedLevel, 0);

  // Wait past debounce, then Hit 3 -> pursuit starts!
  for (let i = 0; i < waitSteps; i++) {
    mgr = evaluatePoliceTrigger(mgr, {
      controlMode: 'car',
      speedKmh: 45,
      hitTrafficCount: 0,
      hitCarCount: 0,
      hitPoliceCount: 0,
      nearestPoliceDistM: 40,
      dt: 0.05,
    }).state;
  }
  const hit3Res = evaluatePoliceTrigger(mgr, {
    controlMode: 'car',
    speedKmh: 45,
    hitTrafficCount: 1,
    hitCarCount: 0,
    hitPoliceCount: 0,
    nearestPoliceDistM: 40,
    dt: 0.05,
  });
  assert.equal(hit3Res.triggeredNow, true);
  assert.equal(hit3Res.state.wantedLevel, 2);
  assert.equal(hit3Res.state.reason, 'reckless');

  // Evading far away (> PURSUIT_ESCAPE_DIST_M) below speed limit cools down chase
  let evading = hit3Res.state;
  const coolSteps = Math.ceil((PURSUIT_COOLDOWN_S + 0.5) / 0.05);
  for (let i = 0; i < coolSteps; i++) {
    evading = evaluatePoliceTrigger(evading, {
      controlMode: 'car',
      speedKmh: 85,
      hitTrafficCount: 0,
      hitCarCount: 0,
      hitPoliceCount: 0,
      nearestPoliceDistM: PURSUIT_ESCAPE_DIST_M + 20,
      dt: 0.05,
    }).state;
  }
  assert.equal(evading.wantedLevel, 0);

  // Police touching a slow/stopped player car during chase triggers WASTED immediately
  const slowTouchRes = evaluatePoliceTrigger(hit3Res.state, {
    controlMode: 'car',
    speedKmh: 10,
    hitTrafficCount: 0,
    hitCarCount: 0,
    hitPoliceCount: 1,
    nearestPoliceDistM: POLICE_TOUCH_CAR_DIST_M - 0.5,
    dt: 0.05,
  });
  assert.equal(slowTouchRes.caughtNow, true);
  assert.equal(slowTouchRes.state.wantedLevel, 0);

  // Police touching an on-foot player during chase triggers WASTED immediately
  const footTouchRes = evaluatePoliceTrigger(hit3Res.state, {
    controlMode: 'foot',
    speedKmh: 14,
    hitTrafficCount: 0,
    hitCarCount: 0,
    hitPoliceCount: 0,
    nearestPoliceDistM: POLICE_TOUCH_FOOT_DIST_M - 0.5,
    dt: 0.05,
  });
  assert.equal(footTouchRes.caughtNow, true);

  // Staying in contact with police while driving fast for 12.0s sets isImmobilized = true
  let rammed = hit3Res.state;
  const contactSteps = Math.ceil(POLICE_CONTACT_STOP_S / 0.05);
  for (let i = 0; i < contactSteps; i++) {
    rammed = evaluatePoliceTrigger(rammed, {
      controlMode: 'car',
      speedKmh: 60,
      hitTrafficCount: 0,
      hitCarCount: 0,
      hitPoliceCount: 1,
      nearestPoliceDistM: POLICE_CONTACT_DIST_M - 0.5,
      dt: 0.05,
    }).state;
  }
  assert.equal(rammed.isImmobilized, true);

  // Once immobilized and stopped, capture triggers caughtNow -> WASTED
  const stoppedRes = evaluatePoliceTrigger(rammed, {
    controlMode: 'car',
    speedKmh: 0,
    hitTrafficCount: 0,
    hitCarCount: 0,
    hitPoliceCount: 0,
    nearestPoliceDistM: CAPTURE_DIST_M - 2,
    dt: 0.05,
  });
  assert.equal(stoppedRes.caughtNow, true);
  assert.equal(stoppedRes.state.wantedLevel, 0);
});

test('police chase max speed is noticeably slower than player car so player can escape', () => {
  assert.ok(
    POLICE_CHASE_MAX_SPEED_MS < VEHICLE_CONFIG.maxForwardSpeedMs * 0.55,
    `Police max speed (${POLICE_CHASE_MAX_SPEED_MS} m/s) should be much slower than player (${VEHICLE_CONFIG.maxForwardSpeedMs} m/s)`,
  );

  let pc = { ...INITIAL_POLICE_CARS[0] };
  const startX = pc.x;
  const startZ = pc.z;

  // Patrol first
  for (let i = 0; i < 60; i++) {
    pc = stepPoliceCarAI(pc, {
      wantedLevel: 0,
      playerX: 0,
      playerZ: 0,
      playerVx: 0,
      playerVz: 0,
      dt: 0.05,
      buildings: CITY_BUILDINGS,
      enterables: ENTERABLE_PLACES,
    });
  }
  assert.equal(pc.mode, 'patrol');
  assert.equal(pc.sirenActive, false);
  assert.ok(Math.hypot(pc.x - startX, pc.z - startZ) > 10);

  // Chase player and verify speed stays capped at <= POLICE_CHASE_MAX_SPEED_MS
  for (let i = 0; i < 120; i++) {
    pc = stepPoliceCarAI(pc, {
      wantedLevel: 1,
      playerX: -300,
      playerZ: -300,
      playerVx: 0,
      playerVz: 0,
      dt: 0.05,
      buildings: CITY_BUILDINGS,
      enterables: ENTERABLE_PLACES,
    });
    assert.ok(pc.speed <= POLICE_CHASE_MAX_SPEED_MS + 0.1);
  }
  assert.equal(pc.mode, 'chase');
  assert.equal(pc.sirenActive, true);
});

test('praying adds 100 Sevap points each time and police pardon triggers once Sevap > 200', () => {
  assert.equal(SEVAP_PER_PRAYER, 100);
  assert.equal(SEVAP_PARDON_MIN, 200);
  assert.ok(POLICE_PARDON_MESSAGE.includes('affettim'));

  assert.equal(shouldPolicePardon(0, false), false);
  assert.equal(shouldPolicePardon(100, false), false);
  assert.equal(shouldPolicePardon(200, false), false);
  assert.equal(shouldPolicePardon(300, false), true);
  assert.equal(shouldPolicePardon(300, true), false);
});

test('stepPoliceCarAI patrols customWaypoints and pursues player beyond default city bounds on custom maps', () => {
  const waypoints = [
    { x: 250, z: 0 },
    { x: 250, z: 120 },
    { x: 380, z: 120 },
  ];
  let pc = {
    ...INITIAL_POLICE_CARS[0],
    x: 250,
    y: 4,
    z: 0,
    targetX: 250,
    targetZ: 120,
  };

  for (let i = 0; i < 40; i++) {
    pc = stepPoliceCarAI(pc, {
      wantedLevel: 0,
      playerX: 300,
      playerZ: 0,
      playerVx: 0,
      playerVz: 0,
      dt: 0.05,
      buildings: [],
      enterables: [],
      customWaypoints: waypoints,
      groundFn: () => 4.2,
      worldBound: 800,
    });
  }
  assert.equal(pc.mode, 'patrol');
  assert.equal(pc.y, 4.2);
  assert.ok(pc.z > 5, 'Police should drive toward custom waypoint z=120');

  // Chasing player at x=350 (well past default Istanbul x=145 bridge cap) works on custom maps
  pc = stepPoliceCarAI(pc, {
    wantedLevel: 1,
    playerX: 350,
    playerZ: 100,
    playerVx: 0,
    playerVz: 0,
    dt: 0.05,
    buildings: [],
    enterables: [],
    customWaypoints: waypoints,
    groundFn: () => 4.2,
    worldBound: 800,
  });
  assert.equal(pc.mode, 'chase');
  assert.equal(pc.sirenActive, true);
});

test('fatal pedestrian hit (>50 km/h) launches level-3 manslaughter pursuit with no pardon or auto-cooldown and deadly speed', () => {
  assert.equal(FATAL_PED_SPEED_KMH, 50);
  assert.ok(POLICE_DEADLY_CHASE_MAX_SPEED_MS > POLICE_CHASE_MAX_SPEED_MS);

  const mgr = createInitialPoliceManagerState();
  const triggerRes = evaluatePoliceTrigger(mgr, {
    controlMode: 'car',
    speedKmh: 62,
    hitTrafficCount: 0,
    hitCarCount: 0,
    hitPoliceCount: 0,
    nearestPoliceDistM: 120,
    dt: 0.05,
    hitFatalPedestrian: true,
  });

  assert.equal(triggerRes.triggeredNow, true);
  assert.equal(triggerRes.state.wantedLevel, 3);
  assert.equal(triggerRes.state.reason, 'manslaughter');
  assert.equal(shouldPolicePardon(500, false, 'manslaughter'), false);

  // Even far away and slow, manslaughter pursuit must NOT auto-cooldown
  let deadlyMgr = triggerRes.state;
  const coolSteps = Math.ceil((PURSUIT_COOLDOWN_S + 2) / 0.05);
  for (let i = 0; i < coolSteps; i++) {
    deadlyMgr = evaluatePoliceTrigger(deadlyMgr, {
      controlMode: 'car',
      speedKmh: 40,
      hitTrafficCount: 0,
      hitCarCount: 0,
      hitPoliceCount: 0,
      nearestPoliceDistM: PURSUIT_ESCAPE_DIST_M + 100,
      dt: 0.05,
    }).state;
  }
  assert.equal(deadlyMgr.wantedLevel, 3);
  assert.equal(deadlyMgr.reason, 'manslaughter');

  // Level-3 chase accelerates police cars beyond normal pursuit speed limit
  let pc = {
    ...INITIAL_POLICE_CARS[0],
    x: 0,
    z: 0,
    rotation: 0,
    speed: 0,
  };
  for (let i = 0; i < 160; i++) {
    pc = stepPoliceCarAI(pc, {
      wantedLevel: 3,
      playerX: 0,
      playerZ: 320,
      playerVx: 0,
      playerVz: 0,
      dt: 0.05,
      buildings: [],
      enterables: [],
    });
  }
  assert.ok(
    pc.speed > POLICE_CHASE_MAX_SPEED_MS + 2 && pc.speed <= POLICE_DEADLY_CHASE_MAX_SPEED_MS + 0.1,
    `Expected deadly chase speed between ${POLICE_CHASE_MAX_SPEED_MS + 2} and ${POLICE_DEADLY_CHASE_MAX_SPEED_MS}, got ${pc.speed}`,
  );
});
