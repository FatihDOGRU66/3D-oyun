import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHARACTER_TURN_SPEED_RAD_S,
  computeLandingShakeTrauma,
  createInitialVehicleState,
  PLANE_SPECS,
  resolveDayNightState,
  resolvePrisonCompoundCollision,
  stepBoatPhysics,
  stepCharacterPhysics,
  stepParkedCarCoast,
  stepPlanePhysics,
  stepVehiclePhysics,
} from './physics';
import {
  AIRPORT_RUNWAY,
  CITY_BUILDINGS,
  ENTERABLE_PLACES,
  groundHeightAt,
  INITIAL_BOAT,
  INITIAL_PLANES,
  INITIAL_TRAFFIC,
  PARKED_CARS_INIT,
  PRISON_COMPOUND,
  projectOntoBridge,
  WORLD_BOUND,
} from './worldData';
import type { CharacterState, VehicleState } from './types';

const EMPTY_INPUT = {
  throttle: 0,
  brake: 0,
  steer: 0,
  handbrake: 0,
  pitchUp: 0,
  pitchDown: 0,
  sprint: 0,
};

test('reworked vehicle steering is smooth and controlled rather than twitchy', () => {
  let state = createInitialVehicleState();
  for (let i = 0; i < 90; i++) {
    state = stepVehiclePhysics(
      state,
      { ...EMPTY_INPUT, throttle: 1 },
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
    ).state;
  }
  const initialRot = state.rotation;
  for (let i = 0; i < 30; i++) {
    state = stepVehiclePhysics(
      state,
      { ...EMPTY_INPUT, throttle: 0.8, steer: 1 },
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
    ).state;
  }
  const deltaRot = Math.abs(state.rotation - initialRot);
  // 0.5s of full steering at speed should produce controlled turn (< 1.1 rad), not spin wildly
  assert.ok(deltaRot > 0.08 && deltaRot < 1.1, `Expected controlled turn, got ${deltaRot}`);
});

test('terrain heightmap creates hills, low valleys, FTH bridge arch, and sea channel', () => {
  const centerH = groundHeightAt(0, 0);
  const hillH = groundHeightAt(-175, 165);
  const valleyH = groundHeightAt(75, -160);
  const seaH = groundHeightAt(210, 60);
  const bridgePeakH = groundHeightAt(210, 0);
  const islandH = groundHeightAt(380, 0);

  assert.ok(hillH > centerH + 5, `Expected hill higher than center: ${hillH} vs ${centerH}`);
  assert.ok(valleyH < centerH - 0.5, `Expected valley lower than center: ${valleyH} vs ${centerH}`);
  assert.ok(seaH < 0, `Expected sea channel below 0, got ${seaH}`);
  assert.ok(bridgePeakH > 10, `Expected FTH bridge arch > 10m, got ${bridgePeakH}`);
  assert.ok(islandH > 2.5, `Expected airport island above water, got ${islandH}`);
});

test('character can walk through open shop/mosque doorway without getting blocked', () => {
  const mosque = ENTERABLE_PLACES.find((p) => p.id === 'mosque')!;
  // Spawn just outside West doorway (x = 28 - 11 - 1.5 = 15.5, z = 24) and walk East (+X) inside
  let char: CharacterState = {
    x: mosque.x - mosque.width * 0.5 - 1.2,
    y: groundHeightAt(15, 24),
    z: mosque.z,
    vy: 0,
    rotation: Math.PI / 2,
    walkCycle: 0,
    isMoving: false,
    isGrounded: true,
    isPraying: false,
    prayerTimer: 0,
    transitioning: 'none',
    transitionTimer: 0,
  };
  for (let i = 0; i < 90; i++) {
    char = stepCharacterPhysics(
      char,
      { ...EMPTY_INPUT, throttle: 1 },
      Math.PI / 2, // camera facing +X into the mosque West door
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
    );
  }
  assert.ok(char.x > mosque.x - 4, `Expected character inside mosque past doorway, got x=${char.x}`);
});

test('speedboat sails smoothly on sea water and under FTH bridge', () => {
  let boat = { ...INITIAL_BOAT, x: 210, z: -20, rotation: 0 };
  for (let i = 0; i < 120; i++) {
    boat = stepBoatPhysics(boat, { ...EMPTY_INPUT, throttle: 1 }, 1 / 60, i * 0.016);
  }
  assert.ok(boat.z > 0, `Expected boat to sail under FTH bridge past z=0, got z=${boat.z}`);
  assert.ok(boat.speedKmh > 25, `Expected boat speed > 25 km/h, got ${boat.speedKmh}`);
});

