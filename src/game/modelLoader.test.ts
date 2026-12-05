import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  AIRLINER_PLANE_MODEL_URL,
  analyzeAndOptimizeCustomCarCockpit,
  analyzeMapDrivableSpots,
  BACKGROUND_BUILDINGS_MODEL_URL,
  buildInstancedCityBuildingsFromPrototypes,
  buildInstancedCityRoadsFromPrototypes,
  CAR_MODEL_PRESETS,
  cloneNormalizedNpcCar,
  computeMeshBounds,
  detectModelFormat,
  extractBuildingPrototypes,
  extractRoadKitPrototypes,
  FTH_BRIDGE_MODEL_URL,
  loadNormalizedExternalCarModelFromBuffer,
  MOSQUE_MODEL_URL,
  normalizeLoadedCarGroup,
  normalizeLoadedFthBridgeGroup,
  normalizeLoadedMapGroup,
  normalizeLoadedMosqueGroup,
  normalizeLoadedPlaneGroup,
  normalizeLoadedPrisonGroup,
  NPC_CAR_MODELS,
  POLICE_CAR_MODEL_URL,
  PRISON_MODEL_URL,
  resolveMeshWallCollision,
  ROAD_KIT_MODEL_URL,
  sampleMeshGroundY,
} from './modelLoader';
import { computeCityRoadNetworkLayout } from './worldStructures';

test('CAR_MODEL_PRESETS includes all vehicle models including bundled 2018 BMW M5 and NPC GLB cars', () => {
  const ids = CAR_MODEL_PRESETS.map((p) => p.id);
  assert.ok(ids.includes('bmw_m5'));
  assert.ok(ids.includes('npc_bmw_m4'));
  assert.ok(ids.includes('npc_renault_megane'));
  assert.ok(ids.includes('coupe_sport'));
  assert.ok(ids.includes('opel_mokka'));
  assert.ok(ids.includes('mercedes_elegance'));
  assert.ok(ids.includes('shadow_aventador'));
  assert.ok(ids.includes('hyundai_ix35'));
  assert.ok(ids.includes('midnight_motorsport'));
  const bmw = CAR_MODEL_PRESETS.find((p) => p.id === 'bmw_m5');
  assert.equal(bmw?.bundledGlbUrl, '/models/2018_bmw_m5.glb');
  const m4 = CAR_MODEL_PRESETS.find((p) => p.id === 'npc_bmw_m4');
  assert.equal(m4?.bundledGlbUrl, '/models/npc_bmw_m4.glb');
  const megane = CAR_MODEL_PRESETS.find((p) => p.id === 'npc_renault_megane');
  assert.equal(megane?.bundledGlbUrl, '/models/npc_renault_megane.glb');
  assert.equal(megane?.recolorBodyMaterial, true);
});

test('detectModelFormat handles signed URLs, glb/gltf, fbx, and zip files', () => {
  assert.equal(
    detectModelFormat(
      'https://assets.meshy.ai/foo/Meshy_AI_Black_Hyundai_ix35_texture.glb?Expires=123&Signature=abc',
    ),
    'glb',
  );
  assert.equal(
    detectModelFormat(
      'https://assets.meshy.ai/foo/Meshy_AI_Red_Mercedes_Elegance_texture_fbx.zip?Expires=123',
    ),
    'zip',
  );
  assert.equal(detectModelFormat('custom_car.fbx'), 'fbx');
  assert.equal(detectModelFormat('model.gltf'), 'glb');
});

test('normalizeLoadedCarGroup scales, centers X/Z, and grounds bottom to y = 0', () => {
  const raw = new THREE.Group();
  const boxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(200, 100, 400),
    new THREE.MeshStandardMaterial({ color: 0xff0000 }),
  );
  boxMesh.position.set(50, 200, -30);
  raw.add(boxMesh);

  const normalized = normalizeLoadedCarGroup(raw, false);
  const box = new THREE.Box3().setFromObject(normalized);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  assert.ok(Math.abs(Math.max(size.x, size.z) - 4.65) < 0.05);
  assert.ok(Math.abs(center.x) < 0.05);
  assert.ok(Math.abs(center.z) < 0.05);
  assert.ok(Math.abs(box.min.y) < 0.05);
});

