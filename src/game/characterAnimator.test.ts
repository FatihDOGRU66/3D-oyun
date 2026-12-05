import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import {
  buildCharacterAnimationClips,
  CharacterAnimationController,
  CharacterAnimName,
  normalizeLoadedCharacterGroup,
} from './characterAnimator';
import { PLAYER_CHARACTER_MODEL_URL } from './modelLoader';
import { stepCharacterPhysics } from './physics';
import { ControlInputs, CharacterState } from './types';
import { groundHeightAt } from './worldData';

function reconstructCharacterHierarchyFromGlb(glbPath: string): THREE.Group {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const objs: THREE.Object3D[] = gltf.nodes.map((n: any) => {
    const o = new THREE.Object3D();
    o.name = n.name || '';
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    if (n.matrix) {
      new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
    }
    return o;
  });
  gltf.nodes.forEach((n: any, i: number) => {
    (n.children || []).forEach((c: number) => objs[i].add(objs[c]));
  });
  const scene = new THREE.Group();
  gltf.scenes[gltf.scene ?? 0].nodes.forEach((i: number) => scene.add(objs[i]));
  return scene;
}

function getWorldPos(root: THREE.Object3D, boneName: string): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const b = root.getObjectByName(boneName);
  assert.ok(b, `Missing bone ${boneName}`);
  const v = new THREE.Vector3();
  b.getWorldPosition(v);
  return v;
}

