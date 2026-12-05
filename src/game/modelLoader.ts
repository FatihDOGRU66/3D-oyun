import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  LoadedCharacterAsset,
  loadNormalizedCharacterAsset,
} from './characterAnimator';
import { CarModelId, CarVariant, CityBuilding } from './types';

export interface CarModelPreset {
  id: Exclude<CarModelId, 'custom_3d'>;
  name: string;
  subtitle: string;
  variant: CarVariant;
  defaultColorHex: string;
  defaultColorName: string;
  bundledGlbUrl?: string;
  recolorBodyMaterial?: boolean;
}

export const CAR_MODEL_PRESETS: readonly CarModelPreset[] = [
  {
    id: 'bmw_m5',
    name: '2018 BMW M5',
    subtitle: 'Gerçek 3D Model & Kokpit',
    variant: 'sedan',
    defaultColorHex: '#991b1b',
    defaultColorName: 'M5 Metalik Kırmızı',
    bundledGlbUrl: '/models/2018_bmw_m5.glb',
  },
  {
    id: 'npc_bmw_m4',
    name: 'BMW M4 Widebody',
    subtitle: 'Geniş Gövde NPC 3D Model',
    variant: 'coupe',
    defaultColorHex: '#073e3d',
    defaultColorName: 'M4 Yarış Yeşili',
    bundledGlbUrl: '/models/npc_bmw_m4.glb',
  },
  {
    id: 'npc_renault_megane',
    name: 'Renault Megane Sedan',
    subtitle: 'Şehir Sedanı NPC 3D Model',
    variant: 'sedan',
    defaultColorHex: '#334155',
    defaultColorName: 'Megane Füme Gri',
    bundledGlbUrl: '/models/npc_renault_megane.glb',
    recolorBodyMaterial: true,
  },
  {
    id: 'coupe_sport',
    name: 'Spor Coupe',
    subtitle: 'Dengeli Şehir & Drift',
    variant: 'coupe',
    defaultColorHex: '#c81422',
    defaultColorName: 'Yarış Kırmızısı',
  },
  {
    id: 'opel_mokka',
    name: 'Opel Mokka',
    subtitle: 'Yeşil Kompakt SUV',
    variant: 'suv',
    defaultColorHex: '#15803d',
    defaultColorName: 'Mokka Yeşili',
  },
  {
    id: 'mercedes_elegance',
    name: 'Mercedes Elegance',
    subtitle: 'Kırmızı Klasik Sedan',
    variant: 'sedan',
    defaultColorHex: '#b91c1c',
    defaultColorName: 'Elegance Kırmızısı',
  },
  {
    id: 'shadow_aventador',
    name: 'Neon Aventador',
    subtitle: 'Neon Süper Spor',
    variant: 'coupe',
    defaultColorHex: '#312e81',
    defaultColorName: 'Neon Gölge Moru',
  },
  {
    id: 'hyundai_ix35',
    name: 'Hyundai ix35',
    subtitle: 'Siyah Şehir SUV',
    variant: 'suv',
    defaultColorHex: '#111827',
    defaultColorName: 'Obsidyen Siyah',
  },
  {
    id: 'midnight_motorsport',
    name: 'Midnight Motorsport',
    subtitle: 'Geniş Gövde GT Yarış',
    variant: 'muscle',
    defaultColorHex: '#0f172a',
    defaultColorName: 'Gece Laciverti',
  },
];

export interface NpcCarModelSpec {
  id: string;
  label: string;
  url: string;
  recolorBodyMaterial?: boolean;
}

export const NPC_CAR_MODELS: readonly NpcCarModelSpec[] = [
  {
    id: 'npc_bmw_m4',
    label: 'BMW M4 Widebody',
    url: '/models/npc_bmw_m4.glb',
  },
  {
    id: 'npc_renault_megane',
    label: 'Renault Megane Sedan',
    url: '/models/npc_renault_megane.glb',
    recolorBodyMaterial: true,
  },
];

export const POLICE_CAR_MODEL_URL = '/models/police_dodge_charger.glb';

export const AIRLINER_PLANE_MODEL_URL = '/models/airplane_crj900_cityjet.glb';

export const BACKGROUND_BUILDINGS_MODEL_URL = '/models/background_buildings.glb';

export const ROAD_KIT_MODEL_URL = '/models/road_complete.glb';

export const PLAYER_CHARACTER_MODEL_URL = '/models/wong_character_rigged.glb';

export const FTH_BRIDGE_MODEL_URL = '/models/fth_bridge.glb';

export const MOSQUE_MODEL_URL = '/models/stylized_mosque.glb';

export const PRISON_MODEL_URL = '/models/low_poly_prison.glb';

export async function loadBundledPlayerCharacter(
  isSoftwareGl: boolean,
): Promise<LoadedCharacterAsset> {
  const rawCached = await fetchCachedModelBuffer(PLAYER_CHARACTER_MODEL_URL);
  const buffer = rawCached.slice(0);
  return loadNormalizedCharacterAsset(PLAYER_CHARACTER_MODEL_URL, buffer, isSoftwareGl);
}

export function cloneNormalizedNpcCar(
  prototypeGroup: THREE.Group,
  tintBodyHex?: number,
  tintedMaterialCache?: Map<string, THREE.Material>,
): THREE.Group {
  const clone = prototypeGroup.clone(true);
  if (tintBodyHex === undefined) {
    return clone;
  }

  clone.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.material) return;
    const applyTint = (mat: THREE.Material): THREE.Material => {
      if (
        mat instanceof THREE.MeshStandardMaterial &&
        /^body$/i.test(mat.name) &&
        !mat.map
      ) {
        const key = `${mat.uuid}|${tintBodyHex.toString(16)}`;
        let tinted = tintedMaterialCache?.get(key);
        if (!tinted) {
          const next = mat.clone();
          next.color.setHex(tintBodyHex);
          next.metalness = Math.max(next.metalness, 0.42);
          next.roughness = Math.min(next.roughness, 0.34);
          tintedMaterialCache?.set(key, next);
          tinted = next;
        }
        return tinted;
      }
      return mat;
    };

    if (Array.isArray(child.material)) {
      child.material = child.material.map(applyTint);
    } else {
      child.material = applyTint(child.material);
    }
  });

  return clone;
}

export function detectModelFormat(nameOrUrl: string): 'glb' | 'fbx' | 'zip' | 'unknown' {
  const clean = nameOrUrl.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.glb') || clean.endsWith('.gltf')) return 'glb';
  if (clean.endsWith('.fbx')) return 'fbx';
  if (clean.endsWith('.zip')) return 'zip';
  return 'unknown';
}

export function normalizeLoadedCarGroup(
  rawObject: THREE.Object3D,
  isSoftwareGl: boolean,
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(rawObject);
  rawObject.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rawObject);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Align longer horizontal axis along +Z (forward car direction)
  if (size.x > size.z * 1.15) {
    rawObject.rotation.y += Math.PI / 2;
    rawObject.updateMatrixWorld(true);
    box.setFromObject(rawObject);
    box.getSize(size);
    box.getCenter(center);
  }

  const maxHoriz = Math.max(size.x, size.z, 0.001);
  const targetLength = 4.65;
  const scaleFactor = targetLength / maxHoriz;
  rawObject.scale.multiplyScalar(scaleFactor);
  rawObject.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(rawObject);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  rawObject.position.x -= scaledCenter.x;
  rawObject.position.z -= scaledCenter.z;
  rawObject.position.y -= scaledBox.min.y;

  rawObject.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = !isSoftwareGl;
      child.receiveShadow = true;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (m && 'envMapIntensity' in m) {
          (m as THREE.MeshStandardMaterial).envMapIntensity = 0.85;
        }
      });
    }
  });

  return wrapper;
}

export function disposeObjectHierarchy(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m) return;
        for (const val of Object.values(m)) {
          if (val && typeof val === 'object' && 'isTexture' in val) {
            (val as THREE.Texture).dispose();
          }
        }
        m.dispose();
      });
    }
  });
}

export interface CustomCarGlassAdjustment {
  material: THREE.Material;
  originalOpacity: number;
  originalTransparent: boolean;
}

export interface CustomCarCockpitMeta {
  eyeLocal: THREE.Vector3;
  hasSteeringWheel: boolean;
  steeringWheelPivot: THREE.Group | null;
  steeringWheelName?: string;
  clippedMeshesInCockpit: THREE.Object3D[];
  glassAdjustments: CustomCarGlassAdjustment[];
}

