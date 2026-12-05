import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  cloneNormalizedCharacterAsset,
  LoadedCharacterAsset,
} from './characterAnimator';
import {
  AIRLINER_PLANE_MODEL_URL,
  analyzeAndOptimizeCustomCarCockpit,
  analyzeMapDrivableSpots,
  BACKGROUND_BUILDINGS_MODEL_URL,
  CAR_MODEL_PRESETS,
  cloneNormalizedNpcCar,
  computeMeshBounds,
  FTH_BRIDGE_MODEL_URL,
  InstancedBuildingPlacement,
  LoadedExternalMapHandle,
  loadBundledPlayerCharacter,
  loadInstancedCityBuildings,
  loadInstancedCityRoads,
  loadNormalizedExternalCarModel,
  loadNormalizedExternalCarModelFromBuffer,
  loadNormalizedExternalMapModel,
  loadNormalizedExternalMapModelFromBuffer,
  loadNormalizedFthBridgeModel,
  loadNormalizedMosqueModel,
  loadNormalizedPlaneModel,
  loadNormalizedPrisonModel,
  MapSurfaceAnalysis,
  MOSQUE_MODEL_URL,
  NPC_CAR_MODELS,
  POLICE_CAR_MODEL_URL,
  PRISON_MODEL_URL,
  resolveMeshWallCollision,
  ROAD_KIT_MODEL_URL,
  sampleMeshGroundY,
} from './modelLoader';
import { PLANE_SPECS } from './physics';
import { createBuildingFacadeTexture } from './textures';
import {
  BoatState,
  CameraMode,
  CarModelId,
  CharacterState,
  ControlMode,
  DayNightInfo,
  PedestrianAgent,
  PlaneState,
  PoliceCarState,
  RemotePlayerState,
  RimStyle,
  TrafficAgent,
  VehicleCustomization,
  VehicleState,
} from './types';
import { interpolateRemotePose, resolveSafeAssetUrl } from './multiplayer';
import {
  buildBoatMesh,
  buildCarMesh,
  buildCharacterMesh,
  buildPlaneMesh,
  buildPoliceCarMesh,
  CharacterVisualRig,
  PlaneVisualRig,
  PoliceVisualRig,
  VehicleVisualRig,
} from './vehicleMesh';
import {
  CHECKPOINT_GATES,
  CITY_BUILDINGS,
  ENTERABLE_PLACES,
  groundHeightAt,
  PRISON_COMPOUND,
} from './worldData';
import {
  buildWorldStructures,
  computeCityRoadNetworkLayout,
} from './worldStructures';

export function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
  kind: 'smoke' | 'fire' | 'wake' | 'blood' | 'rubble';
}

const PARTICLE_POOL_SIZE = 192;

const _camDesired = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _cockpitUp = new THREE.Vector3(0, 1, 0);
const _worldUp = new THREE.Vector3(0, 1, 0);
const _cockpitQuat = new THREE.Quaternion();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _skyDay = new THREE.Color(0x5fa8f5);
const _skyDusk = new THREE.Color(0xd97736);
const _skyNight = new THREE.Color(0x0b1222);

export interface CustomMapLoadResult {
  minY: number;
  maxY: number;
  groundYAtOrigin: number;
  analysis: MapSurfaceAnalysis;
  rawBuffer?: ArrayBuffer;
}