test('normalizeLoadedMapGroup normalizes undersized miniature maps and aligns street level near y = 0', () => {
  const raw = new THREE.Group();
  const roadGeo = new THREE.PlaneGeometry(10, 10);
  roadGeo.rotateX(-Math.PI / 2);
  const roadMesh = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({ color: 0x333333 }),
  );
  roadMesh.position.set(12, 4, -8);

  const towerMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 5, 1),
    new THREE.MeshStandardMaterial({ color: 0x888888 }),
  );
  towerMesh.position.set(14, 6.5, -8);
  raw.add(roadMesh, towerMesh);

  const res = normalizeLoadedMapGroup(raw, false);
  const box = new THREE.Box3().setFromObject(res.group);
  const center = new THREE.Vector3();
  box.getCenter(center);

  assert.ok(res.baseSpan >= 600 && res.baseSpan <= 700, `Expected normalized span ~650, got ${res.baseSpan}`);
  assert.ok(Math.abs(center.x) < 1 && Math.abs(center.z) < 1);
  assert.equal(res.meshes.length, 2);

  const sampledY = sampleMeshGroundY(res.meshes, 0, 0, 2, -99);
  assert.ok(Math.abs(sampledY) < 0.25, `Expected street level near y=0, got ${sampledY}`);
});

test('sampleMeshGroundY preserves metric map scale and falls back safely off-map', () => {
  const raw = new THREE.Group();
  const deckGeo = new THREE.BoxGeometry(300, 2, 300);
  const deck = new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial());
  deck.position.set(0, 10, 0);
  raw.add(deck);

  const res = normalizeLoadedMapGroup(raw, false);
  assert.ok(Math.abs(res.baseSpan - 300) < 1, 'Metric map 300m should keep 1:1 scale');
  assert.ok(Math.abs(sampleMeshGroundY(res.meshes, 25, -25, 2, -99, res.meshBounds)) < 0.2);
  assert.equal(sampleMeshGroundY(res.meshes, 900, 900, 2, -99, res.meshBounds), -99);
});

test('analyzeMapDrivableSpots avoids buildings and discovers street spawn + circuit spots', () => {
  const raw = new THREE.Group();
  const roadGeo = new THREE.BoxGeometry(280, 1, 280);
  const road = new THREE.Mesh(roadGeo, new THREE.MeshStandardMaterial());
  road.position.set(0, -0.5, 0);

  // Skyscraper occupying center (-12..12 x -12..12) so spawn must pick an open street nearby
  const centerBuilding = new THREE.Mesh(
    new THREE.BoxGeometry(24, 42, 24),
    new THREE.MeshStandardMaterial(),
  );
  centerBuilding.position.set(0, 21, 0);

  raw.add(road, centerBuilding);
  const res = normalizeLoadedMapGroup(raw, false);
  const analysis = analyzeMapDrivableSpots(res.meshes, res.meshBounds);

  assert.ok(
    Math.abs(analysis.spawnSpot.x) >= 12 || Math.abs(analysis.spawnSpot.z) >= 12,
    `Spawn spot (${analysis.spawnSpot.x}, ${analysis.spawnSpot.z}) should avoid central building`,
  );
  assert.ok(Math.abs(analysis.spawnSpot.y) < 1.0);
  assert.ok(analysis.spots.length >= 6, `Expected >= 6 street spots, got ${analysis.spots.length}`);
  for (const s of analysis.spots) {
    assert.ok(Math.abs(s.y) < 1.0, `Street spot should be near ground level, got y=${s.y}`);
  }
});

test('resolveMeshWallCollision stops cars at vertical building walls while ignoring flat street surfaces', () => {
  const floorGeo = new THREE.BoxGeometry(200, 1, 200);
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial());
  floor.position.set(0, -0.5, 0);

  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(20, 18, 6),
    new THREE.MeshStandardMaterial(),
  );
  wall.position.set(0, 9, 10); // Front face at z = 7

  const bounds = computeMeshBounds([floor, wall]);

  // Driving on clear flat floor should NOT collide
  const clear = resolveMeshWallCollision(bounds, -40, -40, 0, 0, 18, 1.55);
  assert.equal(clear.collided, false);

  // Driving into building front face at z = 6.2 (within 1.55m radius of z = 7) MUST bounce back
  const hit = resolveMeshWallCollision(bounds, 0, 6.2, 0, 0, 20, 1.55);
  assert.equal(hit.collided, true);
  assert.ok(hit.z < 5.6, `Expected car pushed out of wall (< 5.6), got z=${hit.z}`);
  assert.ok(hit.vz < 0, `Expected reflected vz < 0, got ${hit.vz}`);
  assert.ok(hit.impactSpeed >= 18);
});