function jacobiMinEigenvector3x3(m: number[]): THREE.Vector3 {
  // Symmetric 3x3 matrix [m00, m01, m02, m10, m11, m12, m20, m21, m22]
  const a = [...m];
  const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let iter = 0; iter < 18; iter++) {
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(a[1]);
    if (Math.abs(a[2]) > maxOff) {
      p = 0;
      q = 2;
      maxOff = Math.abs(a[2]);
    }
    if (Math.abs(a[5]) > maxOff) {
      p = 1;
      q = 2;
      maxOff = Math.abs(a[5]);
    }
    if (maxOff < 1e-8) break;

    const app = a[p * 3 + p];
    const aqq = a[q * 3 + q];
    const apq = a[p * 3 + q];
    const tau = (aqq - app) / (2 * apq);
    const t =
      tau >= 0
        ? 1 / (tau + Math.sqrt(1 + tau * tau))
        : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    a[p * 3 + p] = app - t * apq;
    a[q * 3 + q] = aqq + t * apq;
    a[p * 3 + q] = 0;
    a[q * 3 + p] = 0;

    for (let r = 0; r < 3; r++) {
      if (r !== p && r !== q) {
        const arp = a[r * 3 + p];
        const arq = a[r * 3 + q];
        a[r * 3 + p] = c * arp - s * arq;
        a[p * 3 + r] = a[r * 3 + p];
        a[r * 3 + q] = s * arp + c * arq;
        a[q * 3 + r] = a[r * 3 + q];
      }
      const vrp = v[r * 3 + p];
      const vrq = v[r * 3 + q];
      v[r * 3 + p] = c * vrp - s * vrq;
      v[r * 3 + q] = s * vrp + c * vrq;
    }
  }

  const eigVals = [a[0], a[4], a[8]];
  let minIdx = 0;
  let midIdx = 1;
  if (eigVals[1] < eigVals[minIdx]) minIdx = 1;
  if (eigVals[2] < eigVals[minIdx]) minIdx = 2;
  const sorted = [...eigVals].sort((x, y) => x - y);
  midIdx = eigVals.indexOf(sorted[1]);
  const axis = new THREE.Vector3(v[minIdx], v[3 + minIdx], v[6 + minIdx]).normalize();
  if (sorted[0] >= sorted[1] * 0.78 || Math.abs(axis.z) < 0.42 || midIdx < 0) {
    return new THREE.Vector3(0, -0.26, 0.965).normalize();
  }
  if (axis.z < 0) axis.negate();
  return axis;
}

export function analyzeAndOptimizeCustomCarCockpit(
  group: THREE.Group,
): CustomCarCockpitMeta {
  group.updateMatrixWorld(true);
  const carBox = new THREE.Box3().setFromObject(group);
  const carSize = new THREE.Vector3();
  carBox.getSize(carSize);
  const groupInv = group.matrixWorld.clone().invert();

  const strongRe =
    /steering[_\s-]*wheel|steer[_\s-]*wheel|direksiyon|simit|volant|lenkrad|volante/i;
  const secondaryRe =
    /\b(steering|steer)\b|cockpit.*wheel|interior.*wheel/i;
  const excludeWheelRe =
    /tire|tyre|rim|caliper|brake|disc|rotor|wheel[_\s-]*(fl|fr|rl|rr|f|r)|front[_\s-]*wheel|rear[_\s-]*wheel|axle|hub/i;

  let bestNode: THREE.Object3D | null = null;
  let bestScore = -1;
  let bestBox = new THREE.Box3();
  let bestCenter = new THREE.Vector3();

  const tempBox = new THREE.Box3();
  const tempSize = new THREE.Vector3();
  const tempCenter = new THREE.Vector3();

  group.traverse((node) => {
    if (node === group || !node.name) return;
    const isStrong = strongRe.test(node.name);
    const isSecondary = !isStrong && secondaryRe.test(node.name);
    if (!isStrong && !isSecondary) return;
    if (!isStrong && excludeWheelRe.test(node.name)) return;

    tempBox.setFromObject(node);
    if (tempBox.isEmpty()) return;
    tempBox.getSize(tempSize);
    tempBox.getCenter(tempCenter);
    // Transform center into group local space
    tempCenter.applyMatrix4(groupInv);

    const maxDim = Math.max(tempSize.x, tempSize.y, tempSize.z);
    if (maxDim < 0.14 || maxDim > 0.82) return;
    if (tempCenter.y < 0.25 || tempCenter.y > Math.max(1.5, carBox.max.y)) return;
    if (Math.abs(tempCenter.x) > 0.78) return;
    if (tempCenter.z < -1.1 || tempCenter.z > 1.25) return;

    const isColumnLike = /column|shaft|stalk|rack|housing|kolon|mil/i.test(node.name);
    const score =
      (isStrong ? 100 : 60) +
      (node instanceof THREE.Group || node.children.length > 0 ? 5 : 0) -
      (isColumnLike ? 35 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestNode = node;
      bestBox = tempBox.clone();
      bestCenter = tempCenter.clone();
    }
  });

  let steeringWheelPivot: THREE.Group | null = null;
  let steeringWheelName: string | undefined;

  if (bestNode && (bestNode as THREE.Object3D).parent) {
    const targetNode = bestNode as THREE.Object3D;
    const parent = targetNode.parent!;
    steeringWheelName = targetNode.name || 'SteeringWheel';

    // Sample vertices across the steering wheel subtree to infer exact thin column normal axis
    const pts: THREE.Vector3[] = [];
    const vert = new THREE.Vector3();
    targetNode.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        const posAttr = child.geometry.getAttribute('position');
        if (!posAttr || posAttr.count === 0) return;
        const step = Math.max(1, Math.floor(posAttr.count / 450));
        const toGroup = groupInv.clone().multiply(child.matrixWorld);
        for (let i = 0; i < posAttr.count; i += step) {
          vert.fromBufferAttribute(posAttr, i).applyMatrix4(toGroup);
          pts.push(vert.clone());
          if (pts.length >= 1200) break;
        }
      }
    });

    let axisGroup = new THREE.Vector3(0, -0.26, 0.965).normalize();
    if (pts.length >= 12) {
      let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
      for (const p of pts) {
        const dx = p.x - bestCenter.x;
        const dy = p.y - bestCenter.y;
        const dz = p.z - bestCenter.z;
        cxx += dx * dx;
        cxy += dx * dy;
        cxz += dx * dz;
        cyy += dy * dy;
        cyz += dy * dz;
        czz += dz * dz;
      }
      const invN = 1 / pts.length;
      axisGroup = jacobiMinEigenvector3x3([
        cxx * invN, cxy * invN, cxz * invN,
        cxy * invN, cyy * invN, cyz * invN,
        cxz * invN, cyz * invN, czz * invN,
      ]);
    }

    const wheelWorldCenter = new THREE.Vector3();
    bestBox.getCenter(wheelWorldCenter);

    const axisWorld = axisGroup.clone().transformDirection(group.matrixWorld).normalize();
    const parentInv = parent.matrixWorld.clone().invert();
    const axisInParent = axisWorld.clone().transformDirection(parentInv).normalize();
    const centerInParent = wheelWorldCenter.clone().applyMatrix4(parentInv);

    const steerMount = new THREE.Group();
    steerMount.name = 'OptimizedSteeringMount';
    steerMount.position.copy(centerInParent);
    steerMount.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axisInParent);

    const spinPivot = new THREE.Group();
    spinPivot.name = 'OptimizedSteeringSpinPivot';
    steerMount.add(spinPivot);
    parent.add(steerMount);
    group.updateMatrixWorld(true);
    spinPivot.attach(targetNode);
    group.updateMatrixWorld(true);

    steeringWheelPivot = spinPivot;
  }

  // Compute optimal first-person eye anchor inside custom cabin
  const eyeLocal = bestNode
    ? new THREE.Vector3(
        bestCenter.x,
        Math.min(carBox.max.y - 0.14, bestCenter.y + 0.19),
        bestCenter.z - 0.46,
      )
    : new THREE.Vector3(
        Math.min(0.4, Math.max(0.28, carSize.x * 0.19)),
        carBox.min.y + carSize.y * 0.76,
        carBox.min.z + carSize.z * 0.45,
      );

  // Detect any small interior headrest/seat meshes wrapping directly around the camera eye,
  // plus heavily tinted transparent windshield materials so the view out is crystal clear.
  const clippedMeshesInCockpit: THREE.Object3D[] = [];
  const glassAdjustments: CustomCarGlassAdjustment[] = [];
  const seenMats = new Set<THREE.Material>();
  const eyeProbeBox = new THREE.Box3(
    new THREE.Vector3(eyeLocal.x - 0.14, eyeLocal.y - 0.14, eyeLocal.z - 0.14),
    new THREE.Vector3(eyeLocal.x + 0.14, eyeLocal.y + 0.14, eyeLocal.z + 0.14),
  );
  const fullCarVol = Math.max(0.1, carSize.x * carSize.y * carSize.z);

  group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    let isSteerDescendant = false;
    if (steeringWheelPivot) {
      let cur: THREE.Object3D | null = child;
      while (cur) {
        if (cur === steeringWheelPivot) {
          isSteerDescendant = true;
          break;
        }
        cur = cur.parent;
      }
    }
    if (!isSteerDescendant) {
      tempBox.setFromObject(child);
      if (!tempBox.isEmpty()) {
        tempBox.min.applyMatrix4(groupInv);
        tempBox.max.applyMatrix4(groupInv);
        // Normalize min/max after transform
        const minV = tempBox.min.clone().min(tempBox.max);
        const maxV = tempBox.min.clone().max(tempBox.max);
        tempBox.set(minV, maxV);
        tempBox.getSize(tempSize);
        const meshVol = tempSize.x * tempSize.y * tempSize.z;
        const isInteriorSeatMesh =
          meshVol < fullCarVol * 0.25 &&
          (tempSize.x < 1.1 || /seat|head|chair|driver|koltuk/i.test(child.name));
        if (isInteriorSeatMesh && tempBox.intersectsBox(eyeProbeBox)) {
          clippedMeshesInCockpit.push(child);
        }
      }
    }

    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((m) => {
      if (!m || seenMats.has(m)) return;
      seenMats.add(m);
      const isNamedGlass = /glass|windshield|window|cam|vitre|glaze/i.test(
        `${child.name} ${m.name}`,
      );
      if ((m.transparent || isNamedGlass) && m.opacity > 0.4) {
        glassAdjustments.push({
          material: m,
          originalOpacity: m.opacity,
          originalTransparent: m.transparent,
        });
      }
    });
  });

  return {
    eyeLocal,
    hasSteeringWheel: Boolean(steeringWheelPivot),
    steeringWheelPivot,
    steeringWheelName,
    clippedMeshesInCockpit,
    glassAdjustments,
  };
}