test('plane takes off from runway and triggers fire crash on building collision', () => {
  let plane = { ...INITIAL_PLANES[0] }; // F-16 on runway
  for (let i = 0; i < 180; i++) {
    plane = stepPlanePhysics(
      plane,
      { ...EMPTY_INPUT, throttle: 1, pitchUp: i > 80 ? 1 : 0 },
      1 / 60,
      CITY_BUILDINGS,
    ).state;
  }
  assert.equal(plane.isAirborne, true);
  assert.ok(plane.y > 10, `Expected plane airborne > 10m, got ${plane.y}`);

  // Place plane flying directly into a skyscraper
  const b = CITY_BUILDINGS[0];
  plane.x = b.x;
  plane.z = b.z;
  plane.y = 12;
  plane.speedMs = 60;
  const crashRes = stepPlanePhysics(plane, EMPTY_INPUT, 1 / 60, CITY_BUILDINGS);
  assert.equal(crashRes.crashedJustNow, true);
  assert.equal(crashRes.state.isCrashing, true);
});

test('day-night cycle keeps days long (75%) and triggers 5 daily prayer windows', () => {
  const morning = resolveDayNightState(0.2);
  const afternoon = resolveDayNightState(0.6);
  const midnight = resolveDayNightState(0.88);
  const dhuhr = resolveDayNightState(0.365); // ~12:48

  assert.equal(morning.isDaytime, true);
  assert.equal(afternoon.isDaytime, true);
  assert.equal(midnight.isDaytime, false);
  assert.equal(dhuhr.activePrayer, 'Öğle');
});

test('wide airport runway stages all 4 flight-ready aircraft with distinct flight physics', () => {
  assert.ok(AIRPORT_RUNWAY.width >= 54 && AIRPORT_RUNWAY.length >= 460);
  assert.equal(INITIAL_PLANES.length, 4);

  // All 4 planes sit inside wide runway width and face +Z (yaw = 0)
  for (const p of INITIAL_PLANES) {
    assert.ok(
      Math.abs(p.x - AIRPORT_RUNWAY.centerX) < AIRPORT_RUNWAY.halfWidth,
      `${p.name} should be inside wide runway`,
    );
    assert.equal(p.yaw, 0);
  }

  // Distinct flight characteristics across the 4 models
  assert.ok(PLANE_SPECS.fighter.maxSpeedMs > PLANE_SPECS.bizjet.maxSpeedMs);
  assert.ok(PLANE_SPECS.bizjet.maxSpeedMs > PLANE_SPECS.airliner.maxSpeedMs);
  assert.ok(PLANE_SPECS.airliner.maxSpeedMs > PLANE_SPECS.prop.maxSpeedMs);
  assert.ok(PLANE_SPECS.prop.liftSpeedMs < PLANE_SPECS.airliner.liftSpeedMs);
  assert.ok(PLANE_SPECS.fighter.turnRate > PLANE_SPECS.airliner.turnRate * 2);

  // All 4 planes take off cleanly along the wide runway and bank smoothly
  for (const initPlane of INITIAL_PLANES) {
    let p = { ...initPlane };
    for (let i = 0; i < 240; i++) {
      p = stepPlanePhysics(
        p,
        { ...EMPTY_INPUT, throttle: 1, pitchUp: i > 70 ? 1 : 0 },
        1 / 60,
        CITY_BUILDINGS,
      ).state;
    }
    assert.equal(p.isAirborne, true, `${p.name} should become airborne`);
    assert.ok(p.y > 10, `${p.name} should climb > 10m, got ${p.y}`);

    // Banked turn changes roll and yaw
    const prevYaw = p.yaw;
    for (let i = 0; i < 40; i++) {
      p = stepPlanePhysics(p, { ...EMPTY_INPUT, throttle: 1, steer: 1 }, 1 / 60, CITY_BUILDINGS).state;
    }
    assert.ok(p.roll < -0.15, `${p.name} should bank into right turn`);
    assert.notEqual(p.yaw, prevYaw, `${p.name} yaw should turn with bank`);
  }

  // Stall sink below stallSpeedMs & safe touchdown on wide runway
  let cessna = { ...INITIAL_PLANES[2], x: 430, z: -40, y: 30, speedMs: 8, isAirborne: true, pitch: 0 };
  for (let i = 0; i < 60; i++) {
    cessna = stepPlanePhysics(cessna, EMPTY_INPUT, 1 / 60, CITY_BUILDINGS).state;
  }
  assert.ok(cessna.y < 28, `Stalled aircraft should lose altitude, got y=${cessna.y}`);

  let landing = { ...INITIAL_PLANES[3], x: 430, z: 0, y: 4.55, speedMs: 24, pitch: -0.05, roll: 0, isAirborne: true };
  let crashed = false;
  for (let i = 0; i < 15; i++) {
    const landRes = stepPlanePhysics(landing, EMPTY_INPUT, 1 / 60, CITY_BUILDINGS);
    if (landRes.crashedJustNow) crashed = true;
    landing = landRes.state;
  }
  assert.equal(crashed, false, 'Touchdown on wide runway should succeed');
  assert.equal(landing.isAirborne, false);
});