function buildMinimalCarGlbBuffer(): ArrayBuffer {
  // Off-center oversized car box (width=4, height=2, length=10, centered at (12, 5, -8))
  const minX = 10, maxX = 14;
  const minY = 4, maxY = 6;
  const minZ = -13, maxZ = -3;
  const positions = new Float32Array([
    minX, minY, minZ,
    maxX, minY, minZ,
    maxX, maxY, minZ,
    minX, maxY, minZ,
    minX, minY, maxZ,
    maxX, minY, maxZ,
    maxX, maxY, maxZ,
    minX, maxY, maxZ,
  ]);
  const indices = new Uint16Array([
    0, 1, 2, 0, 2, 3,
    4, 6, 5, 4, 7, 6,
    0, 4, 5, 0, 5, 1,
    3, 2, 6, 3, 6, 7,
    0, 3, 7, 0, 7, 4,
    1, 5, 6, 1, 6, 2,
  ]);
  const binLen = Math.ceil((positions.byteLength + indices.byteLength) / 4) * 4;
  const bin = new Uint8Array(binLen);
  bin.set(new Uint8Array(positions.buffer), 0);
  bin.set(new Uint8Array(indices.buffer), positions.byteLength);

  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 8,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      {
        bufferView: 1,
        componentType: 5123,
        count: 36,
        type: 'SCALAR',
      },
    ],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPad = Math.ceil(jsonRaw.byteLength / 4) * 4;
  const jsonChunk = new Uint8Array(jsonPad);
  jsonChunk.fill(0x20);
  jsonChunk.set(jsonRaw, 0);

  const totalLen = 12 + 8 + jsonPad + 8 + binLen;
  const out = new ArrayBuffer(totalLen);
  const dv = new DataView(out);
  const bytes = new Uint8Array(out);
  dv.setUint32(0, 0x46546c67, true); // glTF
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonPad, true);
  dv.setUint32(16, 0x4e4f534a, true); // JSON
  bytes.set(jsonChunk, 20);
  const binHeader = 20 + jsonPad;
  dv.setUint32(binHeader, binLen, true);
  dv.setUint32(binHeader + 4, 0x004e4942, true); // BIN\0
  bytes.set(bin, binHeader + 8);
  return out;
}