export async function loadNormalizedExternalCarModelFromBuffer(
  buffer: ArrayBuffer,
  format: 'glb' | 'fbx',
  isSoftwareGl: boolean,
): Promise<{
  group: THREE.Group;
  rawBuffer: ArrayBuffer;
  cockpitMeta: CustomCarCockpitMeta;
  dispose: () => void;
}> {
  let loadedObject: THREE.Object3D;

  if (format === 'glb') {
    const gltfLoader = new GLTFLoader();
    const gltf = await gltfLoader.parseAsync(buffer, '');
    loadedObject = gltf.scene;
  } else {
    const fbxLoader = new FBXLoader();
    loadedObject = fbxLoader.parse(buffer, '');
  }

  const group = normalizeLoadedCarGroup(loadedObject, isSoftwareGl);
  const cockpitMeta = analyzeAndOptimizeCustomCarCockpit(group);
  return {
    group,
    rawBuffer: buffer,
    cockpitMeta,
    dispose: () => disposeObjectHierarchy(group),
  };
}

const bundledModelBufferCache = new Map<string, Promise<ArrayBuffer>>();

export function fetchCachedModelBuffer(url: string): Promise<ArrayBuffer> {
  const cached = bundledModelBufferCache.get(url);
  if (cached) return cached;
  const req = fetch(url).then(async (response) => {
    if (!response.ok) {
      if (response.status === 403) {
        throw new Error(
          'Bağlantı süresi dolmuş veya erişim reddedildi (HTTP 403). Güncel bir .glb/.fbx dosyası veya bağlantısı yükleyin.',
        );
      }
      throw new Error(`Model indirilemedi (HTTP ${response.status}).`);
    }
    return response.arrayBuffer();
  });
  bundledModelBufferCache.set(url, req);
  req.catch(() => {
    bundledModelBufferCache.delete(url);
  });
  return req;
}

export async function loadNormalizedExternalCarModel(
  url: string,
  format: 'glb' | 'fbx',
  isSoftwareGl: boolean,
): Promise<{
  group: THREE.Group;
  rawBuffer: ArrayBuffer;
  cockpitMeta: CustomCarCockpitMeta;
  dispose: () => void;
}> {
  const rawCached = await fetchCachedModelBuffer(url);
  const buffer = rawCached.slice(0);
  return loadNormalizedExternalCarModelFromBuffer(buffer, format, isSoftwareGl);
}

export function normalizeLoadedPlaneGroup(
  loadedObject: THREE.Object3D,
  groundOffset: number,
  targetLength: number,
  isSoftwareGl: boolean,
): THREE.Group {
  loadedObject.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(loadedObject);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const rawLength = Math.max(size.z, size.x, 0.01);
  const scale = targetLength / rawLength;

  const normalizedRoot = new THREE.Group();
  loadedObject.scale.multiplyScalar(scale);
  loadedObject.position.set(
    -center.x * scale,
    -box.min.y * scale - groundOffset,
    -center.z * scale,
  );
  loadedObject.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = !isSoftwareGl;
      child.receiveShadow = true;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (m) m.needsUpdate = true;
      });
    }
  });
  normalizedRoot.add(loadedObject);
  normalizedRoot.updateMatrixWorld(true);
  return normalizedRoot;
}

export async function loadNormalizedPlaneModel(
  url: string,
  groundOffset: number,
  targetLength: number,
  isSoftwareGl: boolean,
): Promise<{
  group: THREE.Group;
  dispose: () => void;
}> {
  const rawCached = await fetchCachedModelBuffer(url);
  const buffer = rawCached.slice(0);
  const gltfLoader = new GLTFLoader();
  const gltf = await gltfLoader.parseAsync(buffer, '');
  const group = normalizeLoadedPlaneGroup(
    gltf.scene,
    groundOffset,
    targetLength,
    isSoftwareGl,
  );
  return {
    group,
    dispose: () => disposeObjectHierarchy(group),
  };
}

export type BuildingPrototypeTier = 'tall' | 'mid' | 'low';

export interface NormalizedBuildingPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  isNightEmissiveFacade: boolean;
}

export interface NormalizedBuildingPrototype {
  name: string;
  tier: BuildingPrototypeTier;
  rawWidth: number;
  rawHeight: number;
  rawDepth: number;
  parts: NormalizedBuildingPart[];
}

export interface InstancedBuildingPlacement {
  building: CityBuilding;
  baseY: number;
  foundationY: number;
  yaw: number;
  slotIndex: number;
}

export interface LoadedInstancedBuildingsHandle {
  group: THREE.Group;
  instancedMeshes: THREE.InstancedMesh[];
  nightFacadeMaterials: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

export function extractBuildingPrototypes(
  rootScene: THREE.Object3D,
): {
  prototypes: NormalizedBuildingPrototype[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  nightFacadeMaterials: THREE.MeshStandardMaterial[];
} {
  rootScene.updateMatrixWorld(true);

  // Unwrap single-child GLTF wrapper containers down to the multi-building root
  let container: THREE.Object3D = rootScene;
  while (
    container.children.length === 1 &&
    !(container.children[0] instanceof THREE.Mesh)
  ) {
    container = container.children[0];
  }

  const candidateNodes =
    container.children.length > 0 ? container.children : [rootScene];

  const prototypes: NormalizedBuildingPrototype[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const nightFacadeMaterials: THREE.MeshStandardMaterial[] = [];
  const seenMaterials = new Set<THREE.Material>();
  const seenTextures = new Set<THREE.Texture>();

  const _protoInv = new THREE.Matrix4();
  const _relMatrix = new THREE.Matrix4();
  const _v = new THREE.Vector3();
  const _normScale = new THREE.Matrix4();
  const _normShift = new THREE.Matrix4();
  const _normMatrix = new THREE.Matrix4();
  const _bakeMatrix = new THREE.Matrix4();

  for (let nIdx = 0; nIdx < candidateNodes.length; nIdx++) {
    const protoNode = candidateNodes[nIdx];
    const protoMeshes: THREE.Mesh[] = [];
    protoNode.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        protoMeshes.push(child);
      }
    });
    if (protoMeshes.length === 0) continue;

    _protoInv.copy(protoNode.matrixWorld).invert();
    const localBox = new THREE.Box3();
    for (const mesh of protoMeshes) {
      _relMatrix.copy(_protoInv).multiply(mesh.matrixWorld);
      const posAttr = mesh.geometry.attributes.position;
      if (!posAttr) continue;
      for (let i = 0; i < posAttr.count; i++) {
        _v.fromBufferAttribute(posAttr, i).applyMatrix4(_relMatrix);
        localBox.expandByPoint(_v);
      }
    }

    if (localBox.isEmpty()) continue;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    localBox.getSize(size);
    localBox.getCenter(center);

    const rawWidth = Math.max(size.x, 0.01);
    const rawHeight = Math.max(size.y, 0.01);
    const rawDepth = Math.max(size.z, 0.01);
    if (size.x < 0.05 && size.z < 0.05) continue;

    // Normalize each prototype to X in [-0.5, 0.5], Y in [0, 1], Z in [-0.5, 0.5]
    _normShift.makeTranslation(-center.x, -localBox.min.y, -center.z);
    _normScale.makeScale(1 / rawWidth, 1 / rawHeight, 1 / rawDepth);
    _normMatrix.copy(_normScale).multiply(_normShift);

    const parts: NormalizedBuildingPart[] = [];
    for (const mesh of protoMeshes) {
      _relMatrix.copy(_protoInv).multiply(mesh.matrixWorld);
      _bakeMatrix.copy(_normMatrix).multiply(_relMatrix);

      const bakedGeo = mesh.geometry.clone();
      bakedGeo.applyMatrix4(_bakeMatrix);
      bakedGeo.computeBoundingBox();
      bakedGeo.computeBoundingSphere();
      geometries.push(bakedGeo);

      const rawMat = Array.isArray(mesh.material)
        ? mesh.material[0]
        : mesh.material;
      const mat =
        rawMat ??
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.78 });

