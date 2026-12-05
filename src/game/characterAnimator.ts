import * as THREE from 'three';
import { GLTFLoader, GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export type CharacterAnimName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'pray'
  | 'cuffed'
  | 'drive'
  | 'interact';

export type HumanoidBoneKey =
  | 'hip'
  | 'pelvis'
  | 'waist'
  | 'spine1'
  | 'spine2'
  | 'neck'
  | 'head'
  | 'lClavicle'
  | 'lUpperarm'
  | 'lForearm'
  | 'lHand'
  | 'rClavicle'
  | 'rUpperarm'
  | 'rForearm'
  | 'rHand'
  | 'lThigh'
  | 'lCalf'
  | 'lFoot'
  | 'lToe'
  | 'rThigh'
  | 'rCalf'
  | 'rFoot'
  | 'rToe';

export interface BoneRestSnapshot {
  key: HumanoidBoneKey;
  nodeName: string;
  restLocalQuat: THREE.Quaternion;
  restLocalPos: THREE.Vector3;
  charRestWorldQuat: THREE.Quaternion;
}

export interface CharacterSkeletonMetadata {
  bones: Partial<Record<HumanoidBoneKey, BoneRestSnapshot>>;
  upInHipParent: THREE.Vector3;
  hipParentWorldScale: number;
  hipRestPos: THREE.Vector3;
  heightMeters: number;
  yawAlignRad: number;
}

export type CharacterAnimationClips = Record<CharacterAnimName, THREE.AnimationClip>;

export interface LoadedCharacterAsset {
  prototypeRoot: THREE.Group;
  metadata: CharacterSkeletonMetadata;
  clips: CharacterAnimationClips;
  dispose: () => void;
}

export interface CharacterAnimationUpdateInput {
  dt: number;
  isMoving: boolean;
  isSprinting?: boolean;
  isGrounded?: boolean;
  isMovingBackward?: boolean;
  isPraying: boolean;
  prayerTimer: number;
  isCuffed?: boolean;
  isDriving?: boolean;
  isInteracting?: boolean;
}

const BONE_PATTERNS: [HumanoidBoneKey, RegExp][] = [
  ['hip', /^(?:cc_base_)?hips?$|^(?:cc_base_)?hip$/],
  ['pelvis', /^(?:cc_base_)?pelvis$/],
  ['waist', /^(?:cc_base_)?waist$|^(?:mixamorig:)?spine$/],
  ['spine1', /^(?:cc_base_)?spine0?1$|^(?:mixamorig:)?spine1$/],
  ['spine2', /^(?:cc_base_)?spine0?2$|^(?:mixamorig:)?spine2$/],
  ['neck', /^(?:cc_base_)?necktwist0?1$|^(?:cc_base_)?neck$/],
  ['head', /^(?:cc_base_)?head$/],
  ['lClavicle', /^(?:cc_base_)?l_clavicle$|^(?:mixamorig:)?leftshoulder$/],
  ['lUpperarm', /^(?:cc_base_)?l_upperarm$|^(?:mixamorig:)?leftarm$/],
  ['lForearm', /^(?:cc_base_)?l_forearm$|^(?:mixamorig:)?leftforearm$/],
  ['lHand', /^(?:cc_base_)?l_hand$|^(?:mixamorig:)?lefthand$/],
  ['rClavicle', /^(?:cc_base_)?r_clavicle$|^(?:mixamorig:)?rightshoulder$/],
  ['rUpperarm', /^(?:cc_base_)?r_upperarm$|^(?:mixamorig:)?rightarm$/],
  ['rForearm', /^(?:cc_base_)?r_forearm$|^(?:mixamorig:)?rightforearm$/],
  ['rHand', /^(?:cc_base_)?r_hand$|^(?:mixamorig:)?righthand$/],
  ['lThigh', /^(?:cc_base_)?l_thigh$|^(?:mixamorig:)?leftupleg$/],
  ['lCalf', /^(?:cc_base_)?l_calf$|^(?:mixamorig:)?leftleg$/],
  ['lFoot', /^(?:cc_base_)?l_foot$|^(?:mixamorig:)?leftfoot$/],
  ['lToe', /^(?:cc_base_)?l_toebase$|^(?:mixamorig:)?lefttoebase$/],
  ['rThigh', /^(?:cc_base_)?r_thigh$|^(?:mixamorig:)?rightupleg$/],
  ['rCalf', /^(?:cc_base_)?r_calf$|^(?:mixamorig:)?rightleg$/],
  ['rFoot', /^(?:cc_base_)?r_foot$|^(?:mixamorig:)?rightfoot$/],
  ['rToe', /^(?:cc_base_)?r_toebase$|^(?:mixamorig:)?righttoebase$/],
];

function canonicalizeBoneName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/_\d+$/, '');
}

export function findHumanoidBones(
  root: THREE.Object3D,
): Partial<Record<HumanoidBoneKey, THREE.Object3D>> {
  const result: Partial<Record<HumanoidBoneKey, THREE.Object3D>> = {};
  root.traverse((obj) => {
    if (!obj.name) return;
    const clean = canonicalizeBoneName(obj.name);
    for (const [key, pattern] of BONE_PATTERNS) {
      if (!result[key] && pattern.test(clean)) {
        result[key] = obj;
      }
    }
  });
  return result;
}

function optimizeCharacterMaterials(root: THREE.Object3D, isSoftwareGl: boolean) {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.frustumCulled = false;
    child.castShadow = !isSoftwareGl;
    child.receiveShadow = true;

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of mats) {
      if (!mat) continue;
      const lower = (mat.name || '').toLowerCase();

      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.envMapIntensity = 0.45;
        mat.roughness = Math.max(0.32, mat.roughness);
      }

      if (/eye_occlusion|tearline/.test(lower)) {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.opacity = Math.min(mat.opacity ?? 1, 0.28);
      } else if (/brow/.test(lower)) {
        mat.transparent = true;
        mat.depthWrite = false;
        mat.alphaTest = 0.04;
      } else if (/eyelash/.test(lower)) {
        mat.transparent = true;
        mat.alphaTest = 0.22;
        mat.depthWrite = true;
      } else if (/shoes/.test(lower)) {
        // Fix CC3 shoe BLEND flag so shoes never alpha-sort behind trousers
        mat.transparent = false;
        mat.alphaTest = 0;
        mat.depthWrite = true;
      }
      mat.needsUpdate = true;
    }
  });
}