test('loadNormalizedExternalCarModelFromBuffer parses GLB buffer, normalizes scale/grounding, and preserves rawBuffer', async () => {
  const glbBuffer = buildMinimalCarGlbBuffer();
  const res = await loadNormalizedExternalCarModelFromBuffer(glbBuffer, 'glb', false);

  assert.equal(res.rawBuffer, glbBuffer);
  assert.ok(res.rawBuffer.byteLength === glbBuffer.byteLength);

  const box = new THREE.Box3().setFromObject(res.group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  assert.ok(Math.abs(Math.max(size.x, size.z) - 4.65) < 0.05);
  assert.ok(Math.abs(center.x) < 0.05);
  assert.ok(Math.abs(center.z) < 0.05);
  assert.ok(Math.abs(box.min.y) < 0.05);

  res.dispose();
});

test('analyzeAndOptimizeCustomCarCockpit finds off-origin steering wheel, optimizes its spin pivot, and anchors driver eye', () => {
  const raw = new THREE.Group();

  // Main body shell
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 1.35, 4.65),
    new THREE.MeshStandardMaterial(),
  );
  body.name = 'CarBody';
  body.position.set(0, 0.72, 0);
  raw.add(body);

  // Exterior road wheels that must NOT be misidentified as the steering wheel
  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.25, 16);
  const extWheelL = new THREE.Mesh(wheelGeo, new THREE.MeshStandardMaterial());
  extWheelL.name = 'Wheel_FL';
  extWheelL.position.set(0.95, 0.35, 1.4);
  raw.add(extWheelL);
  const extWheelR = new THREE.Mesh(wheelGeo, new THREE.MeshStandardMaterial());
  extWheelR.name = 'Wheel_FR';
  extWheelR.position.set(-0.95, 0.35, 1.4);
  raw.add(extWheelR);

  // Off-origin steering wheel mesh (geometry baked at cabin position while node.position === (0,0,0))
  const steerGeo = new THREE.TorusGeometry(0.17, 0.02, 10, 24);
  steerGeo.rotateX(0.32); // tilted column
  steerGeo.translate(0.38, 0.86, 0.35);
  const steerMesh = new THREE.Mesh(steerGeo, new THREE.MeshStandardMaterial());
  steerMesh.name = 'Steering_Wheel';
  raw.add(steerMesh);

  const normalized = normalizeLoadedCarGroup(raw, true);
  const meta = analyzeAndOptimizeCustomCarCockpit(normalized);

  assert.equal(meta.hasSteeringWheel, true);
  assert.equal(meta.steeringWheelName, 'Steering_Wheel');
  assert.ok(meta.steeringWheelPivot !== null);

  // Eye should sit aligned with the detected steering wheel X, behind Z, slightly above Y
  assert.ok(Math.abs(meta.eyeLocal.x - 0.38) < 0.08);
  assert.ok(meta.eyeLocal.z < 0.05);
  assert.ok(meta.eyeLocal.y > 0.9);

  // Rotating optimized steeringWheelPivot must spin the wheel IN PLACE around its own center
  const beforeCenter = new THREE.Vector3();
  new THREE.Box3().setFromObject(steerMesh).getCenter(beforeCenter);

  meta.steeringWheelPivot!.rotation.z = Math.PI * 0.5;
  normalized.updateMatrixWorld(true);

  const afterCenter = new THREE.Vector3();
  new THREE.Box3().setFromObject(steerMesh).getCenter(afterCenter);

  assert.ok(
    beforeCenter.distanceTo(afterCenter) < 0.03,
    `Optimized steering wheel should spin in place, drifted by ${beforeCenter.distanceTo(afterCenter)}`,
  );
});

test('NPC_CAR_MODELS and POLICE_CAR_MODEL_URL register bundled GLBs and cloneNormalizedNpcCar shares geometry while tinting Body material', () => {
  const urls = NPC_CAR_MODELS.map((m) => m.url);
  assert.ok(urls.includes('/models/npc_bmw_m4.glb'));
  assert.ok(urls.includes('/models/npc_renault_megane.glb'));
  assert.equal(POLICE_CAR_MODEL_URL, '/models/police_dodge_charger.glb');

  const proto = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(1.8, 1.0, 4.4);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8e8e8b, name: 'Body' });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111111, name: 'Tire' });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  const wheelMesh = new THREE.Mesh(bodyGeo, tireMat);
  proto.add(bodyMesh, wheelMesh);

  const cache = new Map<string, THREE.Material>();
  const cloneBlue = cloneNormalizedNpcCar(proto, 0x1d4ed8, cache);
  const cloneRed = cloneNormalizedNpcCar(proto, 0xb91c1c, cache);

  const blueBody = cloneBlue.children[0] as THREE.Mesh;
  const blueTire = cloneBlue.children[1] as THREE.Mesh;
  const redBody = cloneRed.children[0] as THREE.Mesh;

  assert.equal(blueBody.geometry, bodyGeo);
  assert.equal(blueTire.material, tireMat);
  assert.notEqual(blueBody.material, bodyMat);
  assert.notEqual(blueBody.material, redBody.material);
  assert.equal((blueBody.material as THREE.MeshStandardMaterial).color.getHex(), 0x1d4ed8);
  assert.equal((redBody.material as THREE.MeshStandardMaterial).color.getHex(), 0xb91c1c);
  assert.equal(cache.size, 2);
});