      let isNightEmissiveFacade = false;
      if (!seenMaterials.has(mat)) {
        seenMaterials.add(mat);
        materials.push(mat);

        for (const val of Object.values(mat)) {
          if (
            val &&
            typeof val === 'object' &&
            'isTexture' in val &&
            !seenTextures.has(val as THREE.Texture)
          ) {
            seenTextures.add(val as THREE.Texture);
            textures.push(val as THREE.Texture);
          }
        }

        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.envMapIntensity = 0.65;
          const isFacadeName =
            /facade|night_|warehouse|material$/i.test(mat.name) &&
            !/concrete|rooftop|tile|empty|material\.001/i.test(mat.name);
          if (isFacadeName && mat.map && !mat.transparent) {
            mat.emissive.setHex(0xffffff);
            mat.emissiveMap = mat.map;
            mat.emissiveIntensity = 0.06;
            isNightEmissiveFacade = true;
            nightFacadeMaterials.push(mat);
          }
          mat.needsUpdate = true;
        }
      } else if (
        mat instanceof THREE.MeshStandardMaterial &&
        nightFacadeMaterials.includes(mat)
      ) {
        isNightEmissiveFacade = true;
      }

      parts.push({
        geometry: bakedGeo,
        material: mat,
        isNightEmissiveFacade,
      });
    }

    const aspect = rawHeight / Math.max(rawWidth, rawDepth);
    const lowerName = protoNode.name.toLowerCase();
    let tier: BuildingPrototypeTier;
    if (aspect >= 1.9 || /cylinder/.test(lowerName)) {
      tier = 'tall';
    } else if (
      aspect >= 0.7 ||
      (/building_1|building_3|building_7/.test(lowerName) &&
        !/small|city_block/.test(lowerName))
    ) {
      tier = 'mid';
    } else {
      tier = 'low';
    }

    prototypes.push({
      name: protoNode.name || `building_${nIdx}`,
      tier,
      rawWidth,
      rawHeight,
      rawDepth,
      parts,
    });
  }

  return {
    prototypes,
    geometries,
    materials,
    textures,
    nightFacadeMaterials,
  };
}

export function buildInstancedCityBuildingsFromPrototypes(
  prototypes: NormalizedBuildingPrototype[],
  placements: InstancedBuildingPlacement[],
  isSoftwareGl: boolean,
  ownedResources?: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
    nightFacadeMaterials: THREE.MeshStandardMaterial[];
  },
): LoadedInstancedBuildingsHandle {
  const group = new THREE.Group();
  if (prototypes.length === 0 || placements.length === 0) {
    return {
      group,
      instancedMeshes: [],
      nightFacadeMaterials: ownedResources?.nightFacadeMaterials ?? [],
      dispose: () => {},
    };
  }

  const tallPool = prototypes.filter(
    (p) => p.tier === 'tall' || /building_3_tall|building_1/i.test(p.name),
  );
  const midPool = prototypes.filter(
    (p) => !/city_block/i.test(p.name) && (p.tier === 'mid' || p.tier === 'low' || /building_5_cylinder/i.test(p.name)),
  );
  const lowPool = prototypes.filter(
    (p) =>
      p.tier === 'low' ||
      /building_8_small|building_1|building_2|building_4|city_block/i.test(p.name),
  );

  const safeTall = tallPool.length > 0 ? tallPool : prototypes;
  const safeMid = midPool.length > 0 ? midPool : prototypes;
  const safeLow = lowPool.length > 0 ? lowPool : prototypes;

  // Group placement transforms per prototype index
  const protoBuckets = prototypes.map(() => [] as InstancedBuildingPlacement[]);
  for (const item of placements) {
    const kind =
      item.building.kind ??
      (item.building.height >= 30
        ? 'skyscraper'
        : item.building.height < 12
          ? 'house'
          : 'apartment');
    const pool =
      kind === 'skyscraper'
        ? safeTall
        : kind === 'apartment'
          ? safeMid
          : safeLow;
    const picked = pool[item.slotIndex % pool.length];
    const protoIdx = prototypes.indexOf(picked);
    if (protoIdx >= 0) {
      protoBuckets[protoIdx].push(item);
    }
  }

  const instancedMeshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();

  prototypes.forEach((proto, pIdx) => {
    const items = protoBuckets[pIdx];
    if (items.length === 0) return;

    proto.parts.forEach((part) => {
      const inst = new THREE.InstancedMesh(
        part.geometry,
        part.material,
        items.length,
      );
      inst.castShadow = !isSoftwareGl && proto.tier !== 'low';
      inst.receiveShadow = true;

      items.forEach((item, idx) => {
        const b = item.building;
        const quarterTurns = Math.round(item.yaw / (Math.PI * 0.5));
        const swapAxes = Math.abs(quarterTurns) % 2 === 1;
        const sx = swapAxes ? b.depth : b.width;
        const sz = swapAxes ? b.width : b.depth;
        const totalH = Math.max(
          b.height,
          item.baseY + b.height - item.foundationY,
        );

        dummy.position.set(b.x, item.foundationY, b.z);
        dummy.rotation.set(0, item.yaw, 0);
        dummy.scale.set(sx, totalH, sz);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });

      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
      instancedMeshes.push(inst);
    });
  });

  return {
    group,
    instancedMeshes,
    nightFacadeMaterials: ownedResources?.nightFacadeMaterials ?? [],
    dispose: () => {
      instancedMeshes.forEach((m) => m.dispose());
      ownedResources?.geometries.forEach((g) => g.dispose());
      ownedResources?.materials.forEach((m) => m.dispose());
      ownedResources?.textures.forEach((t) => t.dispose());
    },
  };
}

export async function loadInstancedCityBuildings(
  url: string,
  placements: InstancedBuildingPlacement[],
  isSoftwareGl: boolean,
): Promise<LoadedInstancedBuildingsHandle> {
  const rawCached = await fetchCachedModelBuffer(url);
  const buffer = rawCached.slice(0);
  const gltfLoader = new GLTFLoader();
  const gltf = await gltfLoader.parseAsync(buffer, '');
  const extracted = extractBuildingPrototypes(gltf.scene);
  return buildInstancedCityBuildingsFromPrototypes(
    extracted.prototypes,
    placements,
    isSoftwareGl,
    {
      geometries: extracted.geometries,
      materials: extracted.materials,
      textures: extracted.textures,
      nightFacadeMaterials: extracted.nightFacadeMaterials,
    },
  );
}

export interface RoadKitPiece {
  name: string;
  geometry: THREE.BufferGeometry;
  rawWidth: number;
  rawDepth: number;
}

export interface ExtractedRoadKit {
  intersection: RoadKitPiece;
  straight: RoadKitPiece;
  material: THREE.Material;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

export interface RoadTilePlacementInput {
  x: number;
  y: number;
  z: number;
  rotY: number;
  pitch: number;
  roll: number;
  length: number;
}

export interface LoadedInstancedRoadsHandle {
  group: THREE.Group;
  instancedMeshes: THREE.InstancedMesh[];
  dispose: () => void;
}

export function extractRoadKitPrototypes(
  rootScene: THREE.Object3D,
  maxAnisotropy = 8,
): ExtractedRoadKit | null {
  rootScene.updateMatrixWorld(true);
  const candidates: {
    name: string;
    mesh: THREE.Mesh;
    size: THREE.Vector3;
    center: THREE.Vector3;
    minY: number;
  }[] = [];

  rootScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const pos = obj.geometry.attributes.position;
    if (!pos) return;
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      box.expandByPoint(v);
    }
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const parentName = obj.parent?.name || obj.name;
    candidates.push({
      name: parentName,
      mesh: obj,
      size,
      center,
      minY: box.min.y,
    });
  });

  if (candidates.length === 0) return null;

  const findPiece = (nameRegex: RegExp) =>
    candidates.find((c) => nameRegex.test(c.name) || nameRegex.test(c.mesh.name));

  // Plane006 = 4-way cross intersection, Plane002 = 1-cycle straight road tile matching Plane006 width
  const intersectionCand =
    findPiece(/plane006/i) ??
    candidates.find((c) => Math.abs(c.size.x - c.size.z) < 0.25 && c.size.x > 4.8) ??
    candidates[0];
  const straightCand =
    findPiece(/plane002/i) ??
    findPiece(/plane017/i) ??
    candidates.find((c) => c !== intersectionCand && c.size.x < 3.5) ??
    candidates[0];

  const bakePiece = (c: (typeof candidates)[number]): RoadKitPiece => {
    const rawH = Math.max(c.size.y, 0.002);
    const shiftMat = new THREE.Matrix4().makeTranslation(
      -c.center.x,
      -c.minY,
      -c.center.z,
    );
    const scaleYMat = new THREE.Matrix4().makeScale(1, 1 / rawH, 1);
    const bakeMat = new THREE.Matrix4()
      .copy(scaleYMat)
      .multiply(shiftMat)
      .multiply(c.mesh.matrixWorld);

    const geo = c.mesh.geometry.clone();
    geo.applyMatrix4(bakeMat);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    return {
      name: c.name,
      geometry: geo,
      rawWidth: Math.max(c.size.x, 0.05),
      rawDepth: Math.max(c.size.z, 0.05),
    };
  };

  const intersection = bakePiece(intersectionCand);
  const straight = bakePiece(straightCand);

  const rawMat = Array.isArray(intersectionCand.mesh.material)
    ? intersectionCand.mesh.material[0]
    : intersectionCand.mesh.material;
  const material =
    rawMat ?? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });

  const textures: THREE.Texture[] = [];
  if (material instanceof THREE.MeshStandardMaterial) {
    material.color.setHex(0xffffff);
    material.metalness = 0.06;
    material.roughness = 0.86;
    material.envMapIntensity = 0.16;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -2;
    material.polygonOffsetUnits = -2;
    if (material.map) {
      material.map.colorSpace = THREE.SRGBColorSpace;
      material.map.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
      material.map.needsUpdate = true;
      textures.push(material.map);
    }
    material.needsUpdate = true;
  }

  return {
    intersection,
    straight,
    material,
    geometries: [intersection.geometry, straight.geometry],
    materials: [material],
    textures,
  };
}