test('car and character cross FTH Bridge seamlessly from mainland to Airport Island', () => {
  // Car starts on mainland approach (x=108, z=0) heading East (+X, rotation=PI/2)
  let car = {
    ...createInitialVehicleState(),
    x: 108,
    y: groundHeightAt(108, 0),
    z: 0,
    rotation: Math.PI / 2,
    vx: 22,
    vz: 0,
  };
  let anyCollision = false;
  let maxDeckY = 0;
  for (let i = 0; i < 480; i++) {
    const proj = projectOntoBridge(car.x, car.z);
    let steer = 0;
    let throttle = 0.62;
    let brake = 0;
    if (proj.onDeck) {
      // Follow curved bridge tangent toward the 90-degree right (+Z) exit
      const lookAhead = projectOntoBridge(
        car.x + Math.sin(car.rotation) * 8,
        car.z + Math.cos(car.rotation) * 8,
      );
      const ref = lookAhead.onDeck ? lookAhead : proj;
      const targetRot = Math.atan2(ref.tangentX, ref.tangentZ);
      let err = targetRot - car.rotation;
      while (err > Math.PI) err -= Math.PI * 2;
      while (err < -Math.PI) err += Math.PI * 2;
      // Right turn decreases rotation (steer > 0); negative lateral offset (left) also needs steer > 0
      steer = Math.max(-1, Math.min(1, (-err - proj.lateral * 0.18) * 2.8));
      if (proj.s > 0.5 && car.speedKmh > 68) {
        throttle = 0;
        brake = 0.35;
      }
    } else if (car.x > 300 && car.z > 40) {
      // Already exited bridge onto Airport Island road heading +Z
      break;
    }
    const res = stepVehiclePhysics(
      car,
      { ...EMPTY_INPUT, throttle, brake, steer },
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
    );
    if (res.collided) anyCollision = true;
    car = res.state;
    maxDeckY = Math.max(maxDeckY, car.y);
  }
  assert.equal(anyCollision, false, 'Car crossing FTH Bridge should encounter zero invisible walls');
  assert.ok(maxDeckY > 11, `Car should climb bridge arch > 11m, got maxDeckY=${maxDeckY}`);
  assert.ok(
    car.x > 310 && car.z > 35,
    `Car should exit right-curving FTH Bridge onto Airport Island road (>310, z>35), got (${car.x.toFixed(1)}, ${car.z.toFixed(1)})`,
  );

  // Character walks across bridge deck entrance without falling to pier or hitting sea wall
  let char: CharacterState = {
    x: 132,
    y: groundHeightAt(132, 0),
    z: 0,
    vy: 0,
    rotation: Math.PI / 2,
    walkCycle: 0,
    isMoving: false,
    isGrounded: true,
    isPraying: false,
    prayerTimer: 0,
    transitioning: 'none',
    transitionTimer: 0,
  };
  for (let i = 0; i < 120; i++) {
    char = stepCharacterPhysics(
      char,
      { ...EMPTY_INPUT, throttle: 1, sprint: 1 },
      Math.PI / 2,
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
    );
  }
  assert.ok(char.x > 148, `Character should walk onto FTH Bridge past x=148, got x=${char.x}`);
  assert.ok(char.y >= 3.2, `Character should stay on elevated bridge deck >= 3.2m, got y=${char.y}`);
});