test('AIRLINER_PLANE_MODEL_URL and normalizeLoadedPlaneGroup scale CRJ-900 cleanly and rest wheels on runway offset', () => {
  assert.equal(AIRLINER_PLANE_MODEL_URL, '/models/airplane_crj900_cityjet.glb');

  const rawJet = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.336, 0.71, 3.651),
    new THREE.MeshStandardMaterial(),
  );
  mesh.position.set(0, 0.355, -1.825);
  rawJet.add(mesh);

  const normalized = normalizeLoadedPlaneGroup(rawJet, 1.95, 20.5, true);
  const box = new THREE.Box3().setFromObject(normalized);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  assert.ok(Math.abs(size.z - 20.5) < 0.05, `Expected length 20.5, got ${size.z}`);
  assert.ok(Math.abs(center.x) < 0.02);
  assert.ok(Math.abs(center.z) < 0.02);
  assert.ok(Math.abs(box.min.y - -1.95) < 0.02, `Expected wheels at -1.95, got ${box.min.y}`);
});

test('BACKGROUND_BUILDINGS_MODEL_URL and extractBuildingPrototypes normalize multi-building GLB hierarchy and build InstancedMesh city blocks', () => {
  assert.equal(BACKGROUND_BUILDINGS_MODEL_URL, '/models/background_buildings.glb');

  const sceneRoot = new THREE.Group();
  const wrapper = new THREE.Group();
  sceneRoot.add(wrapper);

  // Tall cylinder tower off-center
  const tallNode = new THREE.Group();
  tallNode.name = 'Low-poly_Building_6_cylinder_tall_by_JJ_5';
  const tallMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(12, 12, 90, 8),
    new THREE.MeshStandardMaterial({ name: 'Facades_05' }),
  );
  tallMesh.position.set(337, 45, -36);
  tallNode.add(tallMesh);

  // Low house/city block with negative minY (-5.5m)
  const lowNode = new THREE.Group();
  lowNode.name = 'Low-poly_city_block1_8';
  const lowMesh = new THREE.Mesh(
    new THREE.BoxGeometry(40, 20, 30),
    new THREE.MeshStandardMaterial({ name: 'Abandoned_warehouse_Facade' }),
  );
  lowMesh.position.set(-137, 4.5, -104); // minY = -5.5
  lowNode.add(lowMesh);

  wrapper.add(tallNode, lowNode);

  const extracted = extractBuildingPrototypes(sceneRoot);
  assert.equal(extracted.prototypes.length, 2);
  assert.equal(extracted.prototypes[0].tier, 'tall');
  assert.equal(extracted.prototypes[1].tier, 'low');

  for (const proto of extracted.prototypes) {
    for (const part of proto.parts) {
      part.geometry.computeBoundingBox();
      const bb = part.geometry.boundingBox!;
      const sz = new THREE.Vector3();
      const ct = new THREE.Vector3();
      bb.getSize(sz);
      bb.getCenter(ct);
      assert.ok(Math.abs(bb.min.y) < 0.01, `Expected normalized minY=0, got ${bb.min.y}`);
      assert.ok(Math.abs(sz.x - 1) < 0.02);
      assert.ok(Math.abs(sz.y - 1) < 0.02);
      assert.ok(Math.abs(sz.z - 1) < 0.02);
      assert.ok(Math.abs(ct.x) < 0.02);
      assert.ok(Math.abs(ct.z) < 0.02);
    }
  }

  const instanced = buildInstancedCityBuildingsFromPrototypes(
    extracted.prototypes,
    [
      {
        building: {
          id: 'sky-1',
          kind: 'skyscraper',
          x: 32,
          z: 30,
          width: 16,
          depth: 16,
          height: 70,
          style: 0,
          accentHue: 205,
        },
        baseY: 2.0,
        foundationY: 1.65,
        yaw: 0,
        slotIndex: 0,
      },
      {
        building: {
          id: 'house-1',
          kind: 'house',
          x: -265,
          z: -430,
          width: 10,
          depth: 11,
          height: 7.5,
          style: 1,
          accentHue: 28,
        },
        baseY: 3.0,
        foundationY: 2.65,
        yaw: Math.PI / 2,
        slotIndex: 1,
      },
    ],
    true,
    {
      geometries: extracted.geometries,
      materials: extracted.materials,
      textures: extracted.textures,
      nightFacadeMaterials: extracted.nightFacadeMaterials,
    },
  );

  assert.equal(instanced.instancedMeshes.length, 2);
  assert.equal(instanced.instancedMeshes[0].count, 1);
  assert.equal(instanced.instancedMeshes[1].count, 1);
  instanced.dispose();
});