export interface CitySceneHandle {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  isSoftwareGl: boolean;
  syncCustomization: (custom: VehicleCustomization) => void;
  loadCustomCarModel: (
    url: string,
    format: 'glb' | 'fbx',
  ) => Promise<{ rawBuffer?: ArrayBuffer }>;
  loadCustomCarFromBuffer: (
    buffer: ArrayBuffer,
    format: 'glb' | 'fbx',
  ) => Promise<{ rawBuffer: ArrayBuffer }>;
  loadCustomMapModel: (
    url: string,
    format: 'glb' | 'fbx',
    scaleMultiplier?: number,
  ) => Promise<CustomMapLoadResult>;
  loadCustomMapFromBuffer: (
    buffer: ArrayBuffer,
    format: 'glb' | 'fbx',
    scaleMultiplier?: number,
  ) => Promise<CustomMapLoadResult>;
  setCustomMapScale: (scaleMultiplier: number) => {
    groundYAtOrigin: number;
    analysis: MapSurfaceAnalysis | null;
  };
  clearCustomMapModel: () => void;
  hasCustomMap: () => boolean;
  getCustomMapAnalysis: () => MapSurfaceAnalysis | null;
  setCustomGatePositions: (
    gates?: readonly { x: number; y?: number; z: number; rotationY: number }[],
  ) => void;
  sampleGroundHeight: (x: number, z: number, refY?: number) => number;
  resolveCustomWallCollision: (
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
  updateScene: (params: {
    cars: VehicleState[];
    activeCarIdx: number;
    character: CharacterState;
    boat: BoatState;
    planes: PlaneState[];
    activePlaneIdx: number;
    traffic: TrafficAgent[];
    policeCars: PoliceCarState[];
    pedestrians: PedestrianAgent[];
    remotePlayers?: RemotePlayerState[];
    controlMode: ControlMode;
    cameraMode: CameraMode;
    activeCheckpointIdx: number;
    isTitleMode: boolean;
    dayNight: DayNightInfo;
    tvOn: boolean;
    tvChannel: number;
    elapsed: number;
    dt: number;
    shakeTrauma: number;
    doorOpenAmount: number;
  }) => void;
  spawnParticles: (
    x: number,
    y: number,
    z: number,
    kind: 'smoke' | 'fire' | 'wake' | 'blood' | 'rubble',
    count: number,
  ) => void;
  spawnBloodSplatter: (x: number, y: number, z: number) => void;
  clearBloodSplatters: () => void;
  setPrisonDigProgress: (progress: number) => void;
  resize: (width: number, height: number) => void;
  renderFrame: () => void;
  dispose: () => void;
}

export function createCityScene(
  container: HTMLElement,
  initialCars: VehicleState[],
  initialPlanes: PlaneState[],
  initialPedestrians: PedestrianAgent[],
  initialTraffic: TrafficAgent[],
  initialPoliceCars: PoliceCarState[],
  initialCustom: VehicleCustomization,
): CitySceneHandle {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const skyColor = new THREE.Color(0x5fa8f5);
  scene.background = skyColor;
  scene.fog = new THREE.FogExp2(skyColor.getHex(), 0.0011);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(62, width / height, 0.25, 2400);
  camera.position.set(0, 6.2, -10.5);
  camera.lookAt(0, 4.0, 12);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.95);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.45);
  sunLight.position.set(60, 110, 45);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(1024, 1024);
  const sd = 65;
  sunLight.shadow.camera.left = -sd;
  sunLight.shadow.camera.right = sd;
  sunLight.shadow.camera.top = sd;
  sunLight.shadow.camera.bottom = -sd;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // Default city map container (can be hidden cleanly when a custom 3D map is active)
  const defaultWorldGroup = new THREE.Group();
  scene.add(defaultWorldGroup);

  const customMapGroup = new THREE.Group();
  scene.add(customMapGroup);

  const safetyFloorGeo = new THREE.PlaneGeometry(6000, 6000);
  safetyFloorGeo.rotateX(-Math.PI / 2);
  const safetyFloorMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.92,
    metalness: 0.05,
  });
  geos.push(safetyFloorGeo);
  mats.push(safetyFloorMat);
  const customSafetyFloor = new THREE.Mesh(safetyFloorGeo, safetyFloorMat);
  customSafetyFloor.position.y = -0.06;
  customSafetyFloor.receiveShadow = true;
  customSafetyFloor.visible = false;
  scene.add(customSafetyFloor);

  let activeCustomMap: LoadedExternalMapHandle | null = null;

  // Terrain, Sea, FTH Bridge, Harbor, Airport Runway, Shops, Home+TV, Mosque
  const structures = buildWorldStructures(defaultWorldGroup, maxAniso, isSoftwareGl);

  // Decorative Skyline, Apartments, Pitched-Roof Houses & Hangars (grounded to terrain height)
  const facadeCache = new Map<string, THREE.MeshStandardMaterial>();
  const roofCapMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.3,
  });
  const houseRoofMats = [
    new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.8 }), // Terracotta tile
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }), // Slate charcoal
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 }), // Warm cedar
  ];
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfca5a5,
    emissive: 0xef4444,
    emissiveIntensity: 1.5,
  });
  mats.push(roofCapMat, beaconMat, ...houseRoofMats);
  structures.nightGlowMaterials.push(beaconMat);

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const hipRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
  hipRoofGeo.rotateY(Math.PI / 4);
  const spireGeo = new THREE.CylinderGeometry(0.14, 0.28, 1, 6);
  const beaconGeo = new THREE.SphereGeometry(0.45, 6, 6);
  geos.push(unitBox, hipRoofGeo, spireGeo, beaconGeo);

  const proceduralCityBuildingsGroup = new THREE.Group();
  defaultWorldGroup.add(proceduralCityBuildingsGroup);
  const buildingPlacements: InstancedBuildingPlacement[] = [];
  let glbNightFacadeMaterials: THREE.MeshStandardMaterial[] = [];

  CITY_BUILDINGS.forEach((b, idx) => {
    const kind = b.kind ?? (b.height >= 30 ? 'skyscraper' : b.height < 12 ? 'house' : 'apartment');
    const key = `${b.style}-${b.accentHue}`;
    let mat = facadeCache.get(key);
    if (!mat) {
      const tex = createBuildingFacadeTexture(b.style, b.accentHue, maxAniso);
      texs.push(tex);
      mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        roughness: 0.4,
        metalness: 0.35,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.15,
      });
      facadeCache.set(key, mat);
      mats.push(mat);
    }

    const baseY = groundHeightAt(b.x, b.z);
    const g = new THREE.Group();
    g.position.set(b.x, baseY, b.z);

    if (kind === 'house') {
      const wallH = Math.max(3.6, b.height * 0.65);
      const roofH = Math.max(2.0, b.height * 0.35);

      const foundation = new THREE.Mesh(unitBox, roofCapMat);
      foundation.scale.set(b.width * 1.04, 0.5, b.depth * 1.04);
      foundation.position.y = 0.25;

      const body = new THREE.Mesh(unitBox, mat);
      body.scale.set(b.width, wallH, b.depth);
      body.position.y = 0.5 + wallH * 0.5;
      body.receiveShadow = true;

      const roof = new THREE.Mesh(hipRoofGeo, houseRoofMats[idx % houseRoofMats.length]);
      roof.scale.set(b.width * 1.12, roofH, b.depth * 1.12);
      roof.position.y = 0.5 + wallH + roofH * 0.5;

      const chimney = new THREE.Mesh(unitBox, roofCapMat);
      chimney.scale.set(0.85, roofH * 0.85, 0.85);
      chimney.position.set(b.width * 0.22, 0.5 + wallH + roofH * 0.55, b.depth * 0.22);

      g.add(foundation, body, roof, chimney);
    } else if (kind === 'skyscraper') {
      const podiumH = 4.2;
      const midH = (b.height - podiumH) * 0.68;
      const topH = (b.height - podiumH) * 0.32;

      const podium = new THREE.Mesh(unitBox, roofCapMat);
      podium.scale.set(b.width, podiumH, b.depth);
      podium.position.y = podiumH * 0.5;
      podium.receiveShadow = true;

      const mainShaft = new THREE.Mesh(unitBox, mat);
      mainShaft.scale.set(b.width * 0.9, midH, b.depth * 0.9);
      mainShaft.position.y = podiumH + midH * 0.5;
      mainShaft.castShadow = !isSoftwareGl && idx % 3 === 0;
      mainShaft.receiveShadow = true;

      const upperCrown = new THREE.Mesh(unitBox, mat);
      upperCrown.scale.set(b.width * 0.68, topH, b.depth * 0.68);
      upperCrown.position.y = podiumH + midH + topH * 0.5;
      upperCrown.receiveShadow = true;

      const roofCap = new THREE.Mesh(unitBox, roofCapMat);
      roofCap.scale.set(b.width * 0.54, 1.2, b.depth * 0.54);
      roofCap.position.y = b.height + 0.6;

      g.add(podium, mainShaft, upperCrown, roofCap);

      if (b.height >= 48) {
        const spireH = 9 + (idx % 6);
        const spire = new THREE.Mesh(spireGeo, roofCapMat);
        spire.scale.set(1, spireH, 1);
        spire.position.y = b.height + 1.2 + spireH * 0.5;
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.y = b.height + 1.2 + spireH + 0.3;
        g.add(spire, beacon);
      }
    } else {
      // Apartment block or airport hangar
      const podium = new THREE.Mesh(unitBox, roofCapMat);
      podium.scale.set(b.width, 2.4, b.depth);
      podium.position.y = 1.2;
      podium.receiveShadow = true;

      const shaftH = Math.max(3.5, b.height - 2.4);
      const tower = new THREE.Mesh(unitBox, mat);
      tower.scale.set(b.width * 0.94, shaftH, b.depth * 0.94);
      tower.position.y = 2.4 + shaftH * 0.5;
      tower.receiveShadow = true;

      const parapet = new THREE.Mesh(unitBox, roofCapMat);
      parapet.scale.set(b.width * 0.96, 0.7, b.depth * 0.96);
      parapet.position.y = b.height + 0.35;

      g.add(podium, tower, parapet);
    }

    if (kind === 'hangar') {
      defaultWorldGroup.add(g);
    } else {
      const hw = b.width * 0.5;
      const hd = b.depth * 0.5;
      const minCornerY = Math.min(
        baseY,
        groundHeightAt(b.x - hw, b.z - hd),
        groundHeightAt(b.x + hw, b.z - hd),
        groundHeightAt(b.x - hw, b.z + hd),
        groundHeightAt(b.x + hw, b.z + hd),
      );
      buildingPlacements.push({
        building: b,
        baseY,
        foundationY: minCornerY - 0.35,
        yaw: (idx % 4) * (Math.PI * 0.5),
        slotIndex: idx,
      });
      proceduralCityBuildingsGroup.add(g);
    }
  });

  // Boulevard Street Lamps (expanded across enlarged city avenues)
  const lampCoords: { x: number; z: number }[] = [];
  for (let z = -345; z <= 345; z += 36) {
    if (Math.abs(z) < 16 || Math.abs(Math.abs(z) - 80) < 16 || Math.abs(Math.abs(z) - 160) < 16 || Math.abs(Math.abs(z) - 240) < 16 || Math.abs(Math.abs(z) - 320) < 16) continue;
    lampCoords.push(
      { x: -12, z }, { x: 12, z },
      { x: -92, z }, { x: -68, z },
      { x: -172, z }, { x: -252, z },
    );
  }
  for (let x = -340; x <= 120; x += 36) {
    if (Math.abs(x) < 16 || Math.abs(Math.abs(x) - 80) < 16 || Math.abs(x + 160) < 16 || Math.abs(x + 240) < 16 || Math.abs(x + 320) < 16) continue;
    lampCoords.push({ x, z: -12 }, { x, z: 12 });
    if (x < 75) {
      lampCoords.push({ x, z: -92 }, { x, z: 92 }, { x, z: -172 }, { x, z: 172 });
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 6.0, 8);
  const bulbGeo = new THREE.SphereGeometry(0.32, 8, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffedd5,
    emissive: 0xffb347,
    emissiveIntensity: 0.4,
  });
  geos.push(poleGeo, bulbGeo);
  mats.push(poleMat, bulbMat);

  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCoords.length);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCoords.length);
  lampCoords.forEach((lc, i) => {
    const gy = groundHeightAt(lc.x, lc.z);
    _dummy.position.set(lc.x, gy + 3.0, lc.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    poleInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(lc.x, gy + 6.15, lc.z);
    _dummy.updateMatrix();
    bulbInst.setMatrixAt(i, _dummy.matrix);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  bulbInst.instanceMatrix.needsUpdate = true;
  bulbInst.computeBoundingSphere();
  defaultWorldGroup.add(poleInst, bulbInst);

  // Outer Neighborhood Leafy Trees & Mountain Pine Forest (city center remains dense concrete & towers)
  const rawLeafyCoords: [number, number][] = [
    [-268, 118], [-268, -118], [-345, -118], [-345, 195], [-345, 60], [-345, -60],
    [-294, 214], [-294, -294], [-265, 294], [-136, 294], [42, 295], [42, -295],
    [295, 45], [305, -45], [462, 95], [462, -95],
  ];
  const rawPineCoords: [number, number][] = [
    [-162, 168], [-178, 152], [-192, 175], [-168, 192],
    [-455, 440], [-485, 465], [-510, 445], [-430, 485], [-400, 505],
    [-535, 65], [-545, 0], [-530, -75], [-540, 145], [-530, -145],
    [-475, -430], [-455, -460], [-495, -455], [-440, -485],
    [15, 475], [38, 492], [-12, 488], [58, 472],
    [-132, 260], [-228, 340], [-360, 290], [-370, -290],
    [116, -155], [488, -65], [495, 55], [505, -10],
  ];
  const isTreeClearOfBuildings = ([tx, tz]: [number, number]) =>
    !CITY_BUILDINGS.some(
      (b) => Math.abs(tx - b.x) < b.width * 0.5 + 2.2 && Math.abs(tz - b.z) < b.depth * 0.5 + 2.2,
    );
  const leafyCoords = rawLeafyCoords.filter(isTreeClearOfBuildings);
  const pineCoords = rawPineCoords.filter(isTreeClearOfBuildings);

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.5, 8);
  const crownGeo = new THREE.DodecahedronGeometry(1.25, 1);
  const pineGeo = new THREE.ConeGeometry(1.9, 5.2, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x452b1d, roughness: 0.92, envMapIntensity: 0.12 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85, envMapIntensity: 0.16 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.88, envMapIntensity: 0.14 });
  geos.push(trunkGeo, crownGeo, pineGeo);
  mats.push(trunkMat, crownMat, pineMat);

  const totalTrees = leafyCoords.length + pineCoords.length;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, totalTrees);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, leafyCoords.length * 2);
  const pineInst = new THREE.InstancedMesh(pineGeo, pineMat, pineCoords.length * 2);

  leafyCoords.forEach(([tx, tz], i) => {
    const gy = groundHeightAt(tx, tz);
    _dummy.position.set(tx, gy + 1.25, tz);
    _dummy.rotation.set(0, i * 0.5, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    trunkInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(tx, gy + 3.1, tz);
    _dummy.scale.set(1.15, 0.95, 1.15);
    _dummy.updateMatrix();
    crownInst.setMatrixAt(i * 2, _dummy.matrix);

    _dummy.position.set(tx + 0.55, gy + 3.7, tz - 0.35);
    _dummy.scale.set(0.8, 0.78, 0.8);
    _dummy.updateMatrix();
    crownInst.setMatrixAt(i * 2 + 1, _dummy.matrix);
  });

  pineCoords.forEach(([px, pz], i) => {
    const gy = groundHeightAt(px, pz);
    const scale = 0.9 + (i % 4) * 0.22;
    _dummy.position.set(px, gy + 1.25, pz);
    _dummy.rotation.set(0, i * 0.7, 0);
    _dummy.scale.set(scale, scale, scale);
    _dummy.updateMatrix();
    trunkInst.setMatrixAt(leafyCoords.length + i, _dummy.matrix);

    _dummy.position.set(px, gy + 4.4 * scale, pz);
    _dummy.scale.set(scale, scale, scale);
    _dummy.updateMatrix();
    pineInst.setMatrixAt(i * 2, _dummy.matrix);

    _dummy.position.set(px, gy + 6.4 * scale, pz);
    _dummy.scale.set(scale * 0.72, scale * 0.78, scale * 0.72);
    _dummy.updateMatrix();
    pineInst.setMatrixAt(i * 2 + 1, _dummy.matrix);
  });

  trunkInst.instanceMatrix.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.instanceMatrix.needsUpdate = true;
  crownInst.computeBoundingSphere();
  pineInst.instanceMatrix.needsUpdate = true;
  pineInst.computeBoundingSphere();
  defaultWorldGroup.add(trunkInst, crownInst, pineInst);

  // 8 Checkpoint Gates (positioned at groundHeightAt(x, z))
  const gatePillarGeo = new THREE.BoxGeometry(0.48, 5.8, 0.55);
  const gateBeamGeo = new THREE.BoxGeometry(12.2, 0.52, 0.65);
  const gateRingGeo = new THREE.TorusGeometry(2.4, 0.16, 10, 26);
  geos.push(gatePillarGeo, gateBeamGeo, gateRingGeo);

  const activeGateMat = new THREE.MeshStandardMaterial({
    color: 0x00d9a6,
    emissive: 0x00b894,
    emissiveIntensity: 0.95,
    roughness: 0.3,
    envMapIntensity: 0.3,
  });
  const idleGateMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: 0x1e293b,
    emissiveIntensity: 0.25,
    roughness: 0.6,
  });
  const clearedGateMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });
  mats.push(activeGateMat, idleGateMat, clearedGateMat);

  const gateGroups: { group: THREE.Group; ring: THREE.Mesh; parts: THREE.Mesh[] }[] = [];
  CHECKPOINT_GATES.forEach((gate) => {
    const gy = groundHeightAt(gate.x, gate.z);
    const g = new THREE.Group();
    g.position.set(gate.x, gy, gate.z);
    g.rotation.y = gate.rotationY;

    const pL = new THREE.Mesh(gatePillarGeo, idleGateMat);
    pL.position.set(-5.8, 2.9, 0);
    const pR = new THREE.Mesh(gatePillarGeo, idleGateMat);
    pR.position.set(5.8, 2.9, 0);
    const beam = new THREE.Mesh(gateBeamGeo, idleGateMat);
    beam.position.set(0, 5.9, 0);
    const ring = new THREE.Mesh(gateRingGeo, idleGateMat);
    ring.position.set(0, 2.8, 0);

    g.add(pL, pR, beam, ring);
    scene.add(g);
    gateGroups.push({ group: g, ring, parts: [pL, pR, beam, ring] });
  });

  // Cars (Player's customizable car + 5 parked cars across the map)
  let sceneDisposed = false;
  let localCarLoadSeq = 0;
  let activeCustomModelId: CarModelId = initialCustom.modelId;
  let activeCustomColorHex: string = initialCustom.colorHex;
  const carRigs: VehicleVisualRig[] = initialCars.map((c, idx) => {
    const rig = buildCarMesh(
      c.variant,
      idx === 0 ? initialCustom.colorHex : c.colorHex,
      idx === 0 ? initialCustom.rimStyle : 'sport5',
      isSoftwareGl,
      idx === 0 ? initialCustom.modelId : 'coupe_sport',
    );
    rig.root.position.set(c.x, c.y, c.z);
    rig.root.rotation.y = c.rotation;
    scene.add(rig.root);
    return rig;
  });

  // Player Character Rig
  const charRig: CharacterVisualRig = buildCharacterMesh(0xe11d48);
  charRig.root.visible = false;
  scene.add(charRig.root);

  // Speedboat Rig
  const boatRig = buildBoatMesh();
  scene.add(boatRig.root);

  // 4 Distinct Aircraft Rigs
  const planeRigs: PlaneVisualRig[] = initialPlanes.map((p) => {
    const rig = buildPlaneMesh(p.variant);
    rig.root.position.set(p.x, p.y + 1.0, p.z);
    rig.root.rotation.y = p.yaw;
    scene.add(rig.root);
    return rig;
  });

  // Traffic Car Visuals (composite body, wheels, headlights, reactive brake lights & hazard blinkers)
  const trafficWheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
  trafficWheelGeo.rotateZ(Math.PI / 2);
  const trafficWheelMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.9 });
  const trafficHeadMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde68a,
    emissiveIntensity: 0.9,
  });
  geos.push(trafficWheelGeo);
  mats.push(trafficWheelMat, trafficHeadMat);

  const trafficRigs = initialTraffic.map((tr) => {
    const g = new THREE.Group();
    const bMat = new THREE.MeshStandardMaterial({ color: tr.color, roughness: 0.35, metalness: 0.45 });
    const brakeMat = new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xff0022,
      emissiveIntensity: 0.25,
      roughness: 0.25,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.0,
      roughness: 0.25,
    });
    mats.push(bMat, brakeMat, hazardMat);

    const bodyPivot = new THREE.Group();
    g.add(bodyPivot);

    const fallbackGroup = new THREE.Group();
    bodyPivot.add(fallbackGroup);

    const body = new THREE.Mesh(unitBox, bMat);
    body.scale.set(1.9, 0.7, 4.2);
    body.position.y = 0.65;
    const cab = new THREE.Mesh(unitBox, roofCapMat);
    cab.scale.set(1.55, 0.5, 2.1);
    cab.position.set(0, 1.22, -0.15);
    fallbackGroup.add(body, cab);

    // Headlights in procedural fallback
    [-0.64, 0.64].forEach((lx) => {
      const head = new THREE.Mesh(unitBox, trafficHeadMat);
      head.scale.set(0.32, 0.16, 0.08);
      head.position.set(lx, 0.68, 2.11);
      fallbackGroup.add(head);
    });

    // 4 Procedural Wheels inside fallbackGroup
    [
      [-0.92, 0.34, 1.35],
      [0.92, 0.34, 1.35],
      [-0.92, 0.34, -1.35],
      [0.92, 0.34, -1.35],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(trafficWheelGeo, trafficWheelMat);
      w.position.set(wx, wy, wz);
      fallbackGroup.add(w);
    });

    // Subtle reactive brake & hazard lenses visible alongside either GLB or fallback
    const signalGroup = new THREE.Group();
    bodyPivot.add(signalGroup);
    [-0.64, 0.64].forEach((lx) => {
      const tail = new THREE.Mesh(unitBox, brakeMat);
      tail.scale.set(0.34, 0.11, 0.06);
      tail.position.set(lx, 0.84, -2.18);

      const hazR = new THREE.Mesh(unitBox, hazardMat);
      hazR.scale.set(0.14, 0.10, 0.06);
      hazR.position.set(lx * 1.24, 0.84, -2.18);

      signalGroup.add(tail, hazR);
    });

    scene.add(g);
    return {
      root: g,
      bodyPivot,
      fallbackGroup,
      signalGroup,
      brakeMat,
      hazardMat,
      hasGlbModel: false,
    };
  });

  // Police Patrol Car Rigs
  const policeRigs: PoliceVisualRig[] = initialPoliceCars.map((pc) => {
    const rig = buildPoliceCarMesh(isSoftwareGl);
    rig.root.position.set(pc.x, groundHeightAt(pc.x, pc.z), pc.z);
    rig.root.rotation.y = pc.rotation;
    scene.add(rig.root);
    return rig;
  });

  // Pedestrian Visuals
  const pedRigs: CharacterVisualRig[] = initialPedestrians.map((ped) => {
    const rig = buildCharacterMesh(ped.shirtColor);
    rig.root.position.set(ped.x, groundHeightAt(ped.x, ped.z), ped.z);
    scene.add(rig.root);
    return rig;
  });

  // Remote Multiplayer Player Rigs + Floating Nametags + Cached Custom Car Loader
  interface RemoteVisualEntry {
    root: THREE.Group;
    carRig: VehicleVisualRig;
    charRig: CharacterVisualRig;
    boatRig: ReturnType<typeof buildBoatMesh>;
    planeRig: PlaneVisualRig;
    nameSprite: THREE.Sprite;
    nameTex: THREE.CanvasTexture;
    nameMat: THREE.SpriteMaterial;
    renderedLabel: string;
    carModelId: CarModelId;
    carVariant: VehicleState['variant'];
    planeVariant: PlaneState['variant'];
    colorHex: string;
    rimStyle: RimStyle;
    customAssetKey: string;
    smoothedPose: RemotePlayerState;
  }

  const remoteVisuals = new Map<string, RemoteVisualEntry>();
  const remoteCarBufferCache = new Map<string, Promise<ArrayBuffer | null>>();
  let airlinerPrototypeGroup: THREE.Group | null = null;
  let playerCharacterAsset: LoadedCharacterAsset | null = null;
  const _boatSeatVec = new THREE.Vector3();
  const _boatSeatEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function drawNametagCanvas(canvas: HTMLCanvasElement, labelText: string, drifting: boolean) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = drifting ? 'rgba(124, 45, 18, 0.92)' : 'rgba(9, 13, 22, 0.88)';
    ctx.strokeStyle = drifting ? '#ff7b00' : '#38bdf8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = drifting ? '#fed7aa' : '#f8fafc';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, canvas.width * 0.5, canvas.height * 0.52);
  }

  function fetchRemoteCarBuffer(url: string): Promise<ArrayBuffer | null> {
    const existing = remoteCarBufferCache.get(url);
    if (existing) return existing;
    const req = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
    remoteCarBufferCache.set(url, req);
    return req;
  }

  function createRemoteVisual(rp: RemotePlayerState): RemoteVisualEntry {
    const root = new THREE.Group();
    const carRig = buildCarMesh(
      rp.carVariant,
      rp.colorHex,
      rp.rimStyle,
      isSoftwareGl,
      rp.modelId === 'custom_3d' ? 'coupe_sport' : rp.modelId,
    );
    const rCharRig = buildCharacterMesh(0x38bdf8);
    if (playerCharacterAsset) {
      const cloned = cloneNormalizedCharacterAsset(playerCharacterAsset);
      rCharRig.attachExternalCharacter(cloned.root, cloned.controller, cloned.dispose);
    }
    const rBoatRig = buildBoatMesh();
    const rPlaneVariant = rp.planeVariant ?? 'fighter';
    const rPlaneRig = buildPlaneMesh(rPlaneVariant);
    if (rPlaneVariant === 'airliner' && airlinerPrototypeGroup) {
      rPlaneRig.attachExternalModel(cloneNormalizedNpcCar(airlinerPrototypeGroup), () => {});
    }

    rCharRig.root.visible = false;
    rBoatRig.root.visible = false;
    rPlaneRig.root.visible = false;
    root.add(carRig.root, rCharRig.root, rBoatRig.root, rPlaneRig.root);

    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 68;
    const tagText = `${rp.name} · ${Math.round(rp.speedKmh)} km/h`;
    drawNametagCanvas(canvas, tagText, rp.isDrifting);
    const nameTex = new THREE.CanvasTexture(canvas);
    nameTex.colorSpace = THREE.SRGBColorSpace;
    const nameMat = new THREE.SpriteMaterial({
      map: nameTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const nameSprite = new THREE.Sprite(nameMat);
    nameSprite.scale.set(2.5, 0.54, 1);
    nameSprite.position.set(0, 2.35, 0);
    nameSprite.renderOrder = 4;
    root.add(nameSprite);

    scene.add(root);
    return {
      root,
      carRig,
      charRig: rCharRig,
      boatRig: rBoatRig,
      planeRig: rPlaneRig,
      nameSprite,
      nameTex,
      nameMat,
      renderedLabel: tagText,
      carModelId: rp.modelId,
      carVariant: rp.carVariant,
      planeVariant: rPlaneVariant,
      colorHex: rp.colorHex,
      rimStyle: rp.rimStyle,
      customAssetKey: '',
      smoothedPose: { ...rp },
    };
  }

  function disposeRemoteVisual(entry: RemoteVisualEntry) {
    scene.remove(entry.root);
    entry.carRig.dispose();
    entry.charRig.dispose();
    entry.boatRig.dispose();
    entry.planeRig.dispose();
    entry.nameMat.dispose();
    entry.nameTex.dispose();
  }

  function syncRemoteCustomCar(entry: RemoteVisualEntry, rp: RemotePlayerState) {
    const presetBundledUrl =
      rp.modelId !== 'custom_3d'
        ? CAR_MODEL_PRESETS.find((p) => p.id === rp.modelId)?.bundledGlbUrl ?? null
        : null;
    const safeUrl =
      rp.modelId === 'custom_3d'
        ? resolveSafeAssetUrl(rp.customModelAssetId, rp.customModelUrl)
        : presetBundledUrl;
    const desiredFmt = rp.modelId === 'custom_3d' ? (rp.customModelFormat ?? 'glb') : 'glb';
    const desiredKey = safeUrl ? `${rp.modelId}|${safeUrl}|${desiredFmt}` : '';

    if (rp.modelId !== 'custom_3d' && entry.carModelId !== rp.modelId) {
      entry.root.remove(entry.carRig.root);
      entry.carRig.dispose();
      entry.carRig = buildCarMesh(
        rp.carVariant,
        rp.colorHex,
        rp.rimStyle,
        isSoftwareGl,
        rp.modelId,
      );
      entry.root.add(entry.carRig.root);
      entry.carModelId = rp.modelId;
      entry.carVariant = rp.carVariant;
      entry.customAssetKey = '';
    } else if (rp.modelId !== 'custom_3d' && !presetBundledUrl && entry.customAssetKey !== '') {
      entry.carRig.clearExternalModel();
      entry.customAssetKey = '';
    }

    if (entry.colorHex !== rp.colorHex) {
      entry.carRig.setPaintColor(rp.colorHex);
      entry.colorHex = rp.colorHex;
    }
    if (entry.rimStyle !== rp.rimStyle) {
      entry.carRig.setRimStyle(rp.rimStyle);
      entry.rimStyle = rp.rimStyle;
    }

    if (safeUrl && entry.customAssetKey !== desiredKey) {
      entry.customAssetKey = desiredKey;
      const fmt = desiredFmt === 'fbx' ? 'fbx' : 'glb';
      void fetchRemoteCarBuffer(safeUrl).then(async (buf) => {
        if (!buf || sceneDisposed) return;
        const currentEntry = remoteVisuals.get(rp.id);
        if (!currentEntry || currentEntry.customAssetKey !== desiredKey) return;
        try {
          const loaded = await loadNormalizedExternalCarModelFromBuffer(
            buf.slice(0),
            fmt,
            isSoftwareGl,
          );
          if (sceneDisposed || remoteVisuals.get(rp.id)?.customAssetKey !== desiredKey) {
            loaded.dispose();
            return;
          }
          currentEntry.carRig.attachExternalModel(loaded.group, loaded.dispose);
          const rpPreset =
            rp.modelId !== 'custom_3d'
              ? CAR_MODEL_PRESETS.find((p) => p.id === rp.modelId)
              : undefined;
          if (
            rpPreset?.recolorBodyMaterial ||
            (rpPreset && rp.colorHex.toLowerCase() !== rpPreset.defaultColorHex.toLowerCase())
          ) {
            currentEntry.carRig.setPaintColor(rp.colorHex);
          }
          if (rp.modelId === 'custom_3d') {
            currentEntry.carModelId = 'custom_3d';
          }
        } catch {
          // Keep styled fallback car if remote asset cannot load
        }
      });
    }

    const desiredPlaneVariant = rp.planeVariant ?? 'fighter';
    if (entry.planeVariant !== desiredPlaneVariant) {
      entry.root.remove(entry.planeRig.root);
      entry.planeRig.dispose();
      entry.planeRig = buildPlaneMesh(desiredPlaneVariant);
      entry.planeRig.root.visible = entry.smoothedPose.controlMode === 'plane';
      if (desiredPlaneVariant === 'airliner' && airlinerPrototypeGroup) {
        entry.planeRig.attachExternalModel(
          cloneNormalizedNpcCar(airlinerPrototypeGroup),
          () => {},
        );
      }
      entry.root.add(entry.planeRig.root);
      entry.planeVariant = desiredPlaneVariant;
    }
  }

  // Pooled Multi-Purpose Particles (Smoke, Fire, Water Wake)
  const pGeo = new THREE.DodecahedronGeometry(0.46, 0);
  const pMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  geos.push(pGeo);
  mats.push(pMat);
  const particleInst = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_POOL_SIZE);
  particleInst.frustumCulled = false;
  scene.add(particleInst);

  const particles: ParticleSlot[] = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: -30,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0,
    life: 0.6,
    scale: 0,
    kind: 'smoke',
  }));
  let particleCursor = 0;

  // Initialize colors on particle instanced mesh
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    particleInst.setColorAt(i, _color.setHex(0xe2e8f0));
  }
  if (particleInst.instanceColor) particleInst.instanceColor.needsUpdate = true;

  function spawnParticles(
    x: number,
    y: number,
    z: number,
    kind: 'smoke' | 'fire' | 'wake' | 'blood' | 'rubble',
    count: number,
  ) {
    for (let i = 0; i < count; i++) {
      const s = particles[particleCursor];
      particleCursor = (particleCursor + 1) % PARTICLE_POOL_SIZE;
      s.active = true;
      s.kind = kind;
      if (kind === 'blood') {
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.0 + Math.random() * 6.8;
        s.x = x + (Math.random() - 0.5) * 0.6;
        s.y = y + 0.55 + Math.random() * 0.85;
        s.z = z + (Math.random() - 0.5) * 0.6;
        s.vx = Math.cos(ang) * spd;
        s.vy = 2.2 + Math.random() * 5.2;
        s.vz = Math.sin(ang) * spd;
        s.age = 0;
        s.life = 0.45 + Math.random() * 0.4;
        s.scale = 0.36 + Math.random() * 0.52;
      } else if (kind === 'rubble') {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 3.0;
        s.x = x + (Math.random() - 0.5) * 0.6;
        s.y = y + 0.8 + Math.random() * 0.8;
        s.z = z + (Math.random() - 0.5) * 0.6;
        s.vx = Math.cos(ang) * spd;
        s.vy = 1.5 + Math.random() * 3.0;
        s.vz = Math.sin(ang) * spd;
        s.age = 0;
        s.life = 0.4 + Math.random() * 0.3;
        s.scale = 0.35 + Math.random() * 0.42;
      } else {
        s.x = x + (Math.random() - 0.5) * 0.9;
        s.y = y + Math.random() * 0.4;
        s.z = z + (Math.random() - 0.5) * 0.9;
        s.vx = (Math.random() - 0.5) * (kind === 'fire' ? 4.5 : 1.8);
        s.vy = kind === 'fire' ? 2.5 + Math.random() * 4.5 : 0.8 + Math.random() * 1.2;
        s.vz = (Math.random() - 0.5) * (kind === 'fire' ? 4.5 : 1.8);
        s.age = 0;
        s.life = kind === 'fire' ? 0.55 + Math.random() * 0.35 : 0.45 + Math.random() * 0.25;
        s.scale = kind === 'fire' ? 1.1 + Math.random() * 1.2 : 0.6 + Math.random() * 0.4;
      }
    }
  }

  // Ground Blood Splatter Decal Pool
  const BLOOD_SPLATTER_POOL = 36;
  const bloodSplatGeo = new THREE.CircleGeometry(1, 14);
  bloodSplatGeo.rotateX(-Math.PI / 2);
  const bloodSplatMat = new THREE.MeshStandardMaterial({
    color: 0x8b0000,
    roughness: 0.22,
    metalness: 0.08,
    transparent: true,
    opacity: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  geos.push(bloodSplatGeo);
  mats.push(bloodSplatMat);
  const bloodSplatInst = new THREE.InstancedMesh(bloodSplatGeo, bloodSplatMat, BLOOD_SPLATTER_POOL);
  bloodSplatInst.frustumCulled = false;
  defaultWorldGroup.add(bloodSplatInst);

  let bloodSplatCursor = 0;
  function clearBloodSplatters() {
    for (let i = 0; i < BLOOD_SPLATTER_POOL; i++) {
      _dummy.position.set(0, -60, 0);
      _dummy.scale.set(0.001, 0.001, 0.001);
      _dummy.updateMatrix();
      bloodSplatInst.setMatrixAt(i, _dummy.matrix);
    }
    bloodSplatInst.instanceMatrix.needsUpdate = true;
  }
  clearBloodSplatters();

  function spawnBloodSplatter(x: number, y: number, z: number) {
    for (let k = 0; k < 4; k++) {
      const idx = bloodSplatCursor;
      bloodSplatCursor = (bloodSplatCursor + 1) % BLOOD_SPLATTER_POOL;
      const ox = k === 0 ? 0 : (Math.random() - 0.5) * 2.4;
      const oz = k === 0 ? 0 : (Math.random() - 0.5) * 2.4;
      const r = k === 0 ? 1.35 : 0.45 + Math.random() * 0.75;
      _dummy.position.set(x + ox, y + 0.06 + k * 0.002, z + oz);
      _dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      _dummy.scale.set(r, 1, r * (0.72 + Math.random() * 0.5));
      _dummy.updateMatrix();
      bloodSplatInst.setMatrixAt(idx, _dummy.matrix);
    }
    bloodSplatInst.instanceMatrix.needsUpdate = true;
  }

  let prisonDigHandler: ((p: number) => void) | null = null;
  function setPrisonDigProgress(progress: number) {
    prisonDigHandler?.(progress);
  }

  let currentCamPos = new THREE.Vector3(0, 6.2, -10.5);
  let currentLookAt = new THREE.Vector3(0, 4.0, 12);
  let wasTitle = true;

  function attachBundledPresetIfAny(modelId: CarModelId) {
    const preset = CAR_MODEL_PRESETS.find((p) => p.id === modelId);
    if (!preset?.bundledGlbUrl) return;
    const seq = ++localCarLoadSeq;
    void loadNormalizedExternalCarModel(preset.bundledGlbUrl, 'glb', isSoftwareGl)
      .then((loaded) => {
        if (
          sceneDisposed ||
          seq !== localCarLoadSeq ||
          activeCustomModelId !== modelId ||
          !carRigs[0]
        ) {
          loaded.dispose();
          return;
        }
        carRigs[0].attachExternalModel(loaded.group, loaded.dispose, loaded.cockpitMeta);
        if (
          preset.recolorBodyMaterial ||
          activeCustomColorHex.toLowerCase() !== preset.defaultColorHex.toLowerCase()
        ) {
          carRigs[0].setPaintColor(activeCustomColorHex);
        }
        renderFrame();
      })
      .catch(() => {
        // Keep procedural fallback car if bundled model cannot be fetched
      });
  }

  function syncCustomization(custom: VehicleCustomization) {
    if (!carRigs[0]) return;
    activeCustomColorHex = custom.colorHex;
    const preset = CAR_MODEL_PRESETS.find((p) => p.id === custom.modelId);
    if (custom.modelId !== 'custom_3d' && custom.modelId !== activeCustomModelId) {
      ++localCarLoadSeq;
      const prevRig = carRigs[0];
      const prevPos = prevRig.root.position.clone();
      const prevRot = prevRig.root.rotation.y;
      scene.remove(prevRig.root);
      prevRig.dispose();

      const nextRig = buildCarMesh(
        preset?.variant ?? 'coupe',
        custom.colorHex,
        custom.rimStyle as RimStyle,
        isSoftwareGl,
        custom.modelId,
      );
      nextRig.root.position.copy(prevPos);
      nextRig.root.rotation.y = prevRot;
      scene.add(nextRig.root);
      carRigs[0] = nextRig;
      activeCustomModelId = custom.modelId;
      attachBundledPresetIfAny(custom.modelId);
      return;
    }

    if (custom.modelId !== 'custom_3d' && !preset?.bundledGlbUrl) {
      carRigs[0].clearExternalModel();
    }
    carRigs[0].setPaintColor(custom.colorHex);
    carRigs[0].setRimStyle(custom.rimStyle as RimStyle);
  }

  async function loadCustomCarModel(
    url: string,
    format: 'glb' | 'fbx',
  ): Promise<{ rawBuffer?: ArrayBuffer }> {
    const seq = ++localCarLoadSeq;
    const loaded = await loadNormalizedExternalCarModel(url, format, isSoftwareGl);
    if (sceneDisposed || seq !== localCarLoadSeq || !carRigs[0]) {
      loaded.dispose();
      return {};
    }
    carRigs[0].attachExternalModel(loaded.group, loaded.dispose, loaded.cockpitMeta);
    activeCustomModelId = 'custom_3d';
    return { rawBuffer: loaded.rawBuffer };
  }

  async function loadCustomCarFromBuffer(
    buffer: ArrayBuffer,
    format: 'glb' | 'fbx',
  ): Promise<{ rawBuffer: ArrayBuffer }> {
    const seq = ++localCarLoadSeq;
    const loaded = await loadNormalizedExternalCarModelFromBuffer(
      buffer,
      format,
      isSoftwareGl,
    );
    if (sceneDisposed || seq !== localCarLoadSeq || !carRigs[0]) {
      loaded.dispose();
      return { rawBuffer: loaded.rawBuffer };
    }
    carRigs[0].attachExternalModel(loaded.group, loaded.dispose, loaded.cockpitMeta);
    activeCustomModelId = 'custom_3d';
    return { rawBuffer: loaded.rawBuffer };
  }

  function setCustomGatePositions(
    gates?: readonly { x: number; y?: number; z: number; rotationY: number }[],
  ) {
    if (!gates) {
      for (let i = 0; i < gateGroups.length; i++) {
        const defaultGate = CHECKPOINT_GATES[i];
        if (!defaultGate) {
          gateGroups[i].group.visible = false;
          continue;
        }
        gateGroups[i].group.visible = true;
        gateGroups[i].group.position.set(
          defaultGate.x,
          groundHeightAt(defaultGate.x, defaultGate.z),
          defaultGate.z,
        );
        gateGroups[i].group.rotation.y = defaultGate.rotationY;
      }
      return;
    }

    for (let i = 0; i < gateGroups.length; i++) {
      const g = gates[i];
      if (!g) {
        gateGroups[i].group.visible = false;
        continue;
      }
      gateGroups[i].group.visible = true;
      gateGroups[i].group.position.set(
        g.x,
        g.y ?? sampleGroundHeight(g.x, g.z, 2),
        g.z,
      );
      gateGroups[i].group.rotation.y = g.rotationY;
    }
  }

  function attachCustomMapHandle(
    loaded: LoadedExternalMapHandle,
    scaleMultiplier: number,
  ): CustomMapLoadResult {
    if (activeCustomMap) {
      customMapGroup.remove(activeCustomMap.group);
      activeCustomMap.dispose();
    }
    activeCustomMap = loaded;
    customMapGroup.scale.setScalar(scaleMultiplier);
    customMapGroup.add(loaded.group);
    customMapGroup.updateMatrixWorld(true);

    loaded.meshBounds = computeMeshBounds(loaded.meshes);
    loaded.analysis = analyzeMapDrivableSpots(loaded.meshes, loaded.meshBounds);

    defaultWorldGroup.visible = false;
    customSafetyFloor.position.y = Math.min(-0.08, loaded.minY * scaleMultiplier - 0.12);
    customSafetyFloor.visible = true;

    const groundYAtOrigin = sampleGroundHeight(0, 0, 2);
    return {
      minY: loaded.minY * scaleMultiplier,
      maxY: loaded.maxY * scaleMultiplier,
      groundYAtOrigin,
      analysis: loaded.analysis,
      rawBuffer: loaded.rawBuffer,
    };
  }

  async function loadCustomMapModel(
    url: string,
    format: 'glb' | 'fbx',
    scaleMultiplier = 1,
  ): Promise<CustomMapLoadResult> {
    const loaded = await loadNormalizedExternalMapModel(url, format, isSoftwareGl);
    return attachCustomMapHandle(loaded, scaleMultiplier);
  }

  async function loadCustomMapFromBuffer(
    buffer: ArrayBuffer,
    format: 'glb' | 'fbx',
    scaleMultiplier = 1,
  ): Promise<CustomMapLoadResult> {
    const loaded = await loadNormalizedExternalMapModelFromBuffer(
      buffer,
      format,
      isSoftwareGl,
    );
    return attachCustomMapHandle(loaded, scaleMultiplier);
  }

  function setCustomMapScale(scaleMultiplier: number): {
    groundYAtOrigin: number;
    analysis: MapSurfaceAnalysis | null;
  } {
    customMapGroup.scale.setScalar(scaleMultiplier);
    customMapGroup.updateMatrixWorld(true);
    if (!activeCustomMap) {
      return { groundYAtOrigin: 0, analysis: null };
    }
    activeCustomMap.meshBounds = computeMeshBounds(activeCustomMap.meshes);
    activeCustomMap.analysis = analyzeMapDrivableSpots(
      activeCustomMap.meshes,
      activeCustomMap.meshBounds,
    );
    customSafetyFloor.position.y = Math.min(
      -0.08,
      activeCustomMap.minY * scaleMultiplier - 0.12,
    );
    return {
      groundYAtOrigin: sampleGroundHeight(0, 0, 2),
      analysis: activeCustomMap.analysis,
    };
  }

  function clearCustomMapModel() {
    if (activeCustomMap) {
      customMapGroup.remove(activeCustomMap.group);
      activeCustomMap.dispose();
      activeCustomMap = null;
    }
    customMapGroup.scale.setScalar(1);
    customSafetyFloor.visible = false;
    defaultWorldGroup.visible = true;
    setCustomGatePositions();
  }

  function hasCustomMap(): boolean {
    return activeCustomMap !== null;
  }

  function getCustomMapAnalysis(): MapSurfaceAnalysis | null {
    return activeCustomMap ? activeCustomMap.analysis : null;
  }

  function sampleGroundHeight(x: number, z: number, refY = 0): number {
    if (!activeCustomMap) return groundHeightAt(x, z);
    return sampleMeshGroundY(
      activeCustomMap.meshes,
      x,
      z,
      refY,
      0,
      activeCustomMap.meshBounds,
    );
  }

  function resolveCustomWallCollision(
    x: number,
    z: number,
    y: number,
    vx: number,
    vz: number,
    radius: number,
  ) {
    if (!activeCustomMap) {
      return { x, z, vx, vz, collided: false, impactSpeed: 0 };
    }
    return resolveMeshWallCollision(
      activeCustomMap.meshBounds,
      x,
      z,
      y,
      vx,
      vz,
      radius,
    );
  }

  function updateScene(params: {
    cars: VehicleState[];
    activeCarIdx: number;
    character: CharacterState;
    boat: BoatState;
    planes: PlaneState[];
    activePlaneIdx: number;
    traffic: TrafficAgent[];
    policeCars: PoliceCarState[];
    pedestrians: PedestrianAgent[];
    remotePlayers?: RemotePlayerState[];
    controlMode: ControlMode;
    cameraMode: CameraMode;
    activeCheckpointIdx: number;
    isTitleMode: boolean;
    dayNight: DayNightInfo;
    tvOn: boolean;
    tvChannel: number;
    elapsed: number;
    dt: number;
    shakeTrauma: number;
    doorOpenAmount: number;
  }) {
    const {
      cars,
      activeCarIdx,
      character,
      boat,
      planes,
      activePlaneIdx,
      traffic,
      policeCars,
      pedestrians,
      remotePlayers = [],
      controlMode,
      cameraMode,
      activeCheckpointIdx,
      isTitleMode,
      dayNight,
      tvOn,
      tvChannel,
      elapsed,
      dt,
      shakeTrauma,
      doorOpenAmount,
    } = params;

    // 1. Dynamic Day-Night Atmosphere (Long bright days -> warm sunset -> night)
    const elev = dayNight.sunElevation;
    if (dayNight.isDaytime) {
      const duskBlend = elev < 0.28 ? 1 - elev / 0.28 : 0;
      skyColor.copy(_skyDay).lerp(_skyDusk, duskBlend * 0.85);
      sunLight.intensity = 0.65 + elev * 1.05;
      sunLight.color.setHex(duskBlend > 0.3 ? 0xffb36b : 0xfff6e0);
      hemiLight.intensity = 0.6 + elev * 0.45;
      bulbMat.emissiveIntensity = duskBlend * 1.2;
      structures.nightGlowMaterials.forEach((m) => (m.emissiveIntensity = 0.35 + duskBlend * 0.5));
      facadeCache.forEach((m) => (m.emissiveIntensity = 0.08 + duskBlend * 0.35));
      glbNightFacadeMaterials.forEach((m) => (m.emissiveIntensity = 0.06 + duskBlend * 0.22));
    } else {
      skyColor.copy(_skyNight);
      sunLight.intensity = 0.32;
      sunLight.color.setHex(0x93c5fd);
      hemiLight.intensity = 0.42;
      bulbMat.emissiveIntensity = 2.1;
      structures.nightGlowMaterials.forEach((m) => (m.emissiveIntensity = 1.05));
      facadeCache.forEach((m) => (m.emissiveIntensity = 0.55));
      glbNightFacadeMaterials.forEach((m) => (m.emissiveIntensity = 0.38));
    }
    scene.background = skyColor;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(skyColor);
      scene.fog.density = dayNight.isDaytime ? 0.0011 : 0.0028;
    }

    // Animate sea water UV & Home TV screen
    structures.waterTex.offset.x = (elapsed * 0.015) % 1;
    structures.waterTex.offset.y = (elapsed * 0.01) % 1;
    structures.tvRig.drawFrame(tvOn, tvChannel, elapsed);

    const isCustomMap = activeCustomMap !== null;
    const focusCar = cars[activeCarIdx] ?? cars[0];
    const focusPlane = planes[activePlaneIdx] ?? planes[0];
    const cullRefX =
      controlMode === 'foot'
        ? character.x
        : controlMode === 'boat'
          ? boat.x
          : controlMode === 'plane'
            ? focusPlane.x
            : focusCar.x;
    const cullRefZ =
      controlMode === 'foot'
        ? character.z
        : controlMode === 'boat'
          ? boat.z
          : controlMode === 'plane'
            ? focusPlane.z
            : focusCar.z;

    // 2. Cars (hide extra parked city cars when exploring a custom 3D map or far away)
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const rig = carRigs[i];
      if (!rig) continue;
      const distSq = (c.x - cullRefX) * (c.x - cullRefX) + (c.z - cullRefZ) * (c.z - cullRefZ);
      const showCar = (!isCustomMap && distSq <= 240 * 240) || i === activeCarIdx;
      rig.root.visible = showCar;
      if (!showCar) continue;
      rig.root.position.set(c.x, c.y, c.z);
      rig.root.rotation.y = c.rotation;
      rig.bodyTiltGroup.rotation.x = c.pitch;
      rig.bodyTiltGroup.rotation.z = c.roll;
      rig.frontWheelPivots[0].rotation.y = c.steerAngle;
      rig.frontWheelPivots[1].rotation.y = c.steerAngle;
      for (let w = 0; w < rig.wheelSpinMeshes.length; w++) {
        rig.wheelSpinMeshes[w].rotation.x = c.wheelSpin;
      }
      const isCockpitCar =
        !isTitleMode &&
        i === activeCarIdx &&
        controlMode === 'car' &&
        cameraMode === 'cockpit';
      rig.setCockpitActive(isCockpitCar);
      if (isCockpitCar) {
        rig.updateCockpit(c.steerAngle, c.speedKmh, c.isDrifting, dt);
      }
      rig.brakeLightMaterial.emissiveIntensity = c.isBraking ? 3.5 : 0.9;
      rig.driverDoorPivot.rotation.y = i === activeCarIdx ? -doorOpenAmount * 1.05 : 0;
      const showBeams = !dayNight.isDaytime && i === activeCarIdx && controlMode === 'car';
      rig.headlightBeams.forEach((b) => (b.visible = showBeams));
    }

    // 3. Player Character (on-foot, vehicle enter/exit, cuffed, or boat helm driving)
    const showBoatDriver = controlMode === 'boat' && !isCustomMap;
    const showChar =
      controlMode === 'foot' ||
      character.transitioning !== 'none' ||
      Boolean(character.isCuffed) ||
      showBoatDriver;
    charRig.root.visible = showChar;
    if (showBoatDriver) {
      _boatSeatEuler.set(boat.pitch, boat.rotation, boat.roll, 'YXZ');
      _boatSeatVec.set(0, 0.50, -0.22).applyEuler(_boatSeatEuler);
      charRig.root.position.set(
        boat.x + _boatSeatVec.x,
        boat.y + _boatSeatVec.y,
        boat.z + _boatSeatVec.z,
      );
      charRig.root.rotation.set(boat.pitch, boat.rotation, boat.roll, 'YXZ');
      charRig.updatePose(0, false, false, 0, false, {
        dt,
        isDriving: true,
        isGrounded: true,
      });
    } else if (showChar) {
      charRig.root.position.set(character.x, character.y, character.z);
      charRig.root.rotation.set(0, character.rotation, 0);
      charRig.setHoldingSpoon(Boolean(character.holdingSpoon));
      charRig.updatePose(
        character.walkCycle,
        character.isMoving,
        character.isPraying,
        character.prayerTimer,
        Boolean(character.isCuffed),
        {
          dt,
          isSprinting: character.isSprinting,
          isGrounded: character.isGrounded,
          isMovingBackward: character.isMovingBackward,
          isInteracting: (character.interactAnimTimer ?? 0) > 0,
          isDriving: character.transitioning === 'entering',
        },
      );
    }

    // 4. Boat (only in default city harbor)
    boatRig.root.visible = !isCustomMap;
    if (!isCustomMap) {
      boatRig.root.position.set(boat.x, boat.y, boat.z);
      boatRig.root.rotation.set(boat.pitch, boat.rotation, boat.roll, 'YXZ');
    }

    // 5. 4 Planes (only at default Ada Havalimanı)
    for (let i = 0; i < planeRigs.length; i++) {
      const rig = planeRigs[i];
      if (!rig) continue;
      rig.root.visible = !isCustomMap;
      if (isCustomMap) continue;
      const p = planes[i];
      rig.root.position.set(p.x, p.y, p.z);
      rig.root.rotation.set(-p.pitch, p.yaw, p.roll, 'YXZ');
      if (rig.propeller) {
        rig.propeller.rotation.z = p.propSpin;
      }
    }

    // 6. Traffic Cars (with reactive brake lights, hazard blinkers & brake dive pitch)
    const hazardBlink = Math.sin(elapsed * 14) > 0;
    for (let i = 0; i < trafficRigs.length; i++) {
      const rig = trafficRigs[i];
      if (!rig) continue;
      const tr = traffic[i];
      const distSq = (tr.x - cullRefX) * (tr.x - cullRefX) + (tr.z - cullRefZ) * (tr.z - cullRefZ);
      const showTraffic = !isCustomMap && distSq <= 210 * 210;
      rig.root.visible = showTraffic;
      if (!showTraffic) continue;
      rig.root.position.set(tr.x, groundHeightAt(tr.x, tr.z), tr.z);
      rig.root.rotation.y = tr.rotation;
      rig.bodyPivot.rotation.x = tr.brakeDivePitch ?? 0;
      rig.brakeMat.emissiveIntensity = tr.brakeLightsOn ? 3.2 : 0.25;
      rig.hazardMat.emissiveIntensity = tr.hazardsOn && hazardBlink ? 3.0 : 0.0;
      rig.signalGroup.visible = !rig.hasGlbModel || Boolean(tr.brakeLightsOn || tr.hazardsOn);
    }

    // 6b. Police Cruisers (active on both default city and detected custom map streets)
    for (let i = 0; i < policeRigs.length; i++) {
      const rig = policeRigs[i];
      if (!rig) continue;
      const pc = policeCars[i];
      const distSq = (pc.x - cullRefX) * (pc.x - cullRefX) + (pc.z - cullRefZ) * (pc.z - cullRefZ);
      const showPolice = distSq <= 240 * 240 || pc.sirenActive;
      rig.root.visible = showPolice;
      if (!showPolice) continue;
      const py = isCustomMap ? sampleGroundHeight(pc.x, pc.z, pc.y) : groundHeightAt(pc.x, pc.z);
      rig.root.position.set(pc.x, py, pc.z);
      rig.root.rotation.y = pc.rotation;
      for (let w = 0; w < rig.wheelSpinMeshes.length; w++) {
        rig.wheelSpinMeshes[w].rotation.x += (pc.speed / 0.34) * dt;
      }
      rig.updatePoliceLights(pc.sirenActive, pc.sirenPhase);
    }

    // 7. Pedestrians
    for (let i = 0; i < pedRigs.length; i++) {
      const rig = pedRigs[i];
      if (!rig) continue;
      rig.root.visible = !isCustomMap;
      if (isCustomMap) continue;
      const p = pedestrians[i];
      const gy = groundHeightAt(p.x, p.z);
      if (p.alive === false) {
        rig.root.position.set(p.x, gy + 0.16, p.z);
        rig.root.rotation.set(Math.PI * 0.5, 0, p.walkPhase, 'XYZ');
        rig.updatePose(0, false, false, 0);
      } else {
        rig.root.position.set(p.x, gy, p.z);
        rig.root.rotation.set(
          0,
          p.axis === 'z' ? (p.dir > 0 ? 0 : Math.PI) : p.dir > 0 ? Math.PI / 2 : -Math.PI / 2,
          0,
          'XYZ',
        );
        rig.updatePose(p.walkPhase, true, false, 0);
      }
    }

    // 7b. Remote Multiplayer Players (smooth interpolation + live custom car sync)
    const activeRemoteIds = new Set<string>();
    for (let i = 0; i < remotePlayers.length; i++) {
      const rp = remotePlayers[i];
      activeRemoteIds.add(rp.id);
      let entry = remoteVisuals.get(rp.id);
      if (!entry) {
        entry = createRemoteVisual(rp);
        remoteVisuals.set(rp.id, entry);
      }
      syncRemoteCustomCar(entry, rp);
      entry.smoothedPose = interpolateRemotePose(entry.smoothedPose, rp, dt);
      const sp = entry.smoothedPose;
      entry.root.position.set(sp.x, sp.y, sp.z);

      entry.carRig.root.visible = sp.controlMode === 'car';
      entry.charRig.root.visible = sp.controlMode === 'foot';
      entry.boatRig.root.visible = sp.controlMode === 'boat';
      entry.planeRig.root.visible = sp.controlMode === 'plane';

      if (sp.controlMode === 'car') {
        entry.carRig.root.rotation.y = sp.rotation;
        entry.carRig.bodyTiltGroup.rotation.x = sp.pitch;
        entry.carRig.bodyTiltGroup.rotation.z = sp.roll;
        entry.carRig.frontWheelPivots[0].rotation.y = sp.steerAngle;
        entry.carRig.frontWheelPivots[1].rotation.y = sp.steerAngle;
        for (let w = 0; w < entry.carRig.wheelSpinMeshes.length; w++) {
          entry.carRig.wheelSpinMeshes[w].rotation.x = sp.wheelSpin;
        }
        entry.carRig.brakeLightMaterial.emissiveIntensity = sp.isBraking ? 3.2 : 0.85;
        entry.nameSprite.position.set(0, 2.75, 0);
      } else if (sp.controlMode === 'foot') {
        entry.charRig.root.rotation.y = sp.rotation;
        entry.charRig.updatePose(
          elapsed * (sp.speedKmh > 1 ? 8 : 0),
          sp.speedKmh > 1,
          false,
          0,
          false,
          { dt, isSprinting: sp.speedKmh > 16, isGrounded: true },
        );
        entry.nameSprite.position.set(0, 2.35, 0);
      } else if (sp.controlMode === 'boat') {
        entry.boatRig.root.rotation.set(sp.pitch, sp.rotation, sp.roll, 'YXZ');
        entry.nameSprite.position.set(0, 2.9, 0);
      } else if (sp.controlMode === 'plane') {
        entry.planeRig.root.rotation.set(-sp.pitch, sp.rotation, sp.roll, 'YXZ');
        if (entry.planeRig.propeller) {
          entry.planeRig.propeller.rotation.z += 18 * dt;
        }
        entry.nameSprite.position.set(0, 3.8, 0);
      }

      const tagLabel = sp.isDrifting
        ? `${sp.name} · DRIFT ${Math.round(sp.speedKmh)} km/h`
        : `${sp.name} · ${Math.round(sp.speedKmh)} km/h`;
      if (tagLabel !== entry.renderedLabel) {
        entry.renderedLabel = tagLabel;
        const canvas = entry.nameTex.image as HTMLCanvasElement;
        drawNametagCanvas(canvas, tagLabel, sp.isDrifting);
        entry.nameTex.needsUpdate = true;
      }
    }
    for (const [rid, entry] of remoteVisuals.entries()) {
      if (!activeRemoteIds.has(rid)) {
        disposeRemoteVisual(entry);
        remoteVisuals.delete(rid);
      }
    }

    // 8. Checkpoints
    for (let i = 0; i < gateGroups.length; i++) {
      const gg = gateGroups[i];
      const mat =
        i < activeCheckpointIdx
          ? clearedGateMat
          : i === activeCheckpointIdx
            ? activeGateMat
            : idleGateMat;
      gg.parts.forEach((part) => (part.material = mat));
      gg.ring.visible = i === activeCheckpointIdx;
      if (i === activeCheckpointIdx) {
        gg.ring.scale.setScalar(1 + Math.sin(elapsed * 4.5) * 0.06);
      }
    }

    // 9. Pooled Particles
    let colorDirty = false;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const pt = particles[i];
      if (!pt.active) {
        _dummy.position.set(0, -40, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
        _dummy.updateMatrix();
        particleInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      pt.age += dt;
      if (pt.age >= pt.life) {
        pt.active = false;
        _dummy.position.set(0, -40, 0);
        _dummy.scale.set(0.001, 0.001, 0.001);
        _dummy.updateMatrix();
        particleInst.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      if (pt.kind === 'blood' || pt.kind === 'rubble') {
        pt.vy -= 14.5 * dt;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      const t = pt.age / pt.life;
      const s =
        pt.kind === 'blood' || pt.kind === 'rubble'
          ? pt.scale * (1 - t * 0.35)
          : pt.scale * (0.6 + t * 1.5) * (1 - t * 0.45);
      _dummy.position.set(pt.x, pt.y, pt.z);
      _dummy.rotation.set(t * 2, t * 3, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      particleInst.setMatrixAt(i, _dummy.matrix);

      if (pt.kind === 'fire') {
        _color.setHex(t < 0.35 ? 0xf97316 : t < 0.65 ? 0xdc2626 : 0x1f2937);
      } else if (pt.kind === 'blood') {
        _color.setHex(t < 0.45 ? 0xdc2626 : 0x7f1d1d);
      } else if (pt.kind === 'rubble') {
        _color.setHex(t < 0.5 ? 0x94a3b8 : 0x64748b);
      } else if (pt.kind === 'wake') {
        _color.setHex(0xbae6fd);
      } else {
        _color.setHex(0xe2e8f0);
      }
      particleInst.setColorAt(i, _color);
      colorDirty = true;
    }
    particleInst.instanceMatrix.needsUpdate = true;
    if (colorDirty && particleInst.instanceColor) {
      particleInst.instanceColor.needsUpdate = true;
    }

    // 10. Camera Choreography & Shadow Anchor
    const activeCar = cars[activeCarIdx] ?? cars[0];
    const activePlane = planes[activePlaneIdx] ?? planes[0];

    let focusX = activeCar.x;
    let focusY = activeCar.y;
    let focusZ = activeCar.z;

    if (controlMode === 'foot') {
      focusX = character.x;
      focusY = character.y;
      focusZ = character.z;
    } else if (controlMode === 'boat') {
      focusX = boat.x;
      focusY = boat.y;
      focusZ = boat.z;
    } else if (controlMode === 'plane') {
      focusX = activePlane.x;
      focusY = activePlane.y;
      focusZ = activePlane.z;
    }

    sunLight.position.set(
      focusX + (dayNight.isDaytime ? 55 : -40),
      focusY + (dayNight.isDaytime ? 50 + elev * 85 : 70),
      focusZ + 45,
    );
    sunLight.target.position.set(focusX, focusY, focusZ);

    if (isTitleMode) {
      const orbitAngle = elapsed * 0.24 - 0.55;
      _camDesired.set(
        activeCar.x + Math.sin(orbitAngle) * 7.8,
        activeCar.y + 2.6 + Math.sin(elapsed * 0.4) * 0.3,
        activeCar.z + Math.cos(orbitAngle) * 7.8,
      );
      _camTarget.set(activeCar.x - 0.8, activeCar.y + 0.9, activeCar.z + 1.5);
      currentCamPos.copy(_camDesired);
      currentLookAt.copy(_camTarget);
      camera.fov = 54;
      camera.updateProjectionMatrix();
      wasTitle = true;
    } else if (controlMode === 'foot') {
      // Smooth third-person follow behind player character
      const sinC = Math.sin(character.rotation);
      const cosC = Math.cos(character.rotation);
      _camDesired.set(
        character.x - sinC * 3.8,
        character.y + 2.15,
        character.z - cosC * 3.8,
      );
      _camTarget.set(
        character.x + sinC * 2.4,
        character.y + 1.15,
        character.z + cosC * 2.4,
      );
      const snapFoot = wasTitle || currentCamPos.distanceTo(_camDesired) > 25;
      currentCamPos.lerp(_camDesired, snapFoot ? 1 : 1 - Math.exp(-8 * dt));
      currentLookAt.lerp(_camTarget, snapFoot ? 1 : 1 - Math.exp(-12 * dt));
      if (Math.abs(camera.fov - 62) > 0.2) {
        camera.fov = 62;
        camera.updateProjectionMatrix();
      }
      wasTitle = false;
    } else if (controlMode === 'boat') {
      const sinB = Math.sin(boat.rotation);
      const cosB = Math.cos(boat.rotation);
      _camDesired.set(boat.x - sinB * 10.5, boat.y + 4.2, boat.z - cosB * 10.5);
      _camTarget.set(boat.x + sinB * 9.0, boat.y + 1.0, boat.z + cosB * 9.0);
      const snapBoat = wasTitle || currentCamPos.distanceTo(_camDesired) > 25;
      currentCamPos.lerp(_camDesired, snapBoat ? 1 : 1 - Math.exp(-8 * dt));
      currentLookAt.lerp(_camTarget, snapBoat ? 1 : 1 - Math.exp(-12 * dt));
      wasTitle = false;
    } else if (controlMode === 'plane') {
      const sinP = Math.sin(activePlane.yaw);
      const cosP = Math.cos(activePlane.yaw);
      const dist =
        activePlane.variant === 'airliner'
          ? 25
          : activePlane.variant === 'prop'
            ? 15
            : 18;
      _camDesired.set(
        activePlane.x - sinP * dist,
        activePlane.y + (activePlane.variant === 'airliner' ? 6.2 : 4.8) - Math.sin(activePlane.pitch) * 6,
        activePlane.z - cosP * dist,
      );
      _camTarget.set(
        activePlane.x + sinP * 16,
        activePlane.y + 1.2 + Math.sin(activePlane.pitch) * 8,
        activePlane.z + cosP * 16,
      );
      const snapPlane = wasTitle || currentCamPos.distanceTo(_camDesired) > 25;
      currentCamPos.lerp(_camDesired, snapPlane ? 1 : 1 - Math.exp(-7 * dt));
      currentLookAt.lerp(_camTarget, snapPlane ? 1 : 1 - Math.exp(-11 * dt));
      const targetFov = 64 + Math.min(16, (activePlane.speedMs / 110) * 16);
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6 * dt));
        camera.updateProjectionMatrix();
      }
      wasTitle = false;
    } else {
      // Car cameras (chase / hood / bumper)
      const sinR = Math.sin(activeCar.rotation);
      const cosR = Math.cos(activeCar.rotation);
      if (cameraMode !== 'cockpit') {
        camera.up.copy(_worldUp);
        if (camera.near !== 0.25) {
          camera.near = 0.25;
          camera.updateProjectionMatrix();
        }
      }
      if (cameraMode === 'chase') {
        const speedNorm = Math.min(1, activeCar.speedKmh / 200);
        const distBack = 7.6 + speedNorm * 1.8;
        const heightUp = 3.1 + speedNorm * 0.6;
        _camDesired.set(
          activeCar.x - sinR * distBack,
          activeCar.y + heightUp,
          activeCar.z - cosR * distBack,
        );
        _camTarget.set(
          activeCar.x + sinR * 8.0,
          activeCar.y + 1.15,
          activeCar.z + cosR * 8.0,
        );
        const snapCar = wasTitle || currentCamPos.distanceTo(_camDesired) > 25;
        const dampPos = snapCar ? 1 : 1 - Math.exp(-9.5 * dt);
        const dampLook = snapCar ? 1 : 1 - Math.exp(-14 * dt);
        currentCamPos.lerp(_camDesired, dampPos);
        currentLookAt.lerp(_camTarget, dampLook);
        const targetFov = 60 + speedNorm * 12;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-8 * dt));
          camera.updateProjectionMatrix();
        }
      } else if (cameraMode === 'cockpit') {
        const activeRig = carRigs[activeCarIdx] ?? carRigs[0];
        if (activeRig) {
          activeRig.root.updateMatrixWorld(true);
          const eyeLocal = activeRig.getCockpitEyeLocal();
          _camDesired
            .copy(eyeLocal)
            .applyMatrix4(activeRig.bodyTiltGroup.matrixWorld);
          _camTarget
            .set(eyeLocal.x + activeCar.steerAngle * 1.15, eyeLocal.y - 0.12, 18.0)
            .applyMatrix4(activeRig.bodyTiltGroup.matrixWorld);
          activeRig.bodyTiltGroup.getWorldQuaternion(_cockpitQuat);
          _cockpitUp.set(0, 1, 0).applyQuaternion(_cockpitQuat);
          camera.up.copy(_worldUp).lerp(_cockpitUp, 0.55).normalize();
        } else {
          _camDesired.set(
            activeCar.x + cosR * 0.36 - sinR * 0.18,
            activeCar.y + 1.08,
            activeCar.z - sinR * 0.36 - cosR * 0.18,
          );
          _camTarget.set(activeCar.x + sinR * 18, activeCar.y + 0.96, activeCar.z + cosR * 18);
          camera.up.copy(_worldUp);
        }
        currentCamPos.copy(_camDesired);
        currentLookAt.copy(_camTarget);
        const speedNorm = Math.min(1, activeCar.speedKmh / 200);
        const targetFov = 74 + speedNorm * 8;
        if (camera.near !== 0.12 || Math.abs(camera.fov - targetFov) > 0.15) {
          camera.near = 0.12;
          camera.fov += (targetFov - camera.fov) * (wasTitle ? 1 : 1 - Math.exp(-8 * dt));
          camera.updateProjectionMatrix();
        }
      } else if (cameraMode === 'hood') {
        currentCamPos.set(activeCar.x + sinR * 0.45, activeCar.y + 1.4, activeCar.z + cosR * 0.45);
        currentLookAt.set(activeCar.x + sinR * 18, activeCar.y + 1.05, activeCar.z + cosR * 18);
        currentCamPos.copy(currentCamPos);
        _camDesired.copy(currentCamPos);
        _camTarget.copy(currentLookAt);
        camera.fov = 68;
        camera.updateProjectionMatrix();
      } else {
        currentCamPos.set(activeCar.x + sinR * 2.42, activeCar.y + 0.68, activeCar.z + cosR * 2.42);
        currentLookAt.set(activeCar.x + sinR * 22, activeCar.y + 0.55, activeCar.z + cosR * 22);
        _camDesired.copy(currentCamPos);
        _camTarget.copy(currentLookAt);
        camera.fov = 72;
        camera.updateProjectionMatrix();
      }
      wasTitle = false;
    }

    if (isTitleMode || controlMode !== 'car') {
      camera.up.copy(_worldUp);
      if (camera.near !== 0.25) {
        camera.near = 0.25;
        camera.updateProjectionMatrix();
      }
    }

    if (currentCamPos.distanceToSquared(_camDesired) > 3600 && !isTitleMode) {
      currentCamPos.copy(_camDesired);
      currentLookAt.copy(_camTarget);
    }

    const shakeSq = shakeTrauma * shakeTrauma;
    camera.position.set(
      currentCamPos.x + (Math.random() - 0.5) * shakeSq * 0.55,
      currentCamPos.y + (Math.random() - 0.5) * shakeSq * 0.4,
      currentCamPos.z + (Math.random() - 0.5) * shakeSq * 0.55,
    );
    camera.lookAt(currentLookAt);
  }

  function resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  function renderFrame() {
    renderer.render(scene, camera);
  }

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  attachBundledPresetIfAny(initialCustom.modelId);

  // Load real GLB NPC prototypes once and populate all AI traffic + parked NPC cars
  const npcPrototypeHandles: { dispose: () => void }[] = [];
  const npcTintedMats = new Map<string, THREE.Material>();

  if (NPC_CAR_MODELS.length > 0) {
    void Promise.allSettled(
      NPC_CAR_MODELS.map((spec) =>
        loadNormalizedExternalCarModel(spec.url, 'glb', isSoftwareGl).then((loaded) => ({
          spec,
          loaded,
        })),
      ),
    ).then((results) => {
      const ready: {
        spec: (typeof NPC_CAR_MODELS)[number];
        group: THREE.Group;
      }[] = [];

      for (const r of results) {
        if (r.status === 'fulfilled') {
          if (sceneDisposed) {
            r.value.loaded.dispose();
          } else {
            npcPrototypeHandles.push({ dispose: r.value.loaded.dispose });
            ready.push({ spec: r.value.spec, group: r.value.loaded.group });
          }
        }
      }

      if (sceneDisposed || ready.length === 0) return;

      // Replace procedural traffic cars with alternating real GLB clones
      for (let i = 0; i < trafficRigs.length; i++) {
        const rig = trafficRigs[i];
        const tr = initialTraffic[i];
        const chosen = ready[i % ready.length];
        const tint = chosen.spec.recolorBodyMaterial ? tr?.color : undefined;
        const clone = cloneNormalizedNpcCar(chosen.group, tint, npcTintedMats);
        clone.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = false;
          }
        });
        rig.bodyPivot.add(clone);
        rig.fallbackGroup.visible = false;
        rig.hasGlbModel = true;
      }

      // Replace procedural parked NPC cars (indices 1..N) with alternating real GLB clones
      for (let i = 1; i < carRigs.length; i++) {
        const rig = carRigs[i];
        if (!rig) continue;
        const pc = initialCars[i];
        const chosen = ready[(i - 1) % ready.length];
        const tint = chosen.spec.recolorBodyMaterial
          ? new THREE.Color(pc?.colorHex ?? '#cbd5e1').getHex()
          : undefined;
        const clone = cloneNormalizedNpcCar(chosen.group, tint, npcTintedMats);
        clone.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = false;
          }
        });
        const cockpitMeta = analyzeAndOptimizeCustomCarCockpit(clone);
        rig.attachExternalModel(clone, () => {}, cockpitMeta);
      }

      renderFrame();
    });
  }

  // Replace procedural police patrol cruisers with Dodge Charger SRT Police GLB clones
  void loadNormalizedExternalCarModel(POLICE_CAR_MODEL_URL, 'glb', isSoftwareGl)
    .then((loaded) => {
      if (sceneDisposed) {
        loaded.dispose();
        return;
      }
      npcPrototypeHandles.push({ dispose: loaded.dispose });
      for (let i = 0; i < policeRigs.length; i++) {
        const rig = policeRigs[i];
        if (!rig) continue;
        const clone = cloneNormalizedNpcCar(loaded.group);
        clone.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = false;
          }
        });
        rig.attachExternalModel(clone, () => {});
      }
      renderFrame();
    })
    .catch(() => {
      // Keep procedural police cruiser fallback if GLB fails
    });

  // Replace procedural airliner with CityJet CRJ-900 GLB
  void loadNormalizedPlaneModel(
    AIRLINER_PLANE_MODEL_URL,
    PLANE_SPECS.airliner.groundOffset,
    20.5,
    isSoftwareGl,
  )
    .then((loaded) => {
      if (sceneDisposed) {
        loaded.dispose();
        return;
      }
      airlinerPrototypeGroup = loaded.group;
      npcPrototypeHandles.push({ dispose: loaded.dispose });
      for (let i = 0; i < planeRigs.length; i++) {
        const rig = planeRigs[i];
        if (!rig || initialPlanes[i]?.variant !== 'airliner') continue;
        rig.attachExternalModel(cloneNormalizedNpcCar(loaded.group), () => {});
      }
      remoteVisuals.forEach((entry) => {
        if (entry.planeVariant === 'airliner') {
          entry.planeRig.attachExternalModel(cloneNormalizedNpcCar(loaded.group), () => {});
        }
      });
      renderFrame();
    })
    .catch(() => {
      // Keep procedural airliner fallback if GLB fails
    });

  // Replace procedural city houses, apartments & skyscrapers with instanced multi-building GLB models
  void loadInstancedCityBuildings(
    BACKGROUND_BUILDINGS_MODEL_URL,
    buildingPlacements,
    isSoftwareGl,
  )
    .then((loaded) => {
      if (sceneDisposed) {
        loaded.dispose();
        return;
      }
      glbNightFacadeMaterials = loaded.nightFacadeMaterials;
      defaultWorldGroup.add(loaded.group);
      proceduralCityBuildingsGroup.visible = false;
      npcPrototypeHandles.push({ dispose: loaded.dispose });
      renderFrame();
    })
    .catch(() => {
      // Keep procedural buildings fallback if GLB fails
    });

  // Replace procedural boulevard asphalt strips & dashes with modular GLB road kit
  const roadLayout = computeCityRoadNetworkLayout();
  void loadInstancedCityRoads(
    ROAD_KIT_MODEL_URL,
    roadLayout.intersections,
    roadLayout.straightSegments,
    maxAniso,
  )
    .then((loaded) => {
      if (sceneDisposed) {
        loaded.dispose();
        return;
      }
      defaultWorldGroup.add(loaded.group);
      structures.proceduralRoadsGroup.visible = false;
      npcPrototypeHandles.push({ dispose: loaded.dispose });
      renderFrame();
    })
    .catch(() => {
      // Keep procedural roads fallback if GLB fails
    });

  // Replace procedural FTH Köprüsü with custom right-curving cable-stayed GLB bridge
  void loadNormalizedFthBridgeModel(FTH_BRIDGE_MODEL_URL, isSoftwareGl, maxAniso)
    .then((loaded) => {
      if (sceneDisposed) {
        loaded.dispose();
        return;
      }
      defaultWorldGroup.add(loaded.group);
      structures.proceduralBridgeGroup.visible = false;
      npcPrototypeHandles.push({ dispose: loaded.dispose });
      renderFrame();
    })
    .catch(() => {
      // Keep procedural FTH Bridge fallback if GLB fails
    });

  // Replace procedural Merkez Camii exterior with stylized mosque GLB model
  const mosquePlace = ENTERABLE_PLACES.find((p) => p.kind === 'mosque');
  if (mosquePlace) {
    void loadNormalizedMosqueModel(
      MOSQUE_MODEL_URL,
      isSoftwareGl,
      maxAniso,
      mosquePlace.width,
    )
      .then((loaded) => {
        if (sceneDisposed) {
          loaded.dispose();
          return;
        }
        loaded.group.position.set(
          mosquePlace.x,
          groundHeightAt(mosquePlace.x, mosquePlace.z),
          mosquePlace.z,
        );
        defaultWorldGroup.add(loaded.group);
        structures.proceduralMosqueGroup.visible = false;
        npcPrototypeHandles.push({ dispose: loaded.dispose });
        renderFrame();
      })
      .catch(() => {
        // Keep procedural Mosque fallback if GLB fails
      });
  }

  // Load uploaded low_poly_prison.glb State Prison compound with West breakable escape wall
  void loadNormalizedPrisonModel(
    PRISON_MODEL_URL,
    isSoftwareGl,
    maxAniso,
    PRISON_COMPOUND.scale,
  )
    .then((loaded) => {
      if (sceneDisposed) {
        loaded.dispose();
        return;
      }
      loaded.group.position.set(
        PRISON_COMPOUND.centerX,
        PRISON_COMPOUND.groundY,
        PRISON_COMPOUND.centerZ,
      );
      defaultWorldGroup.add(loaded.group);
      prisonDigHandler = loaded.setDigProgress;
      npcPrototypeHandles.push({ dispose: loaded.dispose });
      renderFrame();
    })
    .catch(() => {
      // Non-fatal if prison GLB cannot be loaded
    });

  // Load rigged hero character GLB & attach skeletal animations to player + multiplayer players
  void loadBundledPlayerCharacter(isSoftwareGl)
    .then((asset) => {
      if (sceneDisposed) {
        asset.dispose();
        return;
      }
      playerCharacterAsset = asset;
      npcPrototypeHandles.push({ dispose: asset.dispose });

      const playerClone = cloneNormalizedCharacterAsset(asset);
      charRig.attachExternalCharacter(playerClone.root, playerClone.controller, playerClone.dispose);

      remoteVisuals.forEach((entry) => {
        const remoteClone = cloneNormalizedCharacterAsset(asset);
        entry.charRig.attachExternalCharacter(
          remoteClone.root,
          remoteClone.controller,
          remoteClone.dispose,
        );
      });
      renderFrame();
    })
    .catch(() => {
      // Keep procedural character fallback if GLB fails
    });

  return {
    renderer,
    scene,
    camera,
    isSoftwareGl,
    syncCustomization,
    loadCustomCarModel,
    loadCustomCarFromBuffer,
    loadCustomMapModel,
    loadCustomMapFromBuffer,
    setCustomMapScale,
    clearCustomMapModel,
    hasCustomMap,
    getCustomMapAnalysis,
    setCustomGatePositions,
    sampleGroundHeight,
    resolveCustomWallCollision,
    updateScene,
    spawnParticles,
    spawnBloodSplatter,
    clearBloodSplatters,
    setPrisonDigProgress,
    resize,
    renderFrame,
    dispose: () => {
      sceneDisposed = true;
      npcPrototypeHandles.forEach((h) => h.dispose());
      npcPrototypeHandles.length = 0;
      npcTintedMats.forEach((m) => m.dispose());
      npcTintedMats.clear();
      if (activeCustomMap) {
        activeCustomMap.dispose();
        activeCustomMap = null;
      }
      structures.dispose();
      carRigs.forEach((r) => r.dispose());
      charRig.dispose();
      boatRig.dispose();
      planeRigs.forEach((r) => r.dispose());
      policeRigs.forEach((r) => r.dispose());
      pedRigs.forEach((r) => r.dispose());
      remoteVisuals.forEach((entry) => disposeRemoteVisual(entry));
      remoteVisuals.clear();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