export function buildInstancedCityRoadsFromPrototypes(
  kit: ExtractedRoadKit,
  intersections: RoadTilePlacementInput[],
  straightSegments: RoadTilePlacementInput[],
  targetRoadWidth = 17.5,
): LoadedInstancedRoadsHandle {
  const group = new THREE.Group();
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();
  const roadScaleXZ = targetRoadWidth / Math.max(kit.straight.rawWidth, 0.1);
  const curbHeight = 0.12;

  if (intersections.length > 0) {
    const interInst = new THREE.InstancedMesh(
      kit.intersection.geometry,
      kit.material,
      intersections.length,
    );
    interInst.receiveShadow = true;
    intersections.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.pitch, p.rotY, p.roll, 'YXZ');
      dummy.scale.set(roadScaleXZ, curbHeight, roadScaleXZ);
      dummy.updateMatrix();
      interInst.setMatrixAt(idx, dummy.matrix);
    });
    interInst.instanceMatrix.needsUpdate = true;
    interInst.computeBoundingSphere();
    group.add(interInst);
    instancedMeshes.push(interInst);
  }

  if (straightSegments.length > 0) {
    const segInst = new THREE.InstancedMesh(
      kit.straight.geometry,
      kit.material,
      straightSegments.length,
    );
    segInst.receiveShadow = true;
    straightSegments.forEach((p, idx) => {
      const sz = Math.max(0.5, p.length / Math.max(kit.straight.rawDepth, 0.1));
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.pitch, p.rotY, p.roll, 'YXZ');
      dummy.scale.set(roadScaleXZ, curbHeight, sz);
      dummy.updateMatrix();
      segInst.setMatrixAt(idx, dummy.matrix);
    });
    segInst.instanceMatrix.needsUpdate = true;
    segInst.computeBoundingSphere();
    group.add(segInst);
    instancedMeshes.push(segInst);
  }

  return {
    group,
    instancedMeshes,
    dispose: () => {
      instancedMeshes.forEach((m) => m.dispose());
      kit.geometries.forEach((g) => g.dispose());
      kit.materials.forEach((m) => m.dispose());
      kit.textures.forEach((t) => t.dispose());
    },
  };
}

export async function loadInstancedCityRoads(
  url: string,
  intersections: RoadTilePlacementInput[],
  straightSegments: RoadTilePlacementInput[],
  maxAnisotropy = 8,
): Promise<LoadedInstancedRoadsHandle> {
  const rawCached = await fetchCachedModelBuffer(url);
  const buffer = rawCached.slice(0);
  const gltfLoader = new GLTFLoader();
  const gltf = await gltfLoader.parseAsync(buffer, '');
  const kit = extractRoadKitPrototypes(gltf.scene, maxAnisotropy);
  if (!kit) {
    throw new Error('Road kit GLB icerisinde yol parcasi bulunamadi.');
  }
  return buildInstancedCityRoadsFromPrototypes(
    kit,
    intersections,
    straightSegments,
  );
}

export function normalizeLoadedFthBridgeGroup(
  rawObject: THREE.Object3D,
  isSoftwareGl: boolean,
  maxAnisotropy = 8,
): THREE.Group {
  const SCALE_XZ = 0.52;
  const SCALE_Y = 0.74;
  const ORIGIN_X = 228.0;
  const ORIGIN_Y = 3.04;

  const wrapper = new THREE.Group();
  rawObject.updateMatrixWorld(true);

  const sourceMeshes: THREE.Mesh[] = [];
  rawObject.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      sourceMeshes.push(child);
    }
  });

  const normalVec = new THREE.Vector3();
  const seenMats = new Set<THREE.Material>();

  for (const srcMesh of sourceMeshes) {
    const geo = srcMesh.geometry.clone();
    geo.applyMatrix4(srcMesh.matrixWorld);

    const pos = geo.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        const rx = pos.getX(i);
        const ry = pos.getY(i);
        const rz = pos.getZ(i);
        pos.setXYZ(
          i,
          ORIGIN_X - rx * SCALE_XZ,
          ORIGIN_Y + ry * SCALE_Y,
          rz * SCALE_XZ,
        );
      }
      pos.needsUpdate = true;
    }

    // Reverse triangle winding because mirroring X flips handedness
    const idx = geo.index;
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        const b = idx.getX(i + 1);
        const c = idx.getX(i + 2);
        idx.setX(i + 1, c);
        idx.setX(i + 2, b);
      }
      idx.needsUpdate = true;
    }

    const norm = geo.attributes.normal;
    if (norm) {
      for (let i = 0; i < norm.count; i++) {
        normalVec
          .set(-norm.getX(i) / SCALE_XZ, norm.getY(i) / SCALE_Y, norm.getZ(i) / SCALE_XZ)
          .normalize();
        norm.setXYZ(i, normalVec.x, normalVec.y, normalVec.z);
      }
      norm.needsUpdate = true;
    } else {
      geo.computeVertexNormals();
    }

    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    const mats = Array.isArray(srcMesh.material)
      ? srcMesh.material
      : [srcMesh.material];
    mats.forEach((mat) => {
      if (!mat || seenMats.has(mat)) return;
      seenMats.add(mat);
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.side = THREE.DoubleSide;
        mat.metalness = 0.08;
        mat.roughness = 0.82;
        mat.envMapIntensity = 0.28;
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
          mat.map.needsUpdate = true;
        }
        mat.needsUpdate = true;
      }
    });

    const bakedMesh = new THREE.Mesh(geo, srcMesh.material);
    bakedMesh.name = srcMesh.name;
    bakedMesh.castShadow = !isSoftwareGl;
    bakedMesh.receiveShadow = true;
    wrapper.add(bakedMesh);
  }

  // Twin concrete seabed caisson footings beneath the single main cable-stayed tower (x=228, z=±5.6)
  const caissonGeo = new THREE.BoxGeometry(5.2, 6.8, 3.8);
  const caissonMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.9,
    metalness: 0.08,
  });
  for (const cz of [-5.6, 5.6]) {
    const caisson = new THREE.Mesh(caissonGeo, caissonMat);
    caisson.position.set(ORIGIN_X, 0.1, cz);
    caisson.receiveShadow = true;
    wrapper.add(caisson);
  }

  wrapper.updateMatrixWorld(true);
  return wrapper;
}

export async function loadNormalizedFthBridgeModel(
  url: string,
  isSoftwareGl: boolean,
  maxAnisotropy = 8,
): Promise<{
  group: THREE.Group;
  dispose: () => void;
}> {
  const rawCached = await fetchCachedModelBuffer(url);
  const buffer = rawCached.slice(0);
  const gltfLoader = new GLTFLoader();
  const gltf = await gltfLoader.parseAsync(buffer, '');
  const group = normalizeLoadedFthBridgeGroup(
    gltf.scene,
    isSoftwareGl,
    maxAnisotropy,
  );
  return {
    group,
    dispose: () => disposeObjectHierarchy(group),
  };
}

export function normalizeLoadedMosqueGroup(
  rawObject: THREE.Object3D,
  isSoftwareGl: boolean,
  maxAnisotropy = 8,
  targetWidth = 22,
): THREE.Group {
  rawObject.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawObject);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = targetWidth / Math.max(size.x, 0.01);
  const wrapper = new THREE.Group();
  rawObject.scale.multiplyScalar(scale);
  rawObject.position.set(
    -center.x * scale,
    -box.min.y * scale,
    -center.z * scale,
  );

  rawObject.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = !isSoftwareGl;
    child.receiveShadow = true;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((m) => {
      if (m instanceof THREE.MeshStandardMaterial) {
        m.transparent = false;
        m.depthWrite = true;
        m.opacity = 1;
        m.alphaTest = 0;
        m.side = THREE.DoubleSide;
        m.metalness = 0.08;
        m.roughness = 0.72;
        m.envMapIntensity = 0.4;
        if (m.emissiveMap || m.emissive.getHex() !== 0) {
          m.emissiveIntensity = Math.min(m.emissiveIntensity, 0.25);
        }
        if (m.map) {
          m.map.colorSpace = THREE.SRGBColorSpace;
          m.map.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
          m.map.needsUpdate = true;
        }
        m.needsUpdate = true;
      }
    });
  });

  wrapper.add(rawObject);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

