import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  analyzeAndOptimizeCustomCarCockpit,
  normalizeLoadedCarGroup,
} from './modelLoader';
import { buildCarMesh, buildPlaneMesh, buildPoliceCarMesh } from './vehicleMesh';

function createMockCanvasDocument() {
  const noop = () => {};
  const gradStub = { addColorStop: noop };
  const ctxStub = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    arc: noop,
    moveTo: noop,
    lineTo: noop,
    stroke: noop,
    fill: noop,
    fillText: noop,
    createLinearGradient: () => gradStub,
    createRadialGradient: () => gradStub,
  };
  return {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => ctxStub,
    }),
  };
}

test('cockpit interior toggles visibility cleanly and turns steering wheel with steerAngle', () => {
  const prevDoc = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).document = createMockCanvasDocument();
  try {
    const rig = buildCarMesh('coupe', '#c81422', 'sport5', true, 'coupe_sport');

    assert.equal(rig.steeringWheelPivot.rotation.z, 0);

    // Activate cockpit view and turn right (KeyD -> negative steerAngle)
    rig.setCockpitActive(true);
    assert.equal(rig.hasProceduralCockpitVisible(), true);
    for (let i = 0; i < 40; i++) {
      rig.updateCockpit(-0.4, 120, true, 0.016);
    }
    assert.ok(
      rig.steeringWheelPivot.rotation.z > 1.2,
      `Right turn should rotate wheel clockwise (+Z), got ${rig.steeringWheelPivot.rotation.z}`,
    );

    // Turn left (KeyA -> positive steerAngle)
    for (let i = 0; i < 60; i++) {
      rig.updateCockpit(0.4, 80, false, 0.016);
    }
    assert.ok(
      rig.steeringWheelPivot.rotation.z < -1.2,
      `Left turn should rotate wheel counter-clockwise (-Z), got ${rig.steeringWheelPivot.rotation.z}`,
    );

    // Custom uploaded model: must NOT enable procedural cockpit, and must animate uploaded wheel instead
    const rawCustom = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 1.35, 4.65),
      new THREE.MeshStandardMaterial(),
    );
    const customWheelGeo = new THREE.TorusGeometry(0.16, 0.02, 8, 20);
    customWheelGeo.translate(0.36, 0.85, 0.36);
    const customWheel = new THREE.Mesh(customWheelGeo, new THREE.MeshStandardMaterial());
    customWheel.name = 'Direksiyon';
    rawCustom.add(hull, customWheel);

    const normalized = normalizeLoadedCarGroup(rawCustom, true);
    const meta = analyzeAndOptimizeCustomCarCockpit(normalized);

    rig.attachExternalModel(normalized, () => {}, meta);
    assert.equal(rig.hasProceduralCockpitVisible(), false);
    assert.equal(normalized.visible, true);

    for (let i = 0; i < 40; i++) {
      rig.updateCockpit(-0.35, 90, false, 0.016);
    }
    assert.equal(rig.hasProceduralCockpitVisible(), false);
    assert.ok((meta.steeringWheelPivot?.rotation.z ?? 0) > 1.0);

    // Repainting external GLB model updates untextured Body material color
    const bodyPaintMat = new THREE.MeshStandardMaterial({ color: 0x8e8e8b });
    bodyPaintMat.name = 'Body';
    const meganeStub = new THREE.Group();
    meganeStub.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.3, 4.4), bodyPaintMat));
    rig.attachExternalModel(meganeStub, () => {});
    rig.setPaintColor('#2563eb');
    assert.equal(bodyPaintMat.color.getHexString(), '2563eb');

    rig.setCockpitActive(false);
    rig.dispose();
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as Record<string, unknown>).document;
    } else {
      (globalThis as Record<string, unknown>).document = prevDoc;
    }
  }
});

test('police cruiser rig attaches Dodge Charger GLB model and shows siren strobes only during pursuit', () => {
  const prevDoc = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).document = createMockCanvasDocument();
  try {
    const rig = buildPoliceCarMesh(true);
    const proceduralGroup = rig.root.children[0] as THREE.Group;
    const sirenGlowGroup = rig.root.children[1] as THREE.Group;

    assert.equal(proceduralGroup.visible, true);
    assert.equal(sirenGlowGroup.visible, true);

    const extGroup = new THREE.Group();
    extGroup.name = 'dodge_charger_srt_police';
    let disposed = false;
    rig.attachExternalModel(extGroup, () => {
      disposed = true;
    });

    assert.equal(proceduralGroup.visible, false);
    assert.equal(sirenGlowGroup.visible, false);
    assert.ok(rig.root.children.includes(extGroup));

    // Patrolling keeps external car's own lightbar unblocked
    rig.updatePoliceLights(false, 0.5);
    assert.equal(sirenGlowGroup.visible, false);

    // Chasing activates red/blue strobe pods
    rig.updatePoliceLights(true, 0.1);
    assert.equal(sirenGlowGroup.visible, true);

    rig.dispose();
    assert.equal(disposed, true);
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as Record<string, unknown>).document;
    } else {
      (globalThis as Record<string, unknown>).document = prevDoc;
    }
  }
});

test('plane rig attaches CRJ-900 CityJet GLB model, hides procedural parts, and disposes cleanly', () => {
  const rig = buildPlaneMesh('airliner');
  const proceduralGroup = rig.root.children[0] as THREE.Group;
  assert.equal(proceduralGroup.visible, true);

  const jetGroup = new THREE.Group();
  jetGroup.name = 'crj900_cityjet';
  let disposed = false;
  rig.attachExternalModel(jetGroup, () => {
    disposed = true;
  });

  assert.equal(proceduralGroup.visible, false);
  assert.ok(rig.root.children.includes(jetGroup));

  rig.dispose();
  assert.equal(disposed, true);
});