test('ROAD_KIT_MODEL_URL, extractRoadKitPrototypes, and computeCityRoadNetworkLayout build instanced road network cleanly', () => {
  assert.equal(ROAD_KIT_MODEL_URL, '/models/road_complete.glb');

  const root = new THREE.Group();
  const roadMat = new THREE.MeshStandardMaterial({
    name: 'RoadAtlas',
    metalness: 0.62,
    roughness: 0.4,
    color: 0x888888,
  });

  const interObj = new THREE.Group();
  interObj.name = 'Plane006';
  const interMesh = new THREE.Mesh(new THREE.BoxGeometry(5.92, 0.01, 5.92), roadMat);
  interMesh.position.set(0.17, 0, -0.59);
  interObj.add(interMesh);

  const straightObj = new THREE.Group();
  straightObj.name = 'Plane002';
  const straightMesh = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.01, 1.65), roadMat);
  straightMesh.position.set(3.78, 0, 4.26);
  straightObj.add(straightMesh);

  root.add(interObj, straightObj);

  const kit = extractRoadKitPrototypes(root, 8);
  assert.ok(kit !== null);
  assert.equal(kit.intersection.name, 'Plane006');
  assert.equal(kit.straight.name, 'Plane002');
  assert.ok(kit.material instanceof THREE.MeshStandardMaterial);
  assert.ok((kit.material as THREE.MeshStandardMaterial).metalness < 0.15);
  assert.ok((kit.material as THREE.MeshStandardMaterial).roughness > 0.75);
  assert.equal((kit.material as THREE.MeshStandardMaterial).polygonOffset, true);

  kit.intersection.geometry.computeBoundingBox();
  const ib = kit.intersection.geometry.boundingBox!;
  assert.ok(Math.abs(ib.min.y) < 0.005);
  assert.ok(Math.abs(ib.max.y - 1) < 0.01);

  const layout = computeCityRoadNetworkLayout();
  assert.ok(layout.intersections.length >= 60);
  assert.ok(layout.straightSegments.length >= 400);
  assert.equal(
    layout.intersections.some((p) => p.x === 80 && p.z === -160),
    false,
    'Vadi Golu underwater intersection should be skipped',
  );

  const handle = buildInstancedCityRoadsFromPrototypes(
    kit,
    layout.intersections,
    layout.straightSegments,
  );
  assert.equal(handle.instancedMeshes.length, 2);
  assert.equal(handle.instancedMeshes[0].count, layout.intersections.length);
  assert.equal(handle.instancedMeshes[1].count, layout.straightSegments.length);
  handle.dispose();
});