export async function loadNormalizedMosqueModel(
  url: string,
  isSoftwareGl: boolean,
  maxAnisotropy = 8,
  targetWidth = 22,
): Promise<{
  group: THREE.Group;
  dispose: () => void;
}> {
  const rawCached = await fetchCachedModelBuffer(url);
  const buffer = rawCached.slice(0);
  const gltfLoader = new GLTFLoader();
  const gltf = await gltfLoader.parseAsync(buffer, '');
  const group = normalizeLoadedMosqueGroup(
    gltf.scene,
    isSoftwareGl,
    maxAnisotropy,
    targetWidth,
  );
  return {
    group,
    dispose: () => disposeObjectHierarchy(group),
  };
}

export interface NormalizedPrisonHandle {
  group: THREE.Group;
  setDigProgress: (progress: number) => void;
  hiddenFenceCount: number;
}

export function normalizeLoadedPrisonGroup(
  rawObject: THREE.Object3D,
  isSoftwareGl: boolean,
  maxAnisotropy = 8,
  scale = 180,
): NormalizedPrisonHandle {
  rawObject.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawObject);
  const wrapper = new THREE.Group();

  rawObject.scale.multiplyScalar(scale);
  rawObject.position.set(0, -box.min.y * scale, 0);

  let hiddenFenceCount = 0;
  rawObject.traverse((child) => {
    const cname = (child.name || '').toLowerCase();
    if (cname.includes('sm_large_fence26') || cname.includes('sm_small_fence8')) {
      child.visible = false;
      hiddenFenceCount += 1;
    }
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = !isSoftwareGl;
    child.receiveShadow = true;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((m) => {
      if (m instanceof THREE.MeshStandardMaterial) {
        m.side = THREE.DoubleSide;
        m.metalness = Math.min(m.metalness, 0.25);
        m.roughness = Math.max(m.roughness, 0.65);
        m.envMapIntensity = 0.35;
        if (m.map) {
          m.map.colorSpace = THREE.SRGBColorSpace;
          m.map.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
          m.map.needsUpdate = true;
        }
        m.needsUpdate = true;
      }
    });
  });

  wrapper.add(rawObject);

  // Breakable West escape wall replacing SM_Large_Fence26 / SM_Small_Fence8 at local (-16.6, 0, 5.6)
  const wallX = -16.6;
  const wallCenterZ = 5.6;
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.9,
    metalness: 0.05,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.85,
  });
  const crackMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.35,
    roughness: 0.95,
  });
  const markerMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.75,
    roughness: 0.4,
  });

  const pillarGeo = new THREE.BoxGeometry(1.15, 3.8, 0.55);
  const brickWallGeo = new THREE.BoxGeometry(0.95, 3.4, 4.1);
  const crackGeo = new THREE.BoxGeometry(1.06, 0.16, 1.5);
  const rubbleGeo = new THREE.DodecahedronGeometry(0.42, 0);

  const pillarN = new THREE.Mesh(pillarGeo, pillarMat);
  pillarN.position.set(wallX, 1.9, wallCenterZ - 2.35);
  const pillarS = new THREE.Mesh(pillarGeo, pillarMat);
  pillarS.position.set(wallX, 1.9, wallCenterZ + 2.35);

  const escapeBarrier = new THREE.Mesh(brickWallGeo, wallMat);
  escapeBarrier.position.set(wallX, 1.7, wallCenterZ);
  escapeBarrier.castShadow = !isSoftwareGl;
  escapeBarrier.receiveShadow = true;

  const markerBand = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.22, 1.1), markerMat);
  markerBand.position.set(wallX, 1.55, wallCenterZ);

  const cracks: THREE.Mesh[] = [];
  const crackOffsets: [number, number, number][] = [
    [1.45, 0.0, 0.42],
    [1.85, -0.75, -0.52],
    [1.15, 0.8, -0.35],
  ];
  crackOffsets.forEach(([cy, cz, rx]) => {
    const c = new THREE.Mesh(crackGeo, crackMat);
    c.position.set(wallX, cy, wallCenterZ + cz);
    c.rotation.x = rx;
    c.visible = false;
    cracks.push(c);
    wrapper.add(c);
  });

  const rubblePieces: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const rb = new THREE.Mesh(rubbleGeo, pillarMat);
    rb.position.set(
      wallX + (i % 2 === 0 ? -0.9 : 0.9),
      0.26,
      wallCenterZ + (i < 3 ? -1.8 - i * 0.25 : 1.5 + (i - 3) * 0.25),
    );
    rb.scale.set(1.1, 0.65, 1.0);
    rb.visible = false;
    rubblePieces.push(rb);
    wrapper.add(rb);
  }

  wrapper.add(pillarN, pillarS, escapeBarrier, markerBand);
  wrapper.updateMatrixWorld(true);

  const setDigProgress = (progress: number) => {
    const p = Math.max(0, Math.min(1, progress));
    const breached = p >= 1;
    escapeBarrier.visible = !breached;
    markerBand.visible = !breached;
    if (!breached) {
      const shrink = 1 - p * 0.22;
      escapeBarrier.scale.set(1, shrink, 1);
      escapeBarrier.position.y = 1.7 * shrink;
      wallMat.color.setHex(p > 0.5 ? 0x475569 : 0x64748b);
    }
    cracks.forEach((c, idx) => {
      c.visible = !breached && p >= 0.12 + idx * 0.24;
    });
    rubblePieces.forEach((rb, idx) => {
      rb.visible = p >= 0.35 + idx * 0.1 || breached;
    });
  };
  setDigProgress(0);

  return {
    group: wrapper,
    setDigProgress,
    hiddenFenceCount,
  };
}

export async function loadNormalizedPrisonModel(
  url: string,
  isSoftwareGl: boolean,
  maxAnisotropy = 8,
  scale = 180,
): Promise<{
  group: THREE.Group;
  setDigProgress: (progress: number) => void;
  dispose: () => void;
}> {
  const rawCached = await fetchCachedModelBuffer(url);
  const buffer = rawCached.slice(0);
  const gltfLoader = new GLTFLoader();
  const gltf = await gltfLoader.parseAsync(buffer, '');
  const { group, setDigProgress } = normalizeLoadedPrisonGroup(
    gltf.scene,
    isSoftwareGl,
    maxAnisotropy,
    scale,
  );
  return {
    group,
    setDigProgress,
    dispose: () => disposeObjectHierarchy(group),
  };
}

const _mapRaycaster = new THREE.Raycaster();
const _mapRayOrigin = new THREE.Vector3();
const _mapRayDir = new THREE.Vector3(0, -1, 0);
const _mapNormal = new THREE.Vector3();
const _mapNormalMatrix = new THREE.Matrix3();
const _mapHits: THREE.Intersection[] = [];
const _candidateMeshes: THREE.Object3D[] = [];
const _wallRayDir = new THREE.Vector3();
const _wallNormal = new THREE.Vector3();
const _wallCandidates: THREE.Object3D[] = [];
const _wallBoxSize = new THREE.Vector3();
const _wallBoxCenter = new THREE.Vector3();

const WALL_PROBE_ANGLES = [
  0,
  Math.PI * 0.25,
  Math.PI * 0.5,
  Math.PI * 0.75,
  Math.PI,
  Math.PI * 1.25,
  Math.PI * 1.5,
  Math.PI * 1.75,
];

const CLEARANCE_PROBE_ANGLES = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];

export interface MeshBoundEntry {
  mesh: THREE.Mesh;
  box: THREE.Box3;
}