test('city has dense skyscrapers and houses plus dramatic mountain and lake geography', () => {
  const skyscrapers = CITY_BUILDINGS.filter((b) => b.kind === 'skyscraper');
  const houses = CITY_BUILDINGS.filter((b) => b.kind === 'house');
  const downtownBuildings = CITY_BUILDINGS.filter(
    (b) => Math.abs(b.x) <= 160 && Math.abs(b.z) <= 160,
  );
  assert.ok(WORLD_BOUND >= 800, `Expected expanded WORLD_BOUND >= 800, got ${WORLD_BOUND}`);
  assert.ok(CITY_BUILDINGS.length >= 260, `Expected ultra-dense city >= 260 buildings, got ${CITY_BUILDINGS.length}`);
  assert.ok(downtownBuildings.length >= 85, `Expected densely packed downtown >= 85 buildings, got ${downtownBuildings.length}`);
  assert.ok(skyscrapers.length >= 100, `Expected >= 100 skyscrapers, got ${skyscrapers.length}`);
  assert.ok(houses.length >= 40, `Expected >= 40 houses, got ${houses.length}`);

  // No building blocks the central z=0 bridge approach corridor or overlaps enterable doors
  for (const b of CITY_BUILDINGS) {
    assert.ok(Math.abs(b.z) >= b.depth * 0.5 + 10, `Building ${b.id} overlaps z=0 main avenue!`);
    for (const ep of ENTERABLE_PLACES) {
      const overlapX = Math.abs(b.x - ep.x) < b.width * 0.5 + ep.width * 0.5 + 1.5;
      const overlapZ = Math.abs(b.z - ep.z) < b.depth * 0.5 + ep.depth * 0.5 + 1.5;
      assert.ok(!(overlapX && overlapZ), `Building ${b.id} overlaps enterable ${ep.id}!`);
    }
  }

  // Dramatic geographical landforms
  const peakH = groundHeightAt(-485, 465);
  const parkHillH = groundHeightAt(-175, 165);
  const lakeH = groundHeightAt(78, -178);
  assert.ok(peakH > 26, `Expected outer NW mountain peak > 26m, got ${peakH}`);
  assert.ok(parkHillH > 10, `Expected inner NW park hill > 10m, got ${parkHillH}`);
  assert.ok(lakeH < 0, `Expected valley lake basin < 0m, got ${lakeH}`);
});

test('on-foot turning is slow and controlled and character collides with parked cars', () => {
  let char: CharacterState = {
    x: 0,
    y: groundHeightAt(0, 0),
    z: 0,
    vy: 0,
    rotation: 0,
    walkCycle: 0,
    isMoving: false,
    isGrounded: true,
    isPraying: false,
    prayerTimer: 0,
    transitioning: 'none',
    transitionTimer: 0,
  };
  // Hold right turn (D) for 1 second (60 frames)
  for (let i = 0; i < 60; i++) {
    char = stepCharacterPhysics(
      char,
      { ...EMPTY_INPUT, steer: 1 },
      char.rotation,
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
      PARKED_CARS_INIT,
      INITIAL_TRAFFIC,
    );
  }
  const turned = Math.abs(char.rotation);
  assert.ok(
    Math.abs(turned - CHARACTER_TURN_SPEED_RAD_S) < 0.08 && turned < 2.2,
    `Expected slow controlled ~${CHARACTER_TURN_SPEED_RAD_S} rad/s turn, got ${turned}`,
  );
  assert.ok(char.rotation < 0, 'Steer +1 (D) should rotate right (decreasing yaw)');

  // Character walking straight into parked taxi cannot pass through it
  const taxi = PARKED_CARS_INIT.find((c) => c.id === 'car-taxi')!;
  let walker: CharacterState = {
    ...char,
    x: taxi.x,
    z: taxi.z - 4.0,
    rotation: 0,
  };
  for (let i = 0; i < 90; i++) {
    walker = stepCharacterPhysics(
      walker,
      { ...EMPTY_INPUT, throttle: 1 },
      0,
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
      PARKED_CARS_INIT,
      INITIAL_TRAFFIC,
    );
  }
  assert.ok(
    walker.z < taxi.z - 1.2,
    `Character should stop outside parked taxi (z=${taxi.z}), got walker.z=${walker.z}`,
  );
});