test('rigged character GLB exists, normalizes upright facing +Z, and generates all 8 skeletal AnimationClips', () => {
  const diskPath = path.resolve(process.cwd(), 'public', PLAYER_CHARACTER_MODEL_URL.replace(/^\//, ''));
  assert.ok(fs.existsSync(diskPath), `Missing character GLB at ${diskPath}`);

  const rawScene = reconstructCharacterHierarchyFromGlb(diskPath);
  const { root, metadata } = normalizeLoadedCharacterGroup(rawScene, false, 1.72);

  assert.equal(metadata.heightMeters, 1.72);
  assert.ok(metadata.bones.hip && metadata.bones.head && metadata.bones.lThigh && metadata.bones.rHand);

  // Verify head faces +Z after yaw alignment
  const head = root.getObjectByName(metadata.bones.head!.nodeName)!;
  const hq = new THREE.Quaternion();
  head.getWorldQuaternion(hq);
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(hq);
  assert.ok(fwd.z > 0.98 && Math.abs(fwd.x) < 0.05, `Expected head forward ~+Z, got ${fwd.toArray()}`);

  const clips = buildCharacterAnimationClips(metadata);
  const expectedNames: CharacterAnimName[] = [
    'idle',
    'walk',
    'run',
    'jump',
    'pray',
    'cuffed',
    'drive',
    'interact',
  ];
  for (const name of expectedNames) {
    const clip = clips[name];
    assert.ok(clip, `Missing clip ${name}`);
    assert.ok(clip.duration > 0, `Clip ${name} must have positive duration`);
    assert.ok(clip.tracks.length >= 6, `Clip ${name} should animate multiple skeleton bones`);
  }
});

test('CharacterAnimationController transitions smoothly and drives anatomically accurate poses across all states', () => {
  const diskPath = path.resolve(process.cwd(), 'public', PLAYER_CHARACTER_MODEL_URL.replace(/^\//, ''));
  const rawScene = reconstructCharacterHierarchyFromGlb(diskPath);
  const { root, metadata } = normalizeLoadedCharacterGroup(rawScene, false, 1.72);
  const clips = buildCharacterAnimationClips(metadata);
  const controller = new CharacterAnimationController(root, clips);

  // 1. Idle: arms relaxed down close to sides (inward & lower than rest A-pose)
  controller.update({ dt: 0.016, isMoving: false, isGrounded: true, isPraying: false, prayerTimer: 0 });
  assert.equal(controller.getActiveClipName(), 'idle');
  const idleHandL = getWorldPos(root, 'CC_Base_L_Hand_057');
  const idleHandR = getWorldPos(root, 'CC_Base_R_Hand_085');
  assert.ok(idleHandL.x > 0 && idleHandL.x < 0.45 && idleHandL.y < 1.0, `Expected relaxed L hand at side, got ${idleHandL.toArray()}`);
  assert.ok(idleHandR.x < 0 && idleHandR.x > -0.45 && idleHandR.y < 1.0, `Expected relaxed R hand at side, got ${idleHandR.toArray()}`);

  // 2. Walk: left foot ahead of right foot at t=0
  controller.update({ dt: 0.5, isMoving: true, isSprinting: false, isGrounded: true, isPraying: false, prayerTimer: 0 });
  assert.equal(controller.getActiveClipName(), 'walk');
  controller.actions.walk.time = 0;
  controller.mixer.update(0.0001);
  const walkFootL = getWorldPos(root, 'CC_Base_L_Foot_06');
  const walkFootR = getWorldPos(root, 'CC_Base_R_Foot_021');
  assert.ok(walkFootL.z > walkFootR.z + 0.15, `Expected L foot forward in walk phase 0, got L=${walkFootL.z} R=${walkFootR.z}`);

  // 3. Sprint Run
  controller.update({ dt: 0.4, isMoving: true, isSprinting: true, isGrounded: true, isPraying: false, prayerTimer: 0 });
  assert.equal(controller.getActiveClipName(), 'run');

  // 4. Jump
  controller.update({ dt: 0.3, isMoving: true, isSprinting: true, isGrounded: false, isPraying: false, prayerTimer: 0 });
  assert.equal(controller.getActiveClipName(), 'jump');

  // 5. Pray (Ruku at 2.2s, Sujud at 4.2s)
  controller.update({ dt: 0.016, isMoving: false, isGrounded: true, isPraying: true, prayerTimer: 2.2 });
  // Jump immediately settles clip weight when directly jumping prayer phase
  controller.actions.pray.setEffectiveWeight(1);
  controller.actions.jump.setEffectiveWeight(0);
  controller.mixer.update(0.0001);
  assert.equal(controller.getActiveClipName(), 'pray');
  const rukuHead = getWorldPos(root, 'CC_Base_Head_038');
  assert.ok(rukuHead.z > 0.35, `Expected head pitched forward during Ruku, got z=${rukuHead.z}`);

  controller.update({ dt: 0.016, isMoving: false, isGrounded: true, isPraying: true, prayerTimer: 4.2 });
  const sujudHead = getWorldPos(root, 'CC_Base_Head_038');
  assert.ok(sujudHead.y < 0.9, `Expected head lowered close to floor during Sujud, got y=${sujudHead.y}`);

  // 6. Cuffed: hands behind back
  controller.update({ dt: 0.5, isMoving: false, isGrounded: true, isPraying: false, prayerTimer: 0, isCuffed: true });
  controller.actions.cuffed.setEffectiveWeight(1);
  controller.actions.pray.setEffectiveWeight(0);
  controller.mixer.update(0.0001);
  assert.equal(controller.getActiveClipName(), 'cuffed');
  const cuffedHandL = getWorldPos(root, 'CC_Base_L_Hand_057');
  const cuffedHandR = getWorldPos(root, 'CC_Base_R_Hand_085');
  assert.ok(cuffedHandL.z < -0.05 && cuffedHandR.z < -0.05, `Expected cuffed hands behind torso, got L=${cuffedHandL.z} R=${cuffedHandR.z}`);

  // 7. Drive: seated hips lowered & arms extended forward
  controller.update({ dt: 0.5, isMoving: false, isGrounded: true, isPraying: false, prayerTimer: 0, isDriving: true });
  controller.actions.drive.setEffectiveWeight(1);
  controller.actions.cuffed.setEffectiveWeight(0);
  controller.mixer.update(0.0001);
  assert.equal(controller.getActiveClipName(), 'drive');
  const driveHip = getWorldPos(root, 'CC_Base_Hip_02');
  const driveHandL = getWorldPos(root, 'CC_Base_L_Hand_057');
  assert.ok(driveHip.y < 0.65 && driveHandL.z > 0.25, `Expected seated hip & forward hands while driving, got hipY=${driveHip.y} handZ=${driveHandL.z}`);

  // 8. Interact wave
  controller.update({ dt: 0.35, isMoving: false, isGrounded: true, isPraying: false, prayerTimer: 0, isInteracting: true });
  assert.equal(controller.getActiveClipName(), 'interact');

  controller.dispose();
});

test('stepCharacterPhysics sets sprinting and backward gait state flags accurately', () => {
  const baseInputs: ControlInputs = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: 0,
    pitchUp: 0,
    pitchDown: 0,
    sprint: 0,
  };
  const charStart: CharacterState = {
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

  const walking = stepCharacterPhysics(charStart, { ...baseInputs, throttle: 1 }, 0, 1 / 60, [], []);
  assert.equal(walking.isMoving, true);
  assert.equal(walking.isSprinting, false);
  assert.equal(walking.isMovingBackward, false);

  const sprinting = stepCharacterPhysics(walking, { ...baseInputs, throttle: 1, sprint: 1 }, 0, 1 / 60, [], []);
  assert.equal(sprinting.isMoving, true);
  assert.equal(sprinting.isSprinting, true);

  const backward = stepCharacterPhysics(sprinting, { ...baseInputs, brake: 1 }, 0, 1 / 60, [], []);
  assert.equal(backward.isMoving, true);
  assert.equal(backward.isMovingBackward, true);
});