export interface MapSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface MapSurfaceAnalysis {
  spawnSpot: MapSpot;
  spots: MapSpot[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface NormalizedMapResult {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  meshBounds: MeshBoundEntry[];
  analysis: MapSurfaceAnalysis;
  baseSpan: number;
  minY: number;
  maxY: number;
}

export function computeMeshBounds(meshes: readonly THREE.Mesh[]): MeshBoundEntry[] {
  const out: MeshBoundEntry[] = [];
  for (let i = 0; i < meshes.length; i++) {
    const mesh = meshes[i];
    mesh.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(mesh);
    if (!box.isEmpty()) {
      out.push({ mesh, box });
    }
  }
  return out;
}

export function normalizeLoadedMapGroup(
  rawObject: THREE.Object3D,
  _isSoftwareGl: boolean,
): NormalizedMapResult {
  const wrapper = new THREE.Group();
  wrapper.add(rawObject);
  rawObject.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(rawObject);
  const size = new THREE.Vector3();
  box.getSize(size);

  const maxHoriz = Math.max(size.x, size.z, 0.001);
  // Normalize miniature or centimeter-unit maps into a comfortable ~650m open-world span
  const targetSpan = 650;
  const scaleFactor =
    maxHoriz < 120 || maxHoriz > 1600 ? targetSpan / maxHoriz : 1;
  if (scaleFactor !== 1) {
    rawObject.scale.multiplyScalar(scaleFactor);
    rawObject.updateMatrixWorld(true);
  }

  const scaledBox = new THREE.Box3().setFromObject(rawObject);
  const scaledCenter = new THREE.Vector3();
  const scaledSize = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  scaledBox.getSize(scaledSize);

  rawObject.position.x -= scaledCenter.x;
  rawObject.position.z -= scaledCenter.z;
  rawObject.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  rawObject.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = false;
      child.receiveShadow = true;
      meshes.push(child);
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (m && 'envMapIntensity' in m) {
          (m as THREE.MeshStandardMaterial).envMapIntensity = 0.75;
        }
      });
    }
  });

  // Sample upward-facing ground surfaces near map center to align street level to y = 0
  const postBox = new THREE.Box3().setFromObject(rawObject);
  const sampleYs: number[] = [];
  const sampleStep = Math.max(8, Math.min(35, Math.min(scaledSize.x, scaledSize.z) * 0.08));
  for (let gx = -2; gx <= 2; gx++) {
    for (let gz = -2; gz <= 2; gz++) {
      _mapRayOrigin.set(gx * sampleStep, postBox.max.y + 10, gz * sampleStep);
      _mapRaycaster.set(_mapRayOrigin, _mapRayDir);
      _mapRaycaster.far = scaledSize.y + 30;
      _mapHits.length = 0;
      _mapRaycaster.intersectObjects(meshes, false, _mapHits);
      for (let h = 0; h < _mapHits.length; h++) {
        const hit = _mapHits[h];
        if (hit.face) {
          _mapNormalMatrix.getNormalMatrix(hit.object.matrixWorld);
          _mapNormal.copy(hit.face.normal).applyMatrix3(_mapNormalMatrix).normalize();
          if (_mapNormal.y < 0.5) continue;
        }
        sampleYs.push(hit.point.y);
      }
    }
  }

  let groundRefY = postBox.min.y;
  if (sampleYs.length > 0) {
    sampleYs.sort((a, b) => a - b);
    const pctIdx = Math.min(sampleYs.length - 1, Math.floor(sampleYs.length * 0.2));
    groundRefY = sampleYs[pctIdx];
  }

  rawObject.position.y -= groundRefY;
  wrapper.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(wrapper);
  const meshBounds = computeMeshBounds(meshes);
  const analysis = analyzeMapDrivableSpots(meshes, meshBounds);
  return {
    group: wrapper,
    meshes,
    meshBounds,
    analysis,
    baseSpan: Math.max(scaledSize.x, scaledSize.z, 1),
    minY: Number.isFinite(finalBox.min.y) ? finalBox.min.y : 0,
    maxY: Number.isFinite(finalBox.max.y) ? finalBox.max.y : 50,
  };
}

export function sampleMeshGroundY(
  meshes: readonly THREE.Object3D[],
  x: number,
  z: number,
  refY = 0,
  fallbackY = 0,
  bounds?: readonly MeshBoundEntry[],
): number {
  if (meshes.length === 0) return fallbackY;

  let targets: THREE.Object3D[];
  if (bounds && bounds.length > 0) {
    _candidateMeshes.length = 0;
    for (let i = 0; i < bounds.length; i++) {
      const b = bounds[i].box;
      if (
        x >= b.min.x - 0.1 &&
        x <= b.max.x + 0.1 &&
        z >= b.min.z - 0.1 &&
        z <= b.max.z + 0.1
      ) {
        _candidateMeshes.push(bounds[i].mesh);
      }
    }
    if (_candidateMeshes.length === 0) return fallbackY;
    targets = _candidateMeshes;
  } else {
    targets = meshes as THREE.Object3D[];
  }

  _mapRayOrigin.set(x, refY + 5.5, z);
  _mapRaycaster.set(_mapRayOrigin, _mapRayDir);
  _mapRaycaster.far = 180;
  _mapHits.length = 0;
  _mapRaycaster.intersectObjects(targets, false, _mapHits);

  for (let i = 0; i < _mapHits.length; i++) {
    const hit = _mapHits[i];
    if (hit.face) {
      _mapNormalMatrix.getNormalMatrix(hit.object.matrixWorld);
      _mapNormal.copy(hit.face.normal).applyMatrix3(_mapNormalMatrix).normalize();
      if (_mapNormal.y < 0.45) continue;
    }
    return hit.point.y;
  }

  return fallbackY;
}

export function resolveMeshWallCollision(
  bounds: readonly MeshBoundEntry[],
  x: number,
  z: number,
  y: number,
  vx: number,
  vz: number,
  radius: number,
): {
  x: number;
  z: number;
  vx: number;
  vz: number;
  collided: boolean;
  impactSpeed: number;
} {
  if (bounds.length === 0) {
    return { x, z, vx, vz, collided: false, impactSpeed: 0 };
  }

  const probeY = y + 0.9;
  const pad = radius + 0.45;
  _wallCandidates.length = 0;
  for (let i = 0; i < bounds.length; i++) {
    const b = bounds[i].box;
    if (
      b.max.y >= y + 0.4 &&
      b.min.y <= y + 2.5 &&
      x + pad >= b.min.x &&
      x - pad <= b.max.x &&
      z + pad >= b.min.z &&
      z - pad <= b.max.z
    ) {
      _wallCandidates.push(bounds[i].mesh);
    }
  }

  if (_wallCandidates.length === 0) {
    return { x, z, vx, vz, collided: false, impactSpeed: 0 };
  }

  let curX = x;
  let curZ = z;
  let curVx = vx;
  let curVz = vz;
  let collided = false;
  let impactSpeed = 0;

  for (let pass = 0; pass < 2; pass++) {
    let bestPen = 0;
    let bestNx = 0;
    let bestNz = 0;

    _mapRayOrigin.set(curX, probeY, curZ);
    _mapRaycaster.far = radius + 0.25;

    for (let a = 0; a < WALL_PROBE_ANGLES.length; a++) {
      const ang = WALL_PROBE_ANGLES[a];
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);
      _wallRayDir.set(dx, 0, dz);
      _mapRaycaster.set(_mapRayOrigin, _wallRayDir);
      _mapHits.length = 0;
      _mapRaycaster.intersectObjects(_wallCandidates, false, _mapHits);

      for (let h = 0; h < _mapHits.length; h++) {
        const hit = _mapHits[h];
        if (hit.distance >= radius) break;
        let nx = -dx;
        let nz = -dz;
        if (hit.face) {
          _mapNormalMatrix.getNormalMatrix(hit.object.matrixWorld);
          _wallNormal.copy(hit.face.normal).applyMatrix3(_mapNormalMatrix).normalize();
          // Skip ramps / floors / ceilings — only collide with vertical walls
          if (Math.abs(_wallNormal.y) >= 0.45) continue;
          const hLen = Math.hypot(_wallNormal.x, _wallNormal.z);
          if (hLen > 0.1) {
            let fnx = _wallNormal.x / hLen;
            let fnz = _wallNormal.z / hLen;
            // Ensure normal points back toward player origin
            if (fnx * dx + fnz * dz > 0) {
              fnx = -fnx;
              fnz = -fnz;
            }
            nx = fnx;
            nz = fnz;
          }
        }
        const pen = radius - hit.distance;
        if (pen > bestPen) {
          bestPen = pen;
          bestNx = nx;
          bestNz = nz;
        }
        break;
      }
    }

    if (bestPen <= 0.001) break;

    curX += bestNx * (bestPen + 0.02);
    curZ += bestNz * (bestPen + 0.02);
    const vn = curVx * bestNx + curVz * bestNz;
    if (vn < 0) {
      impactSpeed = Math.max(impactSpeed, -vn);
      const bounce = 0.34;
      curVx -= (1 + bounce) * vn * bestNx;
      curVz -= (1 + bounce) * vn * bestNz;
      curVx *= 0.78;
      curVz *= 0.78;
    }
    collided = true;
  }

  return {
    x: curX,
    z: curZ,
    vx: curVx,
    vz: curVz,
    collided,
    impactSpeed,
  };
}

