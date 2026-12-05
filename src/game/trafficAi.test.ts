import assert from 'node:assert/strict';
import test from 'node:test';
import { stepTrafficAgentAI, triggerTrafficCollision } from './trafficAi';
import { TrafficAgent } from './types';

function makeAgent(overrides: Partial<TrafficAgent> = {}): TrafficAgent {
  return {
    id: 1,
    x: -4.2,
    z: 0,
    rotation: 0,
    speed: 13,
    baseSpeed: 13,
    axis: 'z',
    lanePos: -4.2,
    minLimit: -300,
    maxLimit: 300,
    dir: 1,
    color: 0x334155,
    ...overrides,
  };
}

test('traffic car triggers emergency braking, brake lights, and horn when player blocks lane ahead', () => {
  let agent = makeAgent({ x: -4.2, z: 0, speed: 13 });
  let honked = false;
  let sawBrakeNotice = false;

  for (let i = 0; i < 45; i++) {
    const res = stepTrafficAgentAI(agent, {
      playerX: -4.2,
      playerZ: 11.5, // directly ahead in lane within 12m
      playerSpeedKmh: 0,
      playerInVehicle: true,
      obstacles: [],
      dt: 1 / 60,
    });
    agent = res.agent;
    if (res.honkedNow) honked = true;
    if (res.noticeText) sawBrakeNotice = true;
  }

  assert.equal(honked, true, 'Traffic driver should honk when player blocks lane');
  assert.equal(sawBrakeNotice, true);
  assert.equal(agent.reactionState, 'emergency_brake');
  assert.equal(agent.brakeLightsOn, true);
  assert.ok(agent.speed < 2.0, `Expected emergency brake drop from 13 m/s, got ${agent.speed}`);
  assert.ok(agent.z < 10.5, `Traffic car should stop before hitting player at z=11.5, got z=${agent.z}`);
});

test('collision with traffic car stops car, activates hazard lights, and triggers angry horn', () => {
  const initial = makeAgent({ x: -4.2, z: 20, speed: 14 });
  const crashed = triggerTrafficCollision(initial, 16);

  assert.equal(crashed.speed, 0);
  assert.equal(crashed.reactionState, 'honk_stop');
  assert.equal(crashed.hazardsOn, true);
  assert.equal(crashed.brakeLightsOn, true);
  assert.ok((crashed.reactionTimer ?? 0) >= 3.0);

  // During reactionTimer, car stays stopped with hazards flashing even when road is clear
  const afterStep = stepTrafficAgentAI(crashed, {
    playerX: -4.2,
    playerZ: 5,
    playerSpeedKmh: 20,
    playerInVehicle: true,
    obstacles: [],
    dt: 0.05,
  });
  assert.equal(afterStep.agent.speed, 0);
  assert.equal(afterStep.agent.hazardsOn, true);
});

test('high-speed near-miss causes defensive swerve and double horn, then car recovers smoothly', () => {
  let agent = makeAgent({ x: -4.2, z: 0, speed: 13 });
  const res = stepTrafficAgentAI(agent, {
    playerX: -0.8, // close adjacent lane flyby (~3.4m lateral, ~5.2m total)
    playerZ: 4,
    playerSpeedKmh: 150,
    playerInVehicle: true,
    obstacles: [],
    dt: 1 / 60,
  });

  assert.equal(res.honkedNow, true);
  assert.equal(res.hornPattern, 'double');
  assert.equal(res.agent.reactionState, 'swerve_avoid');
  assert.ok((res.agent.swerveOffset ?? 0) < -0.01, 'Should swerve left away from player on right');

  // After player leaves area, car recovers back to cruise speed & center of lane
  agent = res.agent;
  for (let i = 0; i < 180; i++) {
    agent = stepTrafficAgentAI(agent, {
      playerX: 200,
      playerZ: 200,
      playerSpeedKmh: 0,
      playerInVehicle: true,
      obstacles: [],
      dt: 1 / 60,
    }).agent;
  }

  assert.equal(agent.reactionState, 'cruise');
  assert.equal(agent.hazardsOn, false);
  assert.equal(agent.brakeLightsOn, false);
  assert.ok(Math.abs(agent.speed - 13) < 0.2, `Expected recovery to 13 m/s, got ${agent.speed}`);
});