export function normalizeLoadedCharacterGroup(
  loadedScene: THREE.Object3D,
  isSoftwareGl: boolean,
  targetHeight = 1.72,
): {
  root: THREE.Group;
  metadata: CharacterSkeletonMetadata;
} {
  const root = new THREE.Group();
  const orientWrap = new THREE.Group();
  orientWrap.add(loadedScene);
  root.add(orientWrap);

  optimizeCharacterMaterials(loadedScene, isSoftwareGl);

  root.updateMatrixWorld(true);
  const preBones = findHumanoidBones(loadedScene);

  // Align character facing direction strictly toward +Z
  let yawAlignRad = 0;
  const forwardRef = preBones.head ?? preBones.pelvis ?? preBones.spine2;
  if (forwardRef) {
    const refQ = new THREE.Quaternion();
    forwardRef.getWorldQuaternion(refQ);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(refQ);
    fwd.y = 0;
    if (fwd.lengthSq() > 0.0001) {
      fwd.normalize();
      yawAlignRad = Math.atan2(-fwd.x, fwd.z);
    }
  }
  orientWrap.rotation.y = yawAlignRad;
  root.updateMatrixWorld(true);

  // Measure height via bone span (Head top + ~0.20m crown down to Foot bottom - ~0.07m sole)
  // falling back to world Box3 if no skeletal joints exist.
  let rawHeight = 0;
  let minY = 0;
  let centerX = 0;
  let centerZ = 0;

  if (preBones.head && (preBones.lFoot || preBones.rFoot)) {
    const headPos = new THREE.Vector3();
    const lFootPos = new THREE.Vector3();
    const rFootPos = new THREE.Vector3();
    preBones.head.getWorldPosition(headPos);
    (preBones.lFoot ?? preBones.rFoot)!.getWorldPosition(lFootPos);
    (preBones.rFoot ?? preBones.lFoot)!.getWorldPosition(rFootPos);
    const footY = Math.min(lFootPos.y, rFootPos.y) - 0.068;
    const crownY = headPos.y + 0.21;
    rawHeight = Math.max(0.2, crownY - footY);
    minY = footY;
    centerX = (lFootPos.x + rFootPos.x) * 0.5;
    centerZ = (lFootPos.z + rFootPos.z) * 0.5;
  } else {
    const box = new THREE.Box3().setFromObject(orientWrap);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    rawHeight = Math.max(size.y, 0.2);
    minY = box.min.y;
    centerX = center.x;
    centerZ = center.z;
  }

  const scale = targetHeight / rawHeight;
  orientWrap.scale.setScalar(scale);
  orientWrap.position.set(-centerX * scale, -minY * scale, -centerZ * scale);
  root.updateMatrixWorld(true);

  // Capture rest bone snapshots in root-relative space
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const rootInvQuat = new THREE.Quaternion().setFromRotationMatrix(rootInv);
  const bones: Partial<Record<HumanoidBoneKey, BoneRestSnapshot>> = {};
  const mapped = findHumanoidBones(loadedScene);

  for (const [key, node] of Object.entries(mapped) as [HumanoidBoneKey, THREE.Object3D][]) {
    if (!node) continue;
    const worldQ = new THREE.Quaternion();
    node.getWorldQuaternion(worldQ);
    bones[key] = {
      key,
      nodeName: node.name,
      restLocalQuat: node.quaternion.clone(),
      restLocalPos: node.position.clone(),
      charRestWorldQuat: rootInvQuat.clone().multiply(worldQ),
    };
  }

  // Compute how world vertical (+Y meters) maps into the hip bone's parent coordinate space
  let upInHipParent = new THREE.Vector3(0, 1, 0);
  let hipParentWorldScale = 1;
  const hipRestPos = new THREE.Vector3();
  const hipNode = mapped.hip ?? mapped.pelvis;
  if (hipNode && hipNode.parent) {
    hipRestPos.copy(hipNode.position);
    const pScale = new THREE.Vector3();
    const pQuat = new THREE.Quaternion();
    const pPos = new THREE.Vector3();
    hipNode.parent.matrixWorld.decompose(pPos, pQuat, pScale);
    hipParentWorldScale = Math.max(0.0001, (Math.abs(pScale.x) + Math.abs(pScale.y) + Math.abs(pScale.z)) / 3);
    const pMatInv = new THREE.Matrix4().copy(hipNode.parent.matrixWorld).invert();
    upInHipParent = new THREE.Vector3(0, 1, 0).transformDirection(pMatInv).normalize();
  }

  return {
    root,
    metadata: {
      bones,
      upInHipParent,
      hipParentWorldScale,
      hipRestPos,
      heightMeters: targetHeight,
      yawAlignRad,
    },
  };
}

type BoneEulerPose = Partial<Record<HumanoidBoneKey, [number, number, number]>>;

interface KeyframePose {
  time: number;
  hipDeltaMeters?: number;
  hipForwardMeters?: number;
  bones: BoneEulerPose;
}

const _tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _tmpRelQ = new THREE.Quaternion();
const _tmpDeltaQ = new THREE.Quaternion();
const _tmpOutQ = new THREE.Quaternion();

function computeBoneLocalQuaternion(
  snap: BoneRestSnapshot,
  rx: number,
  ry: number,
  rz: number,
): THREE.Quaternion {
  _tmpEuler.set(rx, ry, rz, 'YXZ');
  _tmpRelQ.setFromEuler(_tmpEuler);
  _tmpDeltaQ.copy(snap.charRestWorldQuat).invert().multiply(_tmpRelQ).multiply(snap.charRestWorldQuat);
  _tmpOutQ.copy(snap.restLocalQuat).multiply(_tmpDeltaQ).normalize();
  return _tmpOutQ.clone();
}