export function analyzeMapDrivableSpots(
  meshes: readonly THREE.Mesh[],
  bounds: readonly MeshBoundEntry[],
): MapSurfaceAnalysis {
  if (meshes.length === 0 || bounds.length === 0) {
    const origin: MapSpot = { x: 0, y: 0, z: 0, yaw: 0 };
    return {
      spawnSpot: origin,
      spots: [],
      minX: -120,
      maxX: 120,
      minZ: -120,
      maxZ: 120,
    };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < bounds.length; i++) {
    const b = bounds[i].box;
    minX = Math.min(minX, b.min.x);
    maxX = Math.max(maxX, b.max.x);
    minY = Math.min(minY, b.min.y);
    maxY = Math.max(maxY, b.max.y);
    minZ = Math.min(minZ, b.min.z);
    maxZ = Math.max(maxZ, b.max.z);
  }

  const spanX = Math.max(20, maxX - minX);
  const spanZ = Math.max(20, maxZ - minZ);
  const span = Math.max(spanX, spanZ);

  const gridCount = 13;
  const rawSamples: { x: number; y: number; z: number }[] = [];

  const testPoint = (sx: number, sz: number) => {
    _candidateMeshes.length = 0;
    for (let i = 0; i < bounds.length; i++) {
      const b = bounds[i].box;
      if (sx >= b.min.x && sx <= b.max.x && sz >= b.min.z && sz <= b.max.z) {
        _candidateMeshes.push(bounds[i].mesh);
      }
    }
    if (_candidateMeshes.length === 0) return;

    _mapRayOrigin.set(sx, maxY + 12, sz);
    _mapRaycaster.set(_mapRayOrigin, _mapRayDir);
    _mapRaycaster.far = maxY - minY + 30;
    _mapHits.length = 0;
    _mapRaycaster.intersectObjects(_candidateMeshes, false, _mapHits);
    if (_mapHits.length === 0) return;

    // Only accept top-most exposed upward surface (no building roof above)
    const topHit = _mapHits[0];
    if (topHit.face) {
      _mapNormalMatrix.getNormalMatrix(topHit.object.matrixWorld);
      _mapNormal.copy(topHit.face.normal).applyMatrix3(_mapNormalMatrix).normalize();
      if (_mapNormal.y < 0.65) return;
    }
    rawSamples.push({ x: sx, y: topHit.point.y, z: sz });
  };

  testPoint(0, 0);
  const marginX = spanX * 0.08;
  const marginZ = spanZ * 0.08;
  for (let gx = 0; gx < gridCount; gx++) {
    const sx = minX + marginX + ((spanX - marginX * 2) * gx) / (gridCount - 1);
    for (let gz = 0; gz < gridCount; gz++) {
      const sz = minZ + marginZ + ((spanZ - marginZ * 2) * gz) / (gridCount - 1);
      testPoint(sx, sz);
    }
  }

  if (rawSamples.length === 0) {
    const fallbackY = sampleMeshGroundY(meshes, 0, 0, 2, 0, bounds);
    return {
      spawnSpot: { x: 0, y: fallbackY, z: 0, yaw: 0 },
      spots: [],
      minX,
      maxX,
      minZ,
      maxZ,
    };
  }

  const sortedYs = rawSamples.map((s) => s.y).sort((a, b) => a - b);
  const streetBaseY = sortedYs[Math.min(sortedYs.length - 1, Math.floor(sortedYs.length * 0.18))];
  const maxAllowedAboveStreet = Math.max(4.5, Math.min(10, (maxY - minY) * 0.18));

  const openSpots: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < rawSamples.length; i++) {
    const s = rawSamples[i];
    if (s.y > streetBaseY + maxAllowedAboveStreet || s.y < streetBaseY - 5.0) {
      continue;
    }

    // Confirm no horizontal building wall is within 2.6m of this point
    _wallCandidates.length = 0;
    for (let m = 0; m < bounds.length; m++) {
      const b = bounds[m].box;
      b.getSize(_wallBoxSize);
      b.getCenter(_wallBoxCenter);
      if (
        b.max.y >= s.y + 0.45 &&
        b.min.y <= s.y + 2.5 &&
        s.x + 3.0 >= b.min.x &&
        s.x - 3.0 <= b.max.x &&
        s.z + 3.0 >= b.min.z &&
        s.z - 3.0 <= b.max.z
      ) {
        _wallCandidates.push(bounds[m].mesh);
      }
    }

    let blocked = false;
    if (_wallCandidates.length > 0) {
      _mapRayOrigin.set(s.x, s.y + 0.95, s.z);
      _mapRaycaster.far = 2.6;
      for (let a = 0; a < CLEARANCE_PROBE_ANGLES.length; a++) {
        const ang = CLEARANCE_PROBE_ANGLES[a];
        _wallRayDir.set(Math.sin(ang), 0, Math.cos(ang));
        _mapRaycaster.set(_mapRayOrigin, _wallRayDir);
        _mapHits.length = 0;
        _mapRaycaster.intersectObjects(_wallCandidates, false, _mapHits);
        for (let h = 0; h < _mapHits.length; h++) {
          const hit = _mapHits[h];
          if (hit.face) {
            _mapNormalMatrix.getNormalMatrix(hit.object.matrixWorld);
            _wallNormal.copy(hit.face.normal).applyMatrix3(_mapNormalMatrix).normalize();
            if (Math.abs(_wallNormal.y) >= 0.45) continue;
          }
          blocked = true;
          break;
        }
        if (blocked) break;
      }
    }

    if (!blocked) {
      openSpots.push(s);
    }
  }

  const candidatePool = openSpots.length > 0 ? openSpots : rawSamples;
  // Nearest clear spot to map center (0, 0)
  let spawnRaw = candidatePool[0];
  let bestOriginDist = Infinity;
  for (let i = 0; i < candidatePool.length; i++) {
    const d = Math.hypot(candidatePool[i].x, candidatePool[i].z);
    if (d < bestOriginDist) {
      bestOriginDist = d;
      spawnRaw = candidatePool[i];
    }
  }

  // Pick up to 12 well-spaced loop spots across open drivable zones for Checkpoints & Police
  const minSpotSpacing = Math.max(18, Math.min(85, span * 0.14));
  const picked: { x: number; y: number; z: number }[] = [];
  for (let pass = 0; pass < 2 && picked.length < 8; pass++) {
    const reqDist = pass === 0 ? minSpotSpacing : minSpotSpacing * 0.48;
    for (let i = 0; i < candidatePool.length && picked.length < 12; i++) {
      const c = candidatePool[i];
      if (Math.hypot(c.x - spawnRaw.x, c.z - spawnRaw.z) < Math.min(18, reqDist * 0.7)) {
        continue;
      }
      let farEnough = true;
      for (let j = 0; j < picked.length; j++) {
        if (Math.hypot(c.x - picked[j].x, c.z - picked[j].z) < reqDist) {
          farEnough = false;
          break;
        }
      }
      if (farEnough) picked.push(c);
    }
  }

  // Order picked spots radially around center for natural racing circuit flow
  picked.sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
  const spots: MapSpot[] = picked.map((p, idx) => {
    const next = picked[(idx + 1) % Math.max(1, picked.length)] ?? p;
    const yaw =
      picked.length > 1
        ? Math.atan2(next.x - p.x, next.z - p.z)
        : Math.atan2(-p.x, -p.z);
    return { x: p.x, y: p.y, z: p.z, yaw };
  });

  const spawnYaw =
    spots.length > 0
      ? Math.atan2(spots[0].x - spawnRaw.x, spots[0].z - spawnRaw.z)
      : 0;

  return {
    spawnSpot: { x: spawnRaw.x, y: spawnRaw.y, z: spawnRaw.z, yaw: spawnYaw },
    spots,
    minX,
    maxX,
    minZ,
    maxZ,
  };
}

export interface LoadedExternalMapHandle {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  meshBounds: MeshBoundEntry[];
  analysis: MapSurfaceAnalysis;
  baseSpan: number;
  minY: number;
  maxY: number;
  rawBuffer?: ArrayBuffer;
  dispose: () => void;
}

export async function loadNormalizedExternalMapModelFromBuffer(
  buffer: ArrayBuffer,
  format: 'glb' | 'fbx',
  isSoftwareGl: boolean,
): Promise<LoadedExternalMapHandle> {
  let loadedObject: THREE.Object3D;

  if (format === 'glb') {
    const gltfLoader = new GLTFLoader();
    const gltf = await gltfLoader.parseAsync(buffer, '');
    loadedObject = gltf.scene;
  } else {
    const fbxLoader = new FBXLoader();
    loadedObject = fbxLoader.parse(buffer, '');
  }

  const normalized = normalizeLoadedMapGroup(loadedObject, isSoftwareGl);
  return {
    ...normalized,
    rawBuffer: buffer,
    dispose: () => disposeObjectHierarchy(normalized.group),
  };
}

export async function loadNormalizedExternalMapModel(
  url: string,
  format: 'glb' | 'fbx',
  isSoftwareGl: boolean,
): Promise<LoadedExternalMapHandle> {
  const response = await fetch(url);
  if (!response.ok) {
    if (response.status === 403) {
      throw new Error(
        'Bağlantı süresi dolmuş veya erişim reddedildi (HTTP 403). İndirdiğiniz .glb/.fbx harita dosyasını doğrudan seçin veya güncel bağlantı girin.',
      );
    }
    throw new Error(`Harita indirilemedi (HTTP ${response.status}).`);
  }

  const buffer = await response.arrayBuffer();
  return loadNormalizedExternalMapModelFromBuffer(buffer, format, isSoftwareGl);
}