test('driving into parked cars and AI traffic triggers real collisions and physical knock', () => {
  const cars = PARKED_CARS_INIT.map((c) => ({ ...c }));
  const taxiIdx = cars.findIndex((c) => c.id === 'car-taxi');
  const taxi = cars[taxiIdx];

  let player = {
    ...cars[0],
    x: taxi.x,
    z: taxi.z - 10,
    y: groundHeightAt(taxi.x, taxi.z - 10),
    rotation: 0,
    vx: 0,
    vz: 18,
  };
  cars[0] = player;

  let hitParked = false;
  for (let i = 0; i < 60; i++) {
    const res = stepVehiclePhysics(
      player,
      { ...EMPTY_INPUT, throttle: 1 },
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
      cars,
      INITIAL_TRAFFIC,
    );
    player = res.state;
    cars[0] = player;
    if (res.carHits.length > 0) {
      hitParked = true;
      for (const h of res.carHits) {
        cars[h.index].x += h.pushX;
        cars[h.index].z += h.pushZ;
        cars[h.index].vx += h.dvx;
        cars[h.index].vz += h.dvz;
      }
      break;
    }
  }
  assert.equal(hitParked, true, 'Player car should collide with parked taxi');
  assert.ok(cars[taxiIdx].vz > 1.5, `Knocked parked car should gain forward velocity, got vz=${cars[taxiIdx].vz}`);

  const coasted = stepParkedCarCoast(cars[taxiIdx], 1 / 60, CITY_BUILDINGS, ENTERABLE_PLACES);
  assert.ok(coasted.z > taxi.z, 'Knocked parked car should roll forward when coasting');

  // Driving directly into an AI traffic car
  const tr = INITIAL_TRAFFIC[0];
  let rammer = {
    ...createInitialVehicleState(),
    x: tr.x,
    z: tr.z - 4.8,
    y: groundHeightAt(tr.x, tr.z - 4.8),
    rotation: 0,
    vz: 20,
  };
  let hitTraffic = false;
  for (let i = 0; i < 30; i++) {
    const res = stepVehiclePhysics(
      rammer,
      { ...EMPTY_INPUT, throttle: 1 },
      1 / 60,
      CITY_BUILDINGS,
      ENTERABLE_PLACES,
      [],
      INITIAL_TRAFFIC,
    );
    rammer = res.state;
    if (res.trafficHits.length > 0) {
      hitTraffic = true;
      assert.equal(res.collided, true);
      break;
    }
  }
  assert.equal(hitTraffic, true, 'Player car should collide with AI traffic cars');
});

test('driving off a high cliff or ledge enters airborne flight smoothly instead of snapping to ground', () => {
  // Plateau at y = 20 for z <= 10, dropping sharply to y = 0 for z > 10
  const cliffGround = (_x: number, z: number) => (z <= 10 ? 20 : 0);

  let car: VehicleState = {
    ...createInitialVehicleState(),
    x: 0,
    y: 20,
    z: 9.8,
    vx: 0,
    vz: 24, // ~86 km/h driving toward +Z edge
    rotation: 0,
    vy: 0,
    isAirborne: false,
  };

  // Step 1 frame past z = 10 cliff edge
  car = stepVehiclePhysics(
    car,
    { ...EMPTY_INPUT, throttle: 1 },
    1 / 60,
    [],
    [],
    [],
    [],
    cliffGround,
    true,
  ).state;

  assert.ok(car.z > 10, `Car should cross edge z=10, got z=${car.z}`);
  assert.equal(car.isAirborne, true, 'Car should enter airborne flight state off cliff edge');
  assert.ok(car.y > 19.8, `Car should stay high in flight instead of snapping to y=0, got y=${car.y}`);

  // Run 30 more frames (0.5s total) — falls crisply without floating like a glider
  for (let i = 0; i < 30; i++) {
    car = stepVehiclePhysics(
      car,
      EMPTY_INPUT,
      1 / 60,
      [],
      [],
      [],
      [],
      cliffGround,
      true,
    ).state;
  }
  assert.equal(car.isAirborne, true);
  assert.ok(car.y > 15 && car.y < 19, `Car should descend crisply without excessive floating, got y=${car.y}`);
  assert.ok((car.vy ?? 0) < -7, `Downward speed after 0.5s should feel weighty, got vy=${car.vy}`);

  // Continue until touchdown on y = 0 ground and check landingImpact + shakeTrauma
  let landed = false;
  let landingImpact = 0;
  for (let i = 0; i < 200; i++) {
    const res = stepVehiclePhysics(
      car,
      EMPTY_INPUT,
      1 / 60,
      [],
      [],
      [],
      [],
      cliffGround,
      true,
    );
    car = res.state;
    if (!car.isAirborne) {
      landed = true;
      landingImpact = res.landingImpact;
      assert.equal(res.collided, false, 'Terrain landing should not trigger false wall collision');
      break;
    }
  }
  assert.equal(landed, true, 'Car should touch down cleanly on lower terrain');
  assert.equal(car.y, 0);
  assert.equal(car.vy, 0);
  assert.ok(landingImpact > 15, `High drop should produce strong landingImpact, got ${landingImpact}`);
  assert.ok(
    computeLandingShakeTrauma(landingImpact) >= 0.5,
    `High landingImpact should produce short strong shakeTrauma`,
  );
  assert.equal(computeLandingShakeTrauma(3.0), 0, 'Small curb bumps should not shake camera');
});