test('FTH_BRIDGE_MODEL_URL, MOSQUE_MODEL_URL, normalizers, and curved Airport exit road align properly', () => {
  assert.equal(FTH_BRIDGE_MODEL_URL, '/models/fth_bridge.glb');
  assert.equal(MOSQUE_MODEL_URL, '/models/stylized_mosque.glb');

  // Verify bridge normalizer mirrors X and grounds underwater caissons
  const rawBridge = new THREE.Group();
  const roadGeo = new THREE.BoxGeometry(388, 0.4, 16);
  // Raw spans x = [-178..208] -> mirrored shifts to [119.8..320.5]
  roadGeo.translate(15, 0.2, 0);
  const roadMesh = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({ name: 'NewAtlas' }),
  );
  rawBridge.add(roadMesh);

  const normalizedBridge = normalizeLoadedFthBridgeGroup(rawBridge, true, 8);
  const bBox = new THREE.Box3().setFromObject(normalizedBridge);
  assert.ok(bBox.min.x >= 115 && bBox.min.x <= 125, `Bridge west end should land near x=120, got ${bBox.min.x}`);
  assert.ok(bBox.max.x >= 315, `Bridge east end should reach Airport Island, got ${bBox.max.x}`);
  assert.ok(bBox.min.y < -1, `Bridge tower caissons should extend into sea channel < -1m, got ${bBox.min.y}`);

  // Verify mosque normalizer scales to 22m width, grounds minY=0, and disables accidental alpha blending
  const rawMosque = new THREE.Group();
  const mosqueGeo = new THREE.BoxGeometry(324.8, 318.9, 220.2);
  mosqueGeo.translate(17, 151, 0); // offset center & minY = -8.45
  const mosqueMat = new THREE.MeshStandardMaterial({
    name: 'lambert2',
    transparent: true,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: new THREE.Texture(),
    emissiveIntensity: 1.0,
  });
  rawMosque.add(new THREE.Mesh(mosqueGeo, mosqueMat));

  const normalizedMosque = normalizeLoadedMosqueGroup(rawMosque, true, 8, 22);
  const mBox = new THREE.Box3().setFromObject(normalizedMosque);
  const mSize = new THREE.Vector3();
  const mCenter = new THREE.Vector3();
  mBox.getSize(mSize);
  mBox.getCenter(mCenter);
  assert.ok(Math.abs(mSize.x - 22) < 0.05);
  assert.ok(Math.abs(mCenter.x) < 0.02);
  assert.ok(Math.abs(mCenter.z) < 0.02);
  assert.ok(Math.abs(mBox.min.y) < 0.02);
  assert.equal(mosqueMat.transparent, false);
  assert.equal(mosqueMat.depthWrite, true);
  assert.ok(mosqueMat.emissiveIntensity <= 0.3);

  // Verify road layout connects bridge curved exit (316.75, 41.25) onto Apron (~344, 61)
  const layout = computeCityRoadNetworkLayout();
  assert.equal(
    layout.straightSegments.some((s) => s.x > 280 && s.x < 350 && Math.abs(s.z) < 2),
    false,
    'Old dead-end straight Airport z=0 road must be removed',
  );
  assert.equal(
    layout.straightSegments.some((s) => Math.abs(s.x - 316.75) < 1 && s.z > 41 && s.z < 50),
    true,
    'New Airport Island road should connect straight out of right-curving FTH Bridge exit',
  );
  assert.equal(
    layout.straightSegments.some((s) => s.x >= 340 && Math.abs(s.z - 61) < 2),
    true,
    'Curved Airport exit road should turn East onto the Airport Apron',
  );
});

test('PRISON_MODEL_URL and normalizeLoadedPrisonGroup hide West breach fences and reveal progressive dig state', () => {
  assert.equal(PRISON_MODEL_URL, '/models/low_poly_prison.glb');

  const rawPrison = new THREE.Group();
  const courtyardFloor = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.01, 0.2),
    new THREE.MeshStandardMaterial(),
  );
  courtyardFloor.name = 'PrisonFloor';
  const largeFence = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.02, 0.04),
    new THREE.MeshStandardMaterial(),
  );
  largeFence.name = 'SM_Large_Fence26';
  const smallFence = new THREE.Mesh(
    new THREE.BoxGeometry(0.01, 0.02, 0.02),
    new THREE.MeshStandardMaterial(),
  );
  smallFence.name = 'SM_Small_Fence8';
  rawPrison.add(courtyardFloor, largeFence, smallFence);

  const prisonHandle = normalizeLoadedPrisonGroup(rawPrison, false, 8, 180);
  assert.equal(prisonHandle.hiddenFenceCount, 2);
  assert.equal(largeFence.visible, false);
  assert.equal(smallFence.visible, false);

  const findBarrier = () =>
    prisonHandle.group.children.find(
      (ch) =>
        ch instanceof THREE.Mesh &&
        Math.abs(ch.position.x - -16.6) < 0.05 &&
        Math.abs(ch.position.z - 5.6) < 0.05 &&
        ch.geometry instanceof THREE.BoxGeometry &&
        Math.abs((ch.geometry.parameters.height ?? 0) - 3.4) < 0.1,
    ) as THREE.Mesh | undefined;

  const barrier = findBarrier();
  assert.ok(barrier !== undefined, 'Breakable West prison escape barrier should be created');
  assert.equal(barrier.visible, true);

  prisonHandle.setDigProgress(0.5);
  assert.equal(barrier.visible, true);

  prisonHandle.setDigProgress(1.0);
  assert.equal(barrier.visible, false, 'Breakable barrier must open once dig reaches 100%');
});