function buildClipFromPoses(
  name: CharacterAnimName,
  duration: number,
  poses: KeyframePose[],
  meta: CharacterSkeletonMetadata,
): THREE.AnimationClip {
  const times = poses.map((p) => p.time);
  const usedBoneKeys = new Set<HumanoidBoneKey>();
  for (const pose of poses) {
    for (const k of Object.keys(pose.bones) as HumanoidBoneKey[]) {
      if (meta.bones[k]) usedBoneKeys.add(k);
    }
  }

  const tracks: THREE.KeyframeTrack[] = [];

  // Optional Hip vertical/forward translation track (converted into hip parent coordinates)
  const hipSnap = meta.bones.hip ?? meta.bones.pelvis;
  const hasHipOffset = poses.some((p) => (p.hipDeltaMeters ?? 0) !== 0 || (p.hipForwardMeters ?? 0) !== 0);
  if (hipSnap && hasHipOffset) {
    const posValues: number[] = [];
    for (const p of poses) {
      const dyUnits = (p.hipDeltaMeters ?? 0) / meta.hipParentWorldScale;
      const dzUnits = (p.hipForwardMeters ?? 0) / meta.hipParentWorldScale;
      // upInHipParent represents +Y world; forward (+Z world) is perpendicular in parent space
      const px = meta.hipRestPos.x + meta.upInHipParent.x * dyUnits;
      const py = meta.hipRestPos.y + meta.upInHipParent.y * dyUnits + dzUnits;
      const pz = meta.hipRestPos.z + meta.upInHipParent.z * dyUnits;
      posValues.push(px, py, pz);
    }
    const posTrack = new THREE.VectorKeyframeTrack(`${hipSnap.nodeName}.position`, times, posValues);
    tracks.push(posTrack);
  }

  for (const boneKey of usedBoneKeys) {
    const snap = meta.bones[boneKey];
    if (!snap) continue;
    const qValues: number[] = [];
    let prevQ: THREE.Quaternion | null = null;

    for (const pose of poses) {
      const [rx, ry, rz] = pose.bones[boneKey] ?? [0, 0, 0];
      const q = computeBoneLocalQuaternion(snap, rx, ry, rz);
      if (prevQ && prevQ.dot(q) < 0) {
        q.set(-q.x, -q.y, -q.z, -q.w);
      }
      prevQ = q;
      qValues.push(q.x, q.y, q.z, q.w);
    }

    const track = new THREE.QuaternionKeyframeTrack(
      `${snap.nodeName}.quaternion`,
      times,
      qValues,
    );
    tracks.push(track);
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

// Natural resting arm relaxation offset from CC_Base A-pose down to sides
const ARM_DOWN = 0.98;

export function buildCharacterAnimationClips(
  meta: CharacterSkeletonMetadata,
): CharacterAnimationClips {
  // 1. IDLE: relaxed upright stance, arms resting naturally at sides, gentle breathing & subtle weight shift
  const idle = buildClipFromPoses(
    'idle',
    3.2,
    [
      {
        time: 0,
        hipDeltaMeters: 0,
        bones: {
          pelvis: [0, 0.02, 0.015],
          waist: [0.02, -0.02, -0.01],
          spine1: [0.01, 0, 0],
          spine2: [-0.01, 0, 0],
          head: [0.02, 0.04, 0],
          lClavicle: [0, 0, 0.04],
          rClavicle: [0, 0, -0.04],
          lUpperarm: [0.04, 0, -ARM_DOWN],
          rUpperarm: [0.04, 0, ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rForearm: [-0.22, 0, 0],
          lThigh: [-0.03, 0.04, 0.02],
          rThigh: [0.02, -0.04, -0.02],
          lCalf: [0.05, 0, 0],
          rCalf: [0.03, 0, 0],
        },
      },
      {
        time: 0.8,
        hipDeltaMeters: -0.008,
        bones: {
          pelvis: [0, 0, 0.02],
          waist: [0.025, 0, -0.015],
          spine1: [0.015, 0, 0],
          spine2: [-0.032, 0, 0],
          head: [0.01, 0.07, 0.01],
          lClavicle: [0, 0, 0.02],
          rClavicle: [0, 0, -0.02],
          lUpperarm: [0.06, 0, -ARM_DOWN - 0.02],
          rUpperarm: [0.05, 0, ARM_DOWN + 0.02],
          lForearm: [-0.26, 0, 0],
          rForearm: [-0.25, 0, 0],
          lThigh: [-0.02, 0.04, 0.025],
          rThigh: [0.02, -0.04, -0.02],
          lCalf: [0.06, 0, 0],
          rCalf: [0.04, 0, 0],
        },
      },
      {
        time: 1.6,
        hipDeltaMeters: 0,
        bones: {
          pelvis: [0, -0.02, -0.015],
          waist: [0.02, 0.02, 0.01],
          spine1: [0.01, 0, 0],
          spine2: [-0.01, 0, 0],
          head: [0.02, -0.05, 0],
          lClavicle: [0, 0, 0.04],
          rClavicle: [0, 0, -0.04],
          lUpperarm: [0.04, 0, -ARM_DOWN],
          rUpperarm: [0.04, 0, ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rForearm: [-0.22, 0, 0],
          lThigh: [0.02, 0.04, 0.02],
          rThigh: [-0.03, -0.04, -0.02],
          lCalf: [0.03, 0, 0],
          rCalf: [0.05, 0, 0],
        },
      },
      {
        time: 2.4,
        hipDeltaMeters: -0.008,
        bones: {
          pelvis: [0, 0, -0.02],
          waist: [0.025, 0, 0.015],
          spine1: [0.015, 0, 0],
          spine2: [-0.032, 0, 0],
          head: [0.01, -0.06, -0.01],
          lClavicle: [0, 0, 0.02],
          rClavicle: [0, 0, -0.02],
          lUpperarm: [0.05, 0, -ARM_DOWN - 0.02],
          rUpperarm: [0.06, 0, ARM_DOWN + 0.02],
          lForearm: [-0.25, 0, 0],
          rForearm: [-0.26, 0, 0],
          lThigh: [0.02, 0.04, 0.02],
          rThigh: [-0.02, -0.04, -0.025],
          lCalf: [0.04, 0, 0],
          rCalf: [0.06, 0, 0],
        },
      },
      {
        time: 3.2,
        hipDeltaMeters: 0,
        bones: {
          pelvis: [0, 0.02, 0.015],
          waist: [0.02, -0.02, -0.01],
          spine1: [0.01, 0, 0],
          spine2: [-0.01, 0, 0],
          head: [0.02, 0.04, 0],
          lClavicle: [0, 0, 0.04],
          rClavicle: [0, 0, -0.04],
          lUpperarm: [0.04, 0, -ARM_DOWN],
          rUpperarm: [0.04, 0, ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rForearm: [-0.22, 0, 0],
          lThigh: [-0.03, 0.04, 0.02],
          rThigh: [0.02, -0.04, -0.02],
          lCalf: [0.05, 0, 0],
          rCalf: [0.03, 0, 0],
        },
      },
    ],
    meta,
  );

  // 2. WALK: smooth biomechanically accurate gait cycle
  const walk = buildClipFromPoses(
    'walk',
    1.0,
    [
      {
        time: 0,
        hipDeltaMeters: -0.025,
        bones: {
          pelvis: [0.02, -0.10, -0.03],
          waist: [0.05, 0.08, 0.02],
          spine1: [0.04, 0.06, 0],
          head: [-0.03, -0.04, 0],
          lThigh: [-0.52, 0, 0],
          lCalf: [0.12, 0, 0],
          lFoot: [-0.18, 0, 0],
          rThigh: [0.42, 0, 0],
          rCalf: [0.34, 0, 0],
          rFoot: [0.32, 0, 0],
          lUpperarm: [0.36, 0, -ARM_DOWN],
          lForearm: [-0.24, 0, 0],
          rUpperarm: [-0.44, 0, ARM_DOWN],
          rForearm: [-0.46, 0, 0],
        },
      },
      {
        time: 0.25,
        hipDeltaMeters: 0.028,
        bones: {
          pelvis: [0.01, 0, 0.03],
          waist: [0.05, 0, -0.02],
          spine1: [0.04, 0, 0],
          head: [-0.02, 0, 0],
          lThigh: [-0.04, 0, 0],
          lCalf: [0.16, 0, 0],
          lFoot: [0.02, 0, 0],
          rThigh: [-0.28, 0, 0],
          rCalf: [0.92, 0, 0],
          rFoot: [0.12, 0, 0],
          lUpperarm: [0.02, 0, -ARM_DOWN],
          lForearm: [-0.28, 0, 0],
          rUpperarm: [-0.02, 0, ARM_DOWN],
          rForearm: [-0.30, 0, 0],
        },
      },
      {
        time: 0.5,
        hipDeltaMeters: -0.025,
        bones: {
          pelvis: [0.02, 0.10, 0.03],
          waist: [0.05, -0.08, -0.02],
          spine1: [0.04, -0.06, 0],
          head: [-0.03, 0.04, 0],
          rThigh: [-0.52, 0, 0],
          rCalf: [0.12, 0, 0],
          rFoot: [-0.18, 0, 0],
          lThigh: [0.42, 0, 0],
          lCalf: [0.34, 0, 0],
          lFoot: [0.32, 0, 0],
          rUpperarm: [0.36, 0, ARM_DOWN],
          rForearm: [-0.24, 0, 0],
          lUpperarm: [-0.44, 0, -ARM_DOWN],
          lForearm: [-0.46, 0, 0],
        },
      },
      {
        time: 0.75,
        hipDeltaMeters: 0.028,
        bones: {
          pelvis: [0.01, 0, -0.03],
          waist: [0.05, 0, 0.02],
          spine1: [0.04, 0, 0],
          head: [-0.02, 0, 0],
          rThigh: [-0.04, 0, 0],
          rCalf: [0.16, 0, 0],
          rFoot: [0.02, 0, 0],
          lThigh: [-0.28, 0, 0],
          lCalf: [0.92, 0, 0],
          lFoot: [0.12, 0, 0],
          rUpperarm: [0.02, 0, ARM_DOWN],
          rForearm: [-0.28, 0, 0],
          lUpperarm: [-0.02, 0, -ARM_DOWN],
          lForearm: [-0.30, 0, 0],
        },
      },
      {
        time: 1.0,
        hipDeltaMeters: -0.025,
        bones: {
          pelvis: [0.02, -0.10, -0.03],
          waist: [0.05, 0.08, 0.02],
          spine1: [0.04, 0.06, 0],
          head: [-0.03, -0.04, 0],
          lThigh: [-0.52, 0, 0],
          lCalf: [0.12, 0, 0],
          lFoot: [-0.18, 0, 0],
          rThigh: [0.42, 0, 0],
          rCalf: [0.34, 0, 0],
          rFoot: [0.32, 0, 0],
          lUpperarm: [0.36, 0, -ARM_DOWN],
          lForearm: [-0.24, 0, 0],
          rUpperarm: [-0.44, 0, ARM_DOWN],
          rForearm: [-0.46, 0, 0],
        },
      },
    ],
    meta,
  );

  // 3. RUN: energetic sprint with forward torso lean, high knee drive, and ~95 deg pumping elbows
  const run = buildClipFromPoses(
    'run',
    0.64,
    [
      {
        time: 0,
        hipDeltaMeters: -0.045,
        bones: {
          pelvis: [0.08, -0.18, -0.04],
          waist: [0.14, 0.14, 0.02],
          spine1: [0.10, 0.12, 0],
          head: [-0.18, -0.06, 0],
          lThigh: [-0.92, 0, 0],
          lCalf: [0.48, 0, 0],
          lFoot: [-0.14, 0, 0],
          rThigh: [0.66, 0, 0],
          rCalf: [0.58, 0, 0],
          rFoot: [0.42, 0, 0],
          lUpperarm: [0.76, 0, -ARM_DOWN + 0.06],
          lForearm: [-1.52, 0, 0],
          rUpperarm: [-0.88, 0, ARM_DOWN - 0.06],
          rForearm: [-1.62, 0, 0],
        },
      },
      {
        time: 0.16,
        hipDeltaMeters: 0.065,
        bones: {
          pelvis: [0.06, 0, 0.04],
          waist: [0.14, 0, -0.02],
          spine1: [0.10, 0, 0],
          head: [-0.16, 0, 0],
          lThigh: [-0.12, 0, 0],
          lCalf: [0.35, 0, 0],
          rThigh: [-0.52, 0, 0],
          rCalf: [1.38, 0, 0],
          rFoot: [0.18, 0, 0],
          lUpperarm: [0, 0, -ARM_DOWN + 0.06],
          lForearm: [-1.55, 0, 0],
          rUpperarm: [0, 0, ARM_DOWN - 0.06],
          rForearm: [-1.55, 0, 0],
        },
      },
      {
        time: 0.32,
        hipDeltaMeters: -0.045,
        bones: {
          pelvis: [0.08, 0.18, 0.04],
          waist: [0.14, -0.14, -0.02],
          spine1: [0.10, -0.12, 0],
          head: [-0.18, 0.06, 0],
          rThigh: [-0.92, 0, 0],
          rCalf: [0.48, 0, 0],
          rFoot: [-0.14, 0, 0],
          lThigh: [0.66, 0, 0],
          lCalf: [0.58, 0, 0],
          lFoot: [0.42, 0, 0],
          rUpperarm: [0.76, 0, ARM_DOWN - 0.06],
          rForearm: [-1.52, 0, 0],
          lUpperarm: [-0.88, 0, -ARM_DOWN + 0.06],
          lForearm: [-1.62, 0, 0],
        },
      },
      {
        time: 0.48,
        hipDeltaMeters: 0.065,
        bones: {
          pelvis: [0.06, 0, -0.04],
          waist: [0.14, 0, 0.02],
          spine1: [0.10, 0, 0],
          head: [-0.16, 0, 0],
          rThigh: [-0.12, 0, 0],
          rCalf: [0.35, 0, 0],
          lThigh: [-0.52, 0, 0],
          lCalf: [1.38, 0, 0],
          lFoot: [0.18, 0, 0],
          rUpperarm: [0, 0, ARM_DOWN - 0.06],
          rForearm: [-1.55, 0, 0],
          lUpperarm: [0, 0, -ARM_DOWN + 0.06],
          lForearm: [-1.55, 0, 0],
        },
      },
      {
        time: 0.64,
        hipDeltaMeters: -0.045,
        bones: {
          pelvis: [0.08, -0.18, -0.04],
          waist: [0.14, 0.14, 0.02],
          spine1: [0.10, 0.12, 0],
          head: [-0.18, -0.06, 0],
          lThigh: [-0.92, 0, 0],
          lCalf: [0.48, 0, 0],
          lFoot: [-0.14, 0, 0],
          rThigh: [0.66, 0, 0],
          rCalf: [0.58, 0, 0],
          rFoot: [0.42, 0, 0],
          lUpperarm: [0.76, 0, -ARM_DOWN + 0.06],
          lForearm: [-1.52, 0, 0],
          rUpperarm: [-0.88, 0, ARM_DOWN - 0.06],
          rForearm: [-1.62, 0, 0],
        },
      },
    ],
    meta,
  );

  // 4. JUMP: takeoff tuck -> midair asymmetric knee tuck & balance arms -> landing absorption
  const jump = buildClipFromPoses(
    'jump',
    0.9,
    [
      {
        time: 0,
        hipDeltaMeters: -0.08,
        bones: {
          waist: [0.16, 0, 0],
          lThigh: [-0.38, 0, 0],
          rThigh: [-0.38, 0, 0],
          lCalf: [0.72, 0, 0],
          rCalf: [0.72, 0, 0],
          lUpperarm: [0.35, 0, -ARM_DOWN + 0.12],
          rUpperarm: [0.35, 0, ARM_DOWN - 0.12],
          lForearm: [-0.65, 0, 0],
          rForearm: [-0.65, 0, 0],
        },
      },
      {
        time: 0.3,
        hipDeltaMeters: 0.05,
        bones: {
          waist: [0.10, 0, 0],
          spine1: [0.06, 0, 0],
          lThigh: [-0.86, 0, 0],
          lCalf: [1.22, 0, 0],
          rThigh: [-0.32, 0, 0],
          rCalf: [0.74, 0, 0],
          lUpperarm: [-0.82, 0, -ARM_DOWN + 0.34],
          rUpperarm: [-0.64, 0, ARM_DOWN - 0.34],
          lForearm: [-0.95, 0, 0],
          rForearm: [-0.85, 0, 0],
        },
      },
      {
        time: 0.65,
        hipDeltaMeters: 0.02,
        bones: {
          waist: [0.12, 0, 0],
          lThigh: [-0.62, 0, 0],
          lCalf: [0.95, 0, 0],
          rThigh: [-0.45, 0, 0],
          rCalf: [0.68, 0, 0],
          lUpperarm: [-0.52, 0, -ARM_DOWN + 0.25],
          rUpperarm: [-0.52, 0, ARM_DOWN - 0.25],
          lForearm: [-0.75, 0, 0],
          rForearm: [-0.75, 0, 0],
        },
      },
      {
        time: 0.9,
        hipDeltaMeters: -0.09,
        bones: {
          waist: [0.18, 0, 0],
          lThigh: [-0.42, 0, 0],
          rThigh: [-0.42, 0, 0],
          lCalf: [0.78, 0, 0],
          rCalf: [0.78, 0, 0],
          lUpperarm: [-0.25, 0, -ARM_DOWN + 0.15],
          rUpperarm: [-0.25, 0, ARM_DOWN - 0.15],
          lForearm: [-0.62, 0, 0],
          rForearm: [-0.62, 0, 0],
        },
      },
    ],
    meta,
  );

  // 5. PRAY (6.0s Namaz cycle: Qiyam 0..1.35s -> Ruku 1.6..2.9s -> Sujud 3.45..4.95s -> Rise 5.2..6.0s)
  const pray = buildClipFromPoses(
    'pray',
    6.0,
    [
      {
        time: 0,
        hipDeltaMeters: 0,
        bones: {
          waist: [0.02, 0, 0],
          head: [0.14, 0, 0],
          lUpperarm: [-0.36, 0, -ARM_DOWN + 0.18],
          rUpperarm: [-0.36, 0, ARM_DOWN - 0.18],
          lForearm: [-1.18, -0.58, 0],
          rForearm: [-1.22, 0.58, 0],
        },
      },
      {
        time: 1.35,
        hipDeltaMeters: 0,
        bones: {
          waist: [0.02, 0, 0],
          head: [0.14, 0, 0],
          lUpperarm: [-0.36, 0, -ARM_DOWN + 0.18],
          rUpperarm: [-0.36, 0, ARM_DOWN - 0.18],
          lForearm: [-1.18, -0.58, 0],
          rForearm: [-1.22, 0.58, 0],
        },
      },
      // Ruku bow
      {
        time: 1.75,
        hipDeltaMeters: -0.08,
        bones: {
          pelvis: [0.35, 0, 0],
          waist: [0.48, 0, 0],
          spine1: [0.42, 0, 0],
          head: [-0.28, 0, 0],
          lUpperarm: [-0.68, 0, -ARM_DOWN + 0.08],
          rUpperarm: [-0.68, 0, ARM_DOWN - 0.08],
          lForearm: [-0.14, 0, 0],
          rForearm: [-0.14, 0, 0],
          lThigh: [-0.16, 0, 0],
          rThigh: [-0.16, 0, 0],
          lCalf: [0.14, 0, 0],
          rCalf: [0.14, 0, 0],
        },
      },
      {
        time: 2.85,
        hipDeltaMeters: -0.08,
        bones: {
          pelvis: [0.35, 0, 0],
          waist: [0.48, 0, 0],
          spine1: [0.42, 0, 0],
          head: [-0.28, 0, 0],
          lUpperarm: [-0.68, 0, -ARM_DOWN + 0.08],
          rUpperarm: [-0.68, 0, ARM_DOWN - 0.08],
          lForearm: [-0.14, 0, 0],
          rForearm: [-0.14, 0, 0],
          lThigh: [-0.16, 0, 0],
          rThigh: [-0.16, 0, 0],
          lCalf: [0.14, 0, 0],
          rCalf: [0.14, 0, 0],
        },
      },
      // Brief standing before Sujud
      {
        time: 3.15,
        hipDeltaMeters: -0.04,
        bones: {
          pelvis: [0, 0, 0],
          waist: [0.06, 0, 0],
          spine1: [0.04, 0, 0],
          head: [0.1, 0, 0],
          lUpperarm: [0.05, 0, -ARM_DOWN],
          rUpperarm: [0.05, 0, ARM_DOWN],
          lForearm: [-0.24, 0, 0],
          rForearm: [-0.24, 0, 0],
          lThigh: [-0.1, 0, 0],
          rThigh: [-0.1, 0, 0],
          lCalf: [0.15, 0, 0],
          rCalf: [0.15, 0, 0],
        },
      },
      // Sujud prostration
      {
        time: 3.55,
        hipDeltaMeters: -0.62,
        bones: {
          pelvis: [0.42, 0, 0],
          waist: [0.46, 0, 0],
          spine1: [0.40, 0, 0],
          spine2: [0.22, 0, 0],
          head: [0.22, 0, 0],
          lThigh: [-1.58, 0, 0],
          rThigh: [-1.58, 0, 0],
          lCalf: [2.25, 0, 0],
          rCalf: [2.25, 0, 0],
          lFoot: [0.45, 0, 0],
          rFoot: [0.45, 0, 0],
          lUpperarm: [-1.15, 0, -ARM_DOWN + 0.16],
          rUpperarm: [-1.15, 0, ARM_DOWN - 0.16],
          lForearm: [-0.85, 0, 0],
          rForearm: [-0.85, 0, 0],
        },
      },
      {
        time: 4.9,
        hipDeltaMeters: -0.62,
        bones: {
          pelvis: [0.42, 0, 0],
          waist: [0.46, 0, 0],
          spine1: [0.40, 0, 0],
          spine2: [0.22, 0, 0],
          head: [0.22, 0, 0],
          lThigh: [-1.58, 0, 0],
          rThigh: [-1.58, 0, 0],
          lCalf: [2.25, 0, 0],
          rCalf: [2.25, 0, 0],
          lFoot: [0.45, 0, 0],
          rFoot: [0.45, 0, 0],
          lUpperarm: [-1.15, 0, -ARM_DOWN + 0.16],
          rUpperarm: [-1.15, 0, ARM_DOWN - 0.16],
          lForearm: [-0.85, 0, 0],
          rForearm: [-0.85, 0, 0],
        },
      },
      // Rise back up
      {
        time: 5.55,
        hipDeltaMeters: -0.04,
        bones: {
          waist: [0.05, 0, 0],
          head: [0.06, 0, 0],
          lUpperarm: [0.04, 0, -ARM_DOWN],
          rUpperarm: [0.04, 0, ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rForearm: [-0.22, 0, 0],
        },
      },
      {
        time: 6.0,
        hipDeltaMeters: 0,
        bones: {
          lUpperarm: [0.04, 0, -ARM_DOWN],
          rUpperarm: [0.04, 0, ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rForearm: [-0.22, 0, 0],
        },
      },
    ],
    meta,
  );

  // 6. CUFFED: hands restrained behind lower back, slumped shoulders & bowed head
  const cuffed = buildClipFromPoses(
    'cuffed',
    1.6,
    [
      {
        time: 0,
        hipDeltaMeters: -0.02,
        bones: {
          waist: [0.06, -0.03, 0],
          spine1: [0.08, 0, 0],
          head: [0.22, -0.05, 0],
          lUpperarm: [0.54, 0.25, -ARM_DOWN - 0.08],
          rUpperarm: [0.54, -0.25, ARM_DOWN + 0.08],
          lForearm: [-1.12, 0.48, 0],
          rForearm: [-1.12, -0.48, 0],
          lThigh: [-0.05, 0.04, 0],
          rThigh: [0.04, -0.04, 0],
          lCalf: [0.08, 0, 0],
          rCalf: [0.06, 0, 0],
        },
      },
      {
        time: 0.8,
        hipDeltaMeters: -0.028,
        bones: {
          waist: [0.08, 0.03, 0],
          spine1: [0.09, 0, 0],
          head: [0.25, 0.05, 0],
          lUpperarm: [0.56, 0.25, -ARM_DOWN - 0.08],
          rUpperarm: [0.56, -0.25, ARM_DOWN + 0.08],
          lForearm: [-1.15, 0.48, 0],
          rForearm: [-1.15, -0.48, 0],
          lThigh: [-0.04, 0.04, 0],
          rThigh: [0.04, -0.04, 0],
          lCalf: [0.08, 0, 0],
          rCalf: [0.06, 0, 0],
        },
      },
      {
        time: 1.6,
        hipDeltaMeters: -0.02,
        bones: {
          waist: [0.06, -0.03, 0],
          spine1: [0.08, 0, 0],
          head: [0.22, -0.05, 0],
          lUpperarm: [0.54, 0.25, -ARM_DOWN - 0.08],
          rUpperarm: [0.54, -0.25, ARM_DOWN + 0.08],
          lForearm: [-1.12, 0.48, 0],
          rForearm: [-1.12, -0.48, 0],
          lThigh: [-0.05, 0.04, 0],
          rThigh: [0.04, -0.04, 0],
          lCalf: [0.08, 0, 0],
          rCalf: [0.06, 0, 0],
        },
      },
    ],
    meta,
  );

  // 7. DRIVE: seated driving/helm posture with hands gripping steering wheel
  const drive = buildClipFromPoses(
    'drive',
    2.0,
    [
      {
        time: 0,
        hipDeltaMeters: -0.44,
        bones: {
          pelvis: [-0.14, 0, 0],
          waist: [-0.06, 0, 0],
          spine1: [-0.04, 0, 0],
          head: [0.08, 0, 0],
          lThigh: [-1.38, 0.06, 0],
          rThigh: [-1.38, -0.06, 0],
          lCalf: [1.38, 0, 0],
          rCalf: [1.38, 0, 0],
          lUpperarm: [-0.82, 0.14, -ARM_DOWN + 0.12],
          rUpperarm: [-0.82, -0.14, ARM_DOWN - 0.12],
          lForearm: [-0.62, 0, 0],
          rForearm: [-0.62, 0, 0],
        },
      },
      {
        time: 1.0,
        hipDeltaMeters: -0.44,
        bones: {
          pelvis: [-0.14, 0, 0],
          waist: [-0.06, 0.03, 0],
          spine1: [-0.04, 0.03, 0],
          head: [0.08, -0.04, 0],
          lThigh: [-1.38, 0.06, 0],
          rThigh: [-1.38, -0.06, 0],
          lCalf: [1.38, 0, 0],
          rCalf: [1.38, 0, 0],
          lUpperarm: [-0.88, 0.14, -ARM_DOWN + 0.12],
          rUpperarm: [-0.76, -0.14, ARM_DOWN - 0.12],
          lForearm: [-0.58, 0, 0],
          rForearm: [-0.68, 0, 0],
        },
      },
      {
        time: 2.0,
        hipDeltaMeters: -0.44,
        bones: {
          pelvis: [-0.14, 0, 0],
          waist: [-0.06, 0, 0],
          spine1: [-0.04, 0, 0],
          head: [0.08, 0, 0],
          lThigh: [-1.38, 0.06, 0],
          rThigh: [-1.38, -0.06, 0],
          lCalf: [1.38, 0, 0],
          rCalf: [1.38, 0, 0],
          lUpperarm: [-0.82, 0.14, -ARM_DOWN + 0.12],
          rUpperarm: [-0.82, -0.14, ARM_DOWN - 0.12],
          lForearm: [-0.62, 0, 0],
          rForearm: [-0.62, 0, 0],
        },
      },
    ],
    meta,
  );

  // 8. INTERACT: friendly right-hand wave & nod gesture when pressing [E]
  const interact = buildClipFromPoses(
    'interact',
    1.1,
    [
      {
        time: 0,
        hipDeltaMeters: 0,
        bones: {
          lUpperarm: [0.04, 0, -ARM_DOWN],
          rUpperarm: [0.04, 0, ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rForearm: [-0.22, 0, 0],
        },
      },
      {
        time: 0.25,
        hipDeltaMeters: 0,
        bones: {
          waist: [0.04, -0.08, 0],
          head: [0.08, 0.05, 0],
          lUpperarm: [0.04, 0, -ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rUpperarm: [-1.25, -0.12, ARM_DOWN - 0.55],
          rForearm: [-1.15, 0, -0.25],
        },
      },
      {
        time: 0.55,
        hipDeltaMeters: 0,
        bones: {
          waist: [0.05, -0.06, 0],
          head: [0.12, 0, 0],
          lUpperarm: [0.04, 0, -ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rUpperarm: [-1.32, -0.12, ARM_DOWN - 0.65],
          rForearm: [-1.05, 0, 0.28],
        },
      },
      {
        time: 0.85,
        hipDeltaMeters: 0,
        bones: {
          waist: [0.04, -0.05, 0],
          head: [0.06, 0, 0],
          lUpperarm: [0.04, 0, -ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rUpperarm: [-1.22, -0.10, ARM_DOWN - 0.50],
          rForearm: [-1.15, 0, -0.22],
        },
      },
      {
        time: 1.1,
        hipDeltaMeters: 0,
        bones: {
          lUpperarm: [0.04, 0, -ARM_DOWN],
          rUpperarm: [0.04, 0, ARM_DOWN],
          lForearm: [-0.22, 0, 0],
          rForearm: [-0.22, 0, 0],
        },
      },
    ],
    meta,
  );

  return {
    idle,
    walk,
    run,
    jump,
    pray,
    cuffed,
    drive,
    interact,
  };
}

export class CharacterAnimationController {
  readonly mixer: THREE.AnimationMixer;
  readonly actions: Record<CharacterAnimName, THREE.AnimationAction>;
  private activeName: CharacterAnimName = 'idle';

  constructor(
    root: THREE.Object3D,
    clips: CharacterAnimationClips,
  ) {
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {
      idle: this.mixer.clipAction(clips.idle),
      walk: this.mixer.clipAction(clips.walk),
      run: this.mixer.clipAction(clips.run),
      jump: this.mixer.clipAction(clips.jump),
      pray: this.mixer.clipAction(clips.pray),
      cuffed: this.mixer.clipAction(clips.cuffed),
      drive: this.mixer.clipAction(clips.drive),
      interact: this.mixer.clipAction(clips.interact),
    };

    this.actions.jump.setLoop(THREE.LoopOnce, 1);
    this.actions.jump.clampWhenFinished = true;
    this.actions.pray.setLoop(THREE.LoopOnce, 1);
    this.actions.pray.clampWhenFinished = true;
    this.actions.interact.setLoop(THREE.LoopOnce, 1);
    this.actions.interact.clampWhenFinished = true;

    this.actions.idle.play();
  }

  getActiveClipName(): CharacterAnimName {
    return this.activeName;
  }

  private transitionTo(nextName: CharacterAnimName, fadeSeconds = 0.16) {
    if (this.activeName === nextName) return;
    const prevAction = this.actions[this.activeName];
    const nextAction = this.actions[nextName];
    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    prevAction.crossFadeTo(nextAction, fadeSeconds, false);
    this.activeName = nextName;
  }

  update(state: CharacterAnimationUpdateInput) {
    const dt = Math.min(Math.max(state.dt, 0.0001), 0.1);

    let target: CharacterAnimName = 'idle';
    if (state.isCuffed) {
      target = 'cuffed';
    } else if (state.isPraying) {
      target = 'pray';
    } else if (state.isDriving) {
      target = 'drive';
    } else if (state.isGrounded === false) {
      target = 'jump';
    } else if (state.isMoving) {
      target = state.isSprinting ? 'run' : 'walk';
    } else if (state.isInteracting) {
      target = 'interact';
    }

    const fadeDur =
      target === 'jump'
        ? 0.09
        : target === 'run' || target === 'walk'
          ? 0.14
          : 0.2;
    this.transitionTo(target, fadeDur);

    if (target === 'walk') {
      this.actions.walk.setEffectiveTimeScale(state.isMovingBackward ? -0.9 : 1.08);
    } else if (target === 'run') {
      this.actions.run.setEffectiveTimeScale(state.isMovingBackward ? -0.85 : 1.12);
    } else {
      this.actions[target].setEffectiveTimeScale(1);
    }

    if (target === 'pray') {
      // Lock Namaz animation phase strictly to prayerTimer (0..6s)
      this.actions.pray.time = Math.max(0, Math.min(5.98, state.prayerTimer));
      this.mixer.update(0.0001);
    } else {
      this.mixer.update(dt);
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}

export function cloneNormalizedCharacterAsset(
  asset: LoadedCharacterAsset,
): {
  root: THREE.Group;
  controller: CharacterAnimationController;
  dispose: () => void;
} {
  const clonedRoot = SkeletonUtils.clone(asset.prototypeRoot) as THREE.Group;
  clonedRoot.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.frustumCulled = false;
    }
  });
  const controller = new CharacterAnimationController(clonedRoot, asset.clips);
  return {
    root: clonedRoot,
    controller,
    dispose: () => {
      controller.dispose();
    },
  };
}

function createSpecularGlossinessPlugin(parser: GLTFParser): GLTFLoaderPlugin {
  return {
    name: 'KHR_materials_pbrSpecularGlossiness',
    getMaterialType(materialIndex: number) {
      const matDef = parser.json.materials?.[materialIndex];
      return matDef?.extensions?.KHR_materials_pbrSpecularGlossiness
        ? (THREE.MeshStandardMaterial as unknown as typeof THREE.Material)
        : null;
    },
    extendMaterialParams(materialIndex: number, materialParams: { [key: string]: unknown }) {
      const matDef = parser.json.materials?.[materialIndex];
      const ext = matDef?.extensions?.KHR_materials_pbrSpecularGlossiness;
      if (!ext) return Promise.resolve();
      const pending: Promise<unknown>[] = [];
      materialParams.metalness = 0.04;
      materialParams.roughness =
        typeof ext.glossinessFactor === 'number'
          ? Math.max(0.28, 1 - ext.glossinessFactor)
          : 0.72;
      if (Array.isArray(ext.diffuseFactor)) {
        const [r, g, b, a] = ext.diffuseFactor;
        materialParams.color = new THREE.Color().setRGB(
          r ?? 1,
          g ?? 1,
          b ?? 1,
          THREE.LinearSRGBColorSpace,
        );
        if (typeof a === 'number') {
          materialParams.opacity = a;
        }
      } else {
        materialParams.color = new THREE.Color(1, 1, 1);
      }
      if (ext.diffuseTexture) {
        pending.push(
          parser.assignTexture(materialParams, 'map', ext.diffuseTexture, THREE.SRGBColorSpace),
        );
      }
      return Promise.all(pending);
    },
  };
}

export async function loadNormalizedCharacterAsset(
  url: string,
  buffer: ArrayBuffer,
  isSoftwareGl: boolean,
): Promise<LoadedCharacterAsset> {
  void url;
  const loader = new GLTFLoader();
  loader.register((parser) => createSpecularGlossinessPlugin(parser));
  const gltf = await loader.parseAsync(buffer, '');
  const { root, metadata } = normalizeLoadedCharacterGroup(gltf.scene, isSoftwareGl, 1.72);
  const clips = buildCharacterAnimationClips(metadata);

  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      geos.add(child.geometry);
      const list = Array.isArray(child.material) ? child.material : [child.material];
      list.forEach((m) => {
        if (!m) return;
        mats.add(m);
        Object.values(m).forEach((v) => {
          if (v && typeof v === 'object' && 'isTexture' in v) {
            texs.add(v as THREE.Texture);
          }
        });
      });
    }
  });

  return {
    prototypeRoot: root,
    metadata,
    clips,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