test('driving fast up a ramp launches car upward into a realistic heavy ballistic arc', () => {
  // Upward 25% ramp from z=0..20 reaching y=5, then sharp drop to y=0 for z>20
  const rampGround = (_x: number, z: number) => {
    if (z <= 0) return 0;
    if (z <= 20) return z * 0.25;
    return 0;
  };

  let fastCar: VehicleState = {
    ...createInitialVehicleState(),
    x: 0,
    y: rampGround(0, 19.6),
    z: 19.6,
    vx: 0,
    vz: 36, // ~130 km/h
    rotation: 0,
    vy: 0,
    isAirborne: false,
  };

  let peakY = fastCar.y;
  for (let i = 0; i < 90; i++) {
    fastCar = stepVehiclePhysics(
      fastCar,
      EMPTY_INPUT,
      1 / 60,
      [],
      [],
      [],
      [],
      rampGround,
      true,
    ).state;
    peakY = Math.max(peakY, fastCar.y);
  }

  assert.ok(
    peakY > 5.4 && peakY < 9.0,
    `Ramp launch should arc cleanly above crest without moon-gravity float, reached peakY=${peakY}`,
  );
  assert.ok(fastCar.z > 55, `Fast car jump should carry realistic horizontal momentum, got z=${fastCar.z}`);
});

test('prison compound sits on flat ground without overlapping buildings and opens West breach only after digging', () => {
  assert.ok(
    Math.abs(groundHeightAt(PRISON_COMPOUND.centerX, PRISON_COMPOUND.centerZ) - PRISON_COMPOUND.groundY) < 0.05,
  );
  assert.ok(
    Math.abs(groundHeightAt(PRISON_COMPOUND.spawnX, PRISON_COMPOUND.spawnZ) - PRISON_COMPOUND.groundY) < 0.05,
  );

  for (const b of CITY_BUILDINGS) {
    const distPrison = Math.hypot(b.x - PRISON_COMPOUND.centerX, b.z - PRISON_COMPOUND.centerZ);
    assert.ok(distPrison > 28, `Building ${b.id} overlaps prison compound at (${b.x}, ${b.z})`);
  }

  // Intact West wall blocks walking out through breach corridor
  const blocked = resolvePrisonCompoundCollision(
    PRISON_COMPOUND.breachWallX + 0.3,
    PRISON_COMPOUND.digSpotZ,
    -4,
    0,
    0.42,
    false,
    0,
  );
  assert.equal(blocked.hit, true);
  assert.ok(blocked.x >= PRISON_COMPOUND.breachWallX + 0.8);

  // Breached West wall lets player walk freely out of the courtyard
  const opened = resolvePrisonCompoundCollision(
    PRISON_COMPOUND.breachWallX,
    PRISON_COMPOUND.digSpotZ,
    -4,
    0,
    0.42,
    true,
    0,
  );
  assert.equal(opened.hit, false);

  // Cellblock building remains solid even after West wall is breached
  const cellblockHit = resolvePrisonCompoundCollision(
    PRISON_COMPOUND.spawnX,
    PRISON_COMPOUND.yardMinZ - 0.1,
    0,
    -4,
    0.42,
    true,
    0,
  );
  assert.equal(cellblockHit.hit, true);
});
