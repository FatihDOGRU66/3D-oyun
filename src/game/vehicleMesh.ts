import * as THREE from 'three';
import {
  CharacterAnimationController,
  findHumanoidBones,
} from './characterAnimator';
import { CustomCarCockpitMeta } from './modelLoader';
import { createBeamGradientTexture, createContactShadowTexture } from './textures';
import { CarModelId, CarVariant, PlaneVariant, RimStyle } from './types';

export interface VehicleVisualRig {
  root: THREE.Group;
  bodyTiltGroup: THREE.Group;
  driverDoorPivot: THREE.Group;
  frontWheelPivots: [THREE.Group, THREE.Group];
  wheelSpinMeshes: THREE.Group[];
  brakeLightMaterial: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh[];
  steeringWheelPivot: THREE.Group;
  setPaintColor: (hex: string) => void;
  setRimStyle: (style: RimStyle) => void;
  setCockpitActive: (active: boolean) => void;
  updateCockpit: (
    steerAngle: number,
    speedKmh: number,
    isDrifting: boolean,
    dt: number,
  ) => void;
  getCockpitEyeLocal: () => THREE.Vector3;
  hasProceduralCockpitVisible: () => boolean;
  attachExternalModel: (
    group: THREE.Group,
    disposeFn: () => void,
    cockpitMeta?: CustomCarCockpitMeta,
  ) => void;
  clearExternalModel: () => void;
  dispose: () => void;
}

export function buildCarMesh(
  variant: CarVariant,
  colorHex: string,
  rimStyle: RimStyle,
  isSoftwareGl: boolean,
  modelId: CarModelId = 'coupe_sport',
): VehicleVisualRig {
  const root = new THREE.Group();
  const bodyTiltGroup = new THREE.Group();
  root.add(bodyTiltGroup);

  const proceduralBodyGroup = new THREE.Group();
  bodyTiltGroup.add(proceduralBodyGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    metalness: 0.6,
    roughness: 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.85,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x14171f,
    metalness: 0.3,
    roughness: 0.62,
    envMapIntensity: 0.45,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x091322,
    metalness: 0.15,
    roughness: 0.12,
    clearcoat: 0.85,
    transparent: true,
    opacity: isSoftwareGl ? 0.82 : 0.88,
    envMapIntensity: 0.8,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe3ee,
    metalness: 0.92,
    roughness: 0.18,
    envMapIntensity: 1.0,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    metalness: 0.04,
    roughness: 0.9,
    envMapIntensity: 0.2,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xff3322,
    metalness: 0.4,
    roughness: 0.4,
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xf0f9ff,
    emissive: 0xd8f3ff,
    emissiveIntensity: 1.5,
    roughness: 0.1,
  });
  const brakeLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xff1122,
    emissive: 0xff0022,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });
  const beamTex = createBeamGradientTexture();
  textures.push(beamTex);
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  materials.push(
    paintMat,
    carbonMat,
    glassMat,
    chromeMat,
    tireMat,
    caliperMat,
    headLightMat,
    brakeLightMaterial,
    beamMat,
  );

  const isSuv =
    variant === 'suv' || modelId === 'opel_mokka' || modelId === 'hyundai_ix35';
  const isWedge = modelId === 'shadow_aventador';
  const isWideGt = modelId === 'midnight_motorsport';
  const isExecutive = modelId === 'mercedes_elegance';

  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.22, 0.22);
  bodyShape.lineTo(2.26, 0.22);
  bodyShape.lineTo(2.34, isWedge ? 0.34 : 0.4);
  bodyShape.lineTo(2.28, isSuv ? 0.8 : isWedge ? 0.5 : 0.62);
  bodyShape.lineTo(1.25, isSuv ? 0.92 : isWedge ? 0.66 : 0.78);
  bodyShape.lineTo(0.85, isSuv ? 0.98 : isWedge ? 0.72 : 0.84);
  bodyShape.lineTo(-1.35, isSuv ? 0.98 : isWedge ? 0.78 : 0.84);
  bodyShape.lineTo(-2.26, isSuv ? 0.92 : isWedge ? 0.74 : 0.76);
  bodyShape.lineTo(-2.32, 0.34);
  bodyShape.closePath();

  const chassisGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: isWideGt || isWedge ? 1.98 : 1.84,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  chassisGeo.center();
  chassisGeo.rotateY(-Math.PI / 2);
  geometries.push(chassisGeo);

  const chassisMesh = new THREE.Mesh(chassisGeo, paintMat);
  chassisMesh.position.set(0, isSuv ? 0.66 : isWedge ? 0.48 : 0.56, 0);
  chassisMesh.castShadow = !isSoftwareGl;
  chassisMesh.receiveShadow = true;
  proceduralBodyGroup.add(chassisMesh);

  // Cabin Greenhouse
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(isSuv ? -1.95 : isExecutive ? -1.55 : -1.45, 0.0);
  cabinShape.lineTo(isWedge ? 1.15 : 0.95, 0.0);
  cabinShape.lineTo(isWedge ? 0.15 : 0.32, isSuv ? 0.52 : isWedge ? 0.36 : 0.44);
  cabinShape.lineTo(
    isSuv ? -1.7 : isExecutive ? -1.02 : -0.88,
    isSuv ? 0.52 : isWedge ? 0.36 : 0.44,
  );
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.46,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  cabinGeo.center();
  cabinGeo.rotateY(-Math.PI / 2);
  geometries.push(cabinGeo);

  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.position.set(0, isSuv ? 1.26 : isWedge ? 0.92 : 1.04, isSuv ? -0.35 : -0.22);
  cabinMesh.castShadow = !isSoftwareGl;
  proceduralBodyGroup.add(cabinMesh);

  const roofGeo = new THREE.BoxGeometry(1.42, 0.06, isSuv ? 2.0 : isExecutive ? 1.38 : 1.24);
  geometries.push(roofGeo);
  const roofMesh = new THREE.Mesh(roofGeo, paintMat);
  roofMesh.position.set(0, isSuv ? 1.56 : isWedge ? 1.12 : 1.28, isSuv ? -0.45 : -0.32);
  proceduralBodyGroup.add(roofMesh);

  // Animated Driver Door Pivot (left side, opens during enter/exit animation)
  const driverDoorPivot = new THREE.Group();
  driverDoorPivot.position.set(-0.96, isSuv ? 0.64 : 0.58, 0.62);
  const doorGeo = new THREE.BoxGeometry(0.08, 0.48, 1.15);
  geometries.push(doorGeo);
  const doorMesh = new THREE.Mesh(doorGeo, paintMat);
  doorMesh.position.set(0, 0, -0.58);
  driverDoorPivot.add(doorMesh);
  proceduralBodyGroup.add(driverDoorPivot);

  // Model-Specific Distinct Silhouette & Accents
  if (variant === 'coupe' || variant === 'muscle' || isWideGt) {
    const wingGeo = new THREE.BoxGeometry(isWideGt ? 2.08 : 1.92, 0.05, isWideGt ? 0.34 : 0.28);
    const pylonGeo = new THREE.BoxGeometry(0.06, isWideGt ? 0.34 : 0.24, 0.18);
    geometries.push(wingGeo, pylonGeo);
    const wing = new THREE.Mesh(wingGeo, carbonMat);
    wing.position.set(0, isWideGt ? 1.16 : 1.07, -2.14);
    wing.rotation.x = 0.08;
    const pL = new THREE.Mesh(pylonGeo, carbonMat);
    pL.position.set(-0.56, isWideGt ? 0.99 : 0.94, -2.12);
    const pR = new THREE.Mesh(pylonGeo, carbonMat);
    pR.position.set(0.56, isWideGt ? 0.99 : 0.94, -2.12);
    proceduralBodyGroup.add(wing, pL, pR);
  }
  if (modelId === 'opel_mokka' || modelId === 'hyundai_ix35') {
    const railGeo = new THREE.BoxGeometry(0.08, 0.08, 1.95);
    const skirtGeo = new THREE.BoxGeometry(2.04, 0.16, 4.4);
    const skidGeo = new THREE.BoxGeometry(1.4, 0.12, 0.16);
    geometries.push(railGeo, skirtGeo, skidGeo);
    [-0.6, 0.6].forEach((rx) => {
      const rail = new THREE.Mesh(railGeo, modelId === 'opel_mokka' ? carbonMat : chromeMat);
      rail.position.set(rx, 1.62, -0.45);
      proceduralBodyGroup.add(rail);
    });
    const cladding = new THREE.Mesh(skirtGeo, carbonMat);
    cladding.position.set(0, 0.3, 0);
    const frontSkid = new THREE.Mesh(skidGeo, chromeMat);
    frontSkid.position.set(0, 0.28, 2.3);
    proceduralBodyGroup.add(cladding, frontSkid);
  }
  if (isExecutive) {
    const chromeBarGeo = new THREE.BoxGeometry(1.32, 0.28, 0.1);
    const ornamentGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.14, 12);
    const trimGeo = new THREE.BoxGeometry(1.98, 0.04, 3.6);
    geometries.push(chromeBarGeo, ornamentGeo, trimGeo);
    const chromeGrille = new THREE.Mesh(chromeBarGeo, chromeMat);
    chromeGrille.position.set(0, 0.5, 2.34);
    const starOrnament = new THREE.Mesh(ornamentGeo, chromeMat);
    starOrnament.position.set(0, 0.82, 2.15);
    const sideTrim = new THREE.Mesh(trimGeo, chromeMat);
    sideTrim.position.set(0, 0.56, -0.1);
    proceduralBodyGroup.add(chromeGrille, starOrnament, sideTrim);
  }
  if (isWedge) {
    const neonMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    materials.push(neonMat);
    const neonStripGeo = new THREE.BoxGeometry(2.08, 0.045, 3.5);
    const louverGeo = new THREE.BoxGeometry(1.22, 0.04, 0.22);
    geometries.push(neonStripGeo, louverGeo);
    const neonSkirt = new THREE.Mesh(neonStripGeo, neonMat);
    neonSkirt.position.set(0, 0.24, 0);
    proceduralBodyGroup.add(neonSkirt);
    [-1.1, -1.42, -1.74].forEach((lz) => {
      const louver = new THREE.Mesh(louverGeo, carbonMat);
      louver.position.set(0, 0.88, lz);
      louver.rotation.x = 0.22;
      proceduralBodyGroup.add(louver);
    });
  }
  if (variant === 'taxi') {
    const taxiSignGeo = new THREE.BoxGeometry(0.65, 0.22, 0.3);
    const taxiMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 1.2,
    });
    geometries.push(taxiSignGeo);
    materials.push(taxiMat);
    const sign = new THREE.Mesh(taxiSignGeo, taxiMat);
    sign.position.set(0, 1.42, -0.2);
    proceduralBodyGroup.add(sign);
  }

  // Front Splitter, Grille, Diffuser & Mirrors
  const splitterGeo = new THREE.BoxGeometry(isWideGt ? 2.12 : 1.98, 0.07, 0.48);
  const grilleGeo = new THREE.BoxGeometry(1.22, 0.19, 0.08);
  const diffuserGeo = new THREE.BoxGeometry(1.76, 0.14, 0.22);
  const mirrorGeo = new THREE.BoxGeometry(0.22, 0.09, 0.14);
  const exhaustGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.22, 12);
  exhaustGeo.rotateX(Math.PI / 2);
  geometries.push(splitterGeo, grilleGeo, diffuserGeo, mirrorGeo, exhaustGeo);

  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.23, 2.22);
  const grille = new THREE.Mesh(grilleGeo, carbonMat);
  grille.position.set(0, 0.45, 2.34);
  const diffuser = new THREE.Mesh(diffuserGeo, carbonMat);
  diffuser.position.set(0, 0.26, -2.28);
  const mirrorL = new THREE.Mesh(mirrorGeo, paintMat);
  mirrorL.position.set(-0.98, isSuv ? 1.04 : 0.94, 0.52);
  const mirrorR = new THREE.Mesh(mirrorGeo, paintMat);
  mirrorR.position.set(0.98, isSuv ? 1.04 : 0.94, 0.52);
  proceduralBodyGroup.add(splitter, grille, diffuser, mirrorL, mirrorR);

  [-0.58, -0.42, 0.42, 0.58].forEach((ex) => {
    const pipe = new THREE.Mesh(exhaustGeo, chromeMat);
    pipe.position.set(ex, 0.26, -2.36);
    proceduralBodyGroup.add(pipe);
  });

  // Headlights & Brake Bar
  const hlGeo = new THREE.BoxGeometry(0.42, 0.11, 0.08);
  const tailBarGeo = new THREE.BoxGeometry(1.78, 0.1, 0.07);
  const beamGeo = new THREE.PlaneGeometry(2.4, 8.5);
  beamGeo.rotateX(-Math.PI / 2);
  geometries.push(hlGeo, tailBarGeo, beamGeo);

  const hlL = new THREE.Mesh(hlGeo, headLightMat);
  hlL.position.set(-0.68, isSuv ? 0.64 : 0.55, 2.33);
  const hlR = new THREE.Mesh(hlGeo, headLightMat);
  hlR.position.set(0.68, isSuv ? 0.64 : 0.55, 2.33);
  const tailBar = new THREE.Mesh(tailBarGeo, brakeLightMaterial);
  tailBar.position.set(0, isSuv ? 0.72 : 0.64, -2.33);
  proceduralBodyGroup.add(hlL, hlR, tailBar);

  const headlightBeams: THREE.Mesh[] = [];
  [-0.68, 0.68].forEach((bx) => {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bx, 0.035, 6.7);
    bodyTiltGroup.add(beam);
    headlightBeams.push(beam);
  });

  // Wheels + Switchable Rim Styles
  const tireGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.27, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const rimBarrelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.28, 16);
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.29, 0.42, 0.045);
  const thinSpokeGeo = new THREE.BoxGeometry(0.29, 0.44, 0.024);
  const hexDiskGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.29, 6);
  hexDiskGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.3, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.12, 0.16, 0.1);
  geometries.push(tireGeo, rimBarrelGeo, spokeGeo, thinSpokeGeo, hexDiskGeo, hubGeo, caliperGeo);

  const wheelSpecs = [
    { x: -0.96, y: 0.35, z: 1.38, isFront: true },
    { x: 0.96, y: 0.35, z: 1.38, isFront: true },
    { x: -0.96, y: 0.35, z: -1.35, isFront: false },
    { x: 0.96, y: 0.35, z: -1.35, isFront: false },
  ];

  const frontPivots: THREE.Group[] = [];
  const wheelSpinMeshes: THREE.Group[] = [];
  const rimContainers: THREE.Group[] = [];

  const populateRim = (container: THREE.Group, style: RimStyle) => {
    while (container.children.length > 0) {
      container.remove(container.children[0]);
    }
    const barrel = new THREE.Mesh(rimBarrelGeo, carbonMat);
    container.add(barrel);

    if (style === 'sport5') {
      for (let s = 0; s < 5; s++) {
        const sp = new THREE.Mesh(spokeGeo, chromeMat);
        sp.rotation.x = (s * Math.PI) / 5;
        container.add(sp);
      }
    } else if (style === 'turbine') {
      for (let s = 0; s < 8; s++) {
        const sp = new THREE.Mesh(thinSpokeGeo, chromeMat);
        sp.rotation.x = (s * Math.PI) / 8;
        sp.rotation.y = 0.22;
        container.add(sp);
      }
    } else if (style === 'mesh') {
      for (let s = 0; s < 10; s++) {
        const sp = new THREE.Mesh(thinSpokeGeo, chromeMat);
        sp.rotation.x = (s * Math.PI) / 10;
        container.add(sp);
      }
    } else {
      // star / hex
      const hex = new THREE.Mesh(hexDiskGeo, chromeMat);
      container.add(hex);
    }

    const hub = new THREE.Mesh(hubGeo, chromeMat);
    container.add(hub);
  };

  const wheelPivotContainers: THREE.Group[] = [];
  wheelSpecs.forEach((spec) => {
    const pivot = new THREE.Group();
    pivot.position.set(spec.x, spec.y, spec.z);
    root.add(pivot);
    wheelPivotContainers.push(pivot);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(spec.x < 0 ? 0.06 : -0.06, 0.08, -0.1);
    pivot.add(caliper);

    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = !isSoftwareGl;
    spinGroup.add(tire);

    const rimGroup = new THREE.Group();
    populateRim(rimGroup, rimStyle);
    spinGroup.add(rimGroup);
    rimContainers.push(rimGroup);

    wheelSpinMeshes.push(spinGroup);
    if (spec.isFront) {
      frontPivots.push(pivot);
    }
  });

  // Contact shadow disc
  const shadowTex = createContactShadowTexture();
  textures.push(shadowTex);
  const contactMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  materials.push(contactMat);
  const contactGeo = new THREE.PlaneGeometry(3.2, 5.6);
  contactGeo.rotateX(-Math.PI / 2);
  geometries.push(contactGeo);
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.position.set(0, 0.02, 0);
  root.add(contactShadow);

  // ── 3D COCKPIT INTERIOR RIG (shown when CameraMode === 'cockpit') ──
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  bodyTiltGroup.add(cockpitGroup);

  const dashLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x11161f,
    metalness: 0.08,
    roughness: 0.78,
    envMapIntensity: 0.4,
  });
  const dashTrimMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.85,
    roughness: 0.24,
    envMapIntensity: 0.9,
  });
  const wheelAlcantaraMat = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    metalness: 0.06,
    roughness: 0.72,
  });
  const topMarkerMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0xc2410c,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const cockpitAccentMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.25,
    roughness: 0.25,
  });
  const cockpitDriftLedMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x0f172a,
    emissiveIntensity: 0.4,
    roughness: 0.3,
  });
  const mirrorReflectMat = new THREE.MeshStandardMaterial({
    color: 0x8fa8c8,
    metalness: 0.95,
    roughness: 0.08,
    envMapIntensity: 1.2,
  });
  const sunStripMat = new THREE.MeshBasicMaterial({
    color: 0x050811,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  materials.push(
    dashLeatherMat,
    dashTrimMat,
    wheelAlcantaraMat,
    topMarkerMat,
    cockpitAccentMat,
    cockpitDriftLedMat,
    mirrorReflectMat,
    sunStripMat,
  );

  // Sculpted Hood & Fender Ridges visible through windshield
  const cockpitHoodGeo = new THREE.BoxGeometry(1.48, 0.07, 1.38);
  const cockpitDomeGeo = new THREE.BoxGeometry(0.46, 0.04, 1.05);
  const cockpitFenderGeo = new THREE.BoxGeometry(0.24, 0.08, 1.32);
  geometries.push(cockpitHoodGeo, cockpitDomeGeo, cockpitFenderGeo);

  const cockpitHood = new THREE.Mesh(cockpitHoodGeo, paintMat);
  cockpitHood.position.set(0, 0.815, 1.54);
  cockpitHood.rotation.x = 0.045;
  const cockpitDome = new THREE.Mesh(cockpitDomeGeo, carbonMat);
  cockpitDome.position.set(0, 0.85, 1.56);
  cockpitDome.rotation.x = 0.045;
  const fenderL = new THREE.Mesh(cockpitFenderGeo, paintMat);
  fenderL.position.set(0.82, 0.835, 1.54);
  fenderL.rotation.x = 0.045;
  const fenderR = new THREE.Mesh(cockpitFenderGeo, paintMat);
  fenderR.position.set(-0.82, 0.835, 1.54);
  fenderR.rotation.x = 0.045;
  cockpitGroup.add(cockpitHood, cockpitDome, fenderL, fenderR);

  // Upper & Lower Dashboard + Center Console + Shifter
  const dashTopGeo = new THREE.BoxGeometry(1.78, 0.14, 0.42);
  const dashLowerGeo = new THREE.BoxGeometry(1.74, 0.36, 0.28);
  const dashTrimGeo = new THREE.BoxGeometry(1.66, 0.025, 0.03);
  const binnacleHoodGeo = new THREE.BoxGeometry(0.44, 0.16, 0.2);
  const consoleGeo = new THREE.BoxGeometry(0.32, 0.38, 0.72);
  const shifterStalkGeo = new THREE.CylinderGeometry(0.014, 0.022, 0.14, 10);
  const shifterKnobGeo = new THREE.SphereGeometry(0.03, 12, 10);
  geometries.push(
    dashTopGeo,
    dashLowerGeo,
    dashTrimGeo,
    binnacleHoodGeo,
    consoleGeo,
    shifterStalkGeo,
    shifterKnobGeo,
  );

  const dashTop = new THREE.Mesh(dashTopGeo, dashLeatherMat);
  dashTop.position.set(0, 0.81, 0.72);
  dashTop.rotation.x = 0.1;
  const dashLower = new THREE.Mesh(dashLowerGeo, dashLeatherMat);
  dashLower.position.set(0, 0.61, 0.64);
  const dashTrim = new THREE.Mesh(dashTrimGeo, dashTrimMat);
  dashTrim.position.set(0, 0.74, 0.50);
  const dashLedStrip = new THREE.Mesh(dashTrimGeo, cockpitAccentMat);
  dashLedStrip.scale.set(0.95, 0.45, 0.7);
  dashLedStrip.position.set(0, 0.72, 0.49);

  // Open U-shaped instrument binnacle cowl so dials & needles are completely unobstructed
  const binnacleTopGeo = new THREE.BoxGeometry(0.42, 0.024, 0.14);
  const binnacleSideGeo = new THREE.BoxGeometry(0.028, 0.15, 0.14);
  geometries.push(binnacleTopGeo, binnacleSideGeo);
  const binnacleTop = new THREE.Mesh(binnacleTopGeo, dashLeatherMat);
  binnacleTop.position.set(0.36, 1.005, 0.55);
  binnacleTop.rotation.x = 0.08;
  const binnacleSideL = new THREE.Mesh(binnacleSideGeo, dashLeatherMat);
  binnacleSideL.position.set(0.556, 0.925, 0.55);
  const binnacleSideR = new THREE.Mesh(binnacleSideGeo, dashLeatherMat);
  binnacleSideR.position.set(0.164, 0.925, 0.55);

  const centerConsole = new THREE.Mesh(consoleGeo, dashLeatherMat);
  centerConsole.position.set(-0.04, 0.52, 0.28);
  const shifterStalk = new THREE.Mesh(shifterStalkGeo, dashTrimMat);
  shifterStalk.position.set(-0.02, 0.75, 0.26);
  shifterStalk.rotation.x = -0.14;
  const shifterKnob = new THREE.Mesh(shifterKnobGeo, carbonMat);
  shifterKnob.position.set(-0.02, 0.82, 0.24);
  cockpitGroup.add(
    dashTop,
    dashLower,
    dashTrim,
    dashLedStrip,
    binnacleTop,
    binnacleSideL,
    binnacleSideR,
    centerConsole,
    shifterStalk,
    shifterKnob,
  );

  // Instrument Cluster Dial Face + Live 3D Speed & RPM Needles + Drift Bar
  let clusterTex: THREE.CanvasTexture | null = null;
  let navTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const cCanvas = document.createElement('canvas');
    cCanvas.width = 512;
    cCanvas.height = 224;
    const cCtx = cCanvas.getContext('2d');
    if (cCtx) {
      cCtx.fillStyle = '#060a13';
      cCtx.fillRect(0, 0, 512, 224);

      const drawGauge = (
        cx: number,
        cy: number,
        r: number,
        labels: string[],
        unit: string,
        accent: string,
      ) => {
        cCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        cCtx.lineWidth = 4;
        cCtx.beginPath();
        cCtx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
        cCtx.stroke();

        const steps = labels.length - 1;
        for (let i = 0; i <= steps * 2; i++) {
          const t = i / (steps * 2);
          const ang = Math.PI * 0.75 + t * Math.PI * 1.5;
          const major = i % 2 === 0;
          const rOut = r - 4;
          const rIn = major ? r - 18 : r - 11;
          cCtx.strokeStyle = t > 0.78 ? '#ef4444' : major ? '#f8fafc' : '#64748b';
          cCtx.lineWidth = major ? 3 : 1.5;
          cCtx.beginPath();
          cCtx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
          cCtx.lineTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
          cCtx.stroke();

          if (major) {
            const lbl = labels[i / 2];
            const lr = r - 31;
            cCtx.fillStyle = t > 0.78 ? '#fca5a5' : '#e2e8f0';
            cCtx.font = 'bold 14px system-ui, sans-serif';
            cCtx.textAlign = 'center';
            cCtx.textBaseline = 'middle';
            cCtx.fillText(lbl, cx + Math.cos(ang) * lr, cy + Math.sin(ang) * lr);
          }
        }
        cCtx.fillStyle = accent;
        cCtx.font = 'bold 12px system-ui, sans-serif';
        cCtx.textAlign = 'center';
        cCtx.fillText(unit, cx, cy + 36);
      };

      drawGauge(128, 118, 86, ['0', '1', '2', '3', '4', '5', '6', '7', '8'], 'x1000 RPM', '#38bdf8');
      drawGauge(384, 118, 86, ['0', '40', '80', '120', '160', '200', '240'], 'KM/H', '#2dd4bf');

      cCtx.fillStyle = '#0f172a';
      cCtx.fillRect(222, 62, 68, 110);
      cCtx.strokeStyle = '#1e293b';
      cCtx.lineWidth = 2;
      cCtx.strokeRect(222, 62, 68, 110);
      cCtx.fillStyle = '#38bdf8';
      cCtx.font = 'bold 11px system-ui, sans-serif';
      cCtx.textAlign = 'center';
      cCtx.fillText('SPORT', 256, 86);
      cCtx.fillStyle = '#94a3b8';
      cCtx.font = 'bold 10px system-ui, sans-serif';
      cCtx.fillText('OTOMATİK', 256, 154);
    }
    clusterTex = new THREE.CanvasTexture(cCanvas);
    clusterTex.colorSpace = THREE.SRGBColorSpace;
    textures.push(clusterTex);

    const nCanvas = document.createElement('canvas');
    nCanvas.width = 256;
    nCanvas.height = 144;
    const nCtx = nCanvas.getContext('2d');
    if (nCtx) {
      nCtx.fillStyle = '#07111e';
      nCtx.fillRect(0, 0, 256, 144);
      nCtx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
      nCtx.lineWidth = 1;
      for (let gx = 0; gx <= 256; gx += 24) {
        nCtx.beginPath();
        nCtx.moveTo(gx, 0);
        nCtx.lineTo(gx, 144);
        nCtx.stroke();
      }
      for (let gy = 0; gy <= 144; gy += 24) {
        nCtx.beginPath();
        nCtx.moveTo(0, gy);
        nCtx.lineTo(256, gy);
        nCtx.stroke();
      }
      nCtx.strokeStyle = '#0ea5e9';
      nCtx.lineWidth = 4;
      nCtx.beginPath();
      nCtx.moveTo(40, 128);
      nCtx.lineTo(118, 72);
      nCtx.lineTo(186, 48);
      nCtx.lineTo(222, 16);
      nCtx.stroke();
      nCtx.fillStyle = '#22d3ee';
      nCtx.beginPath();
      nCtx.arc(118, 72, 6, 0, Math.PI * 2);
      nCtx.fill();
      nCtx.fillStyle = '#e2e8f0';
      nCtx.font = 'bold 13px system-ui, sans-serif';
      nCtx.fillText('STREET LIFE NAV', 14, 24);
      nCtx.fillStyle = '#fbbf24';
      nCtx.font = 'bold 11px system-ui, sans-serif';
      nCtx.fillText('ŞEHİR MERKEZİ · GPS AKTİF', 14, 130);
    }
    navTex = new THREE.CanvasTexture(nCanvas);
    navTex.colorSpace = THREE.SRGBColorSpace;
    textures.push(navTex);
  }

  const clusterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clusterTex ?? undefined,
    emissive: 0xffffff,
    emissiveMap: clusterTex ?? undefined,
    emissiveIntensity: 0.72,
    roughness: 0.35,
  });
  const navScreenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: navTex ?? undefined,
    emissive: 0xffffff,
    emissiveMap: navTex ?? undefined,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const needleGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0xff4500,
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });
  materials.push(clusterMat, navScreenMat, needleGlowMat);

  const clusterGroup = new THREE.Group();
  clusterGroup.position.set(0.36, 0.92, 0.56);
  clusterGroup.rotation.y = Math.PI;
  clusterGroup.rotation.x = -0.12;
  cockpitGroup.add(clusterGroup);

  const clusterPlaneGeo = new THREE.PlaneGeometry(0.35, 0.152);
  const needleGeo = new THREE.BoxGeometry(0.006, 0.046, 0.005);
  needleGeo.translate(0, 0.021, 0);
  const needleCapGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.008, 12);
  needleCapGeo.rotateX(Math.PI / 2);
  const driftBarGeo = new THREE.BoxGeometry(0.28, 0.012, 0.006);
  geometries.push(clusterPlaneGeo, needleGeo, needleCapGeo, driftBarGeo);

  const clusterPanel = new THREE.Mesh(clusterPlaneGeo, clusterMat);
  clusterGroup.add(clusterPanel);

  const rpmNeedlePivot = new THREE.Group();
  rpmNeedlePivot.position.set(-0.088, -0.004, 0.005);
  rpmNeedlePivot.add(
    new THREE.Mesh(needleGeo, needleGlowMat),
    new THREE.Mesh(needleCapGeo, dashTrimMat),
  );
  const speedNeedlePivot = new THREE.Group();
  speedNeedlePivot.position.set(0.088, -0.004, 0.005);
  speedNeedlePivot.add(
    new THREE.Mesh(needleGeo, needleGlowMat),
    new THREE.Mesh(needleCapGeo, dashTrimMat),
  );
  const driftBarMesh = new THREE.Mesh(driftBarGeo, cockpitDriftLedMat);
  driftBarMesh.position.set(0, 0.066, 0.005);
  clusterGroup.add(rpmNeedlePivot, speedNeedlePivot, driftBarMesh);

  // Center Infotainment Screen (flush & clearly visible atop center dash)
  const navBezelGeo = new THREE.BoxGeometry(0.29, 0.17, 0.024);
  const navFaceGeo = new THREE.PlaneGeometry(0.265, 0.148);
  geometries.push(navBezelGeo, navFaceGeo);
  const navMount = new THREE.Group();
  navMount.position.set(-0.06, 0.92, 0.56);
  navMount.rotation.y = Math.PI - 0.18;
  const navBezel = new THREE.Mesh(navBezelGeo, carbonMat);
  const navFace = new THREE.Mesh(navFaceGeo, navScreenMat);
  navFace.position.set(0, 0, 0.013);
  navMount.add(navBezel, navFace);
  cockpitGroup.add(navMount);

  // Interactive 3D Sport Steering Wheel & Column
  const steeringMount = new THREE.Group();
  steeringMount.position.set(0.36, 0.86, 0.36);
  steeringMount.rotation.x = 0.28;
  cockpitGroup.add(steeringMount);

  const colGeo = new THREE.CylinderGeometry(0.036, 0.044, 0.24, 14);
  colGeo.rotateX(Math.PI / 2);
  const stalkGeo = new THREE.BoxGeometry(0.11, 0.014, 0.014);
  const wheelRimGeo = new THREE.TorusGeometry(0.155, 0.02, 14, 36);
  const markerGeo = new THREE.TorusGeometry(0.155, 0.0225, 12, 10, 0.28);
  const spokeHGeo = new THREE.BoxGeometry(0.29, 0.028, 0.016);
  const spokeVGeo = new THREE.BoxGeometry(0.032, 0.145, 0.016);
  const hubCenterGeo = new THREE.CylinderGeometry(0.056, 0.058, 0.03, 18);
  hubCenterGeo.rotateX(Math.PI / 2);
  const emblemGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.034, 14);
  emblemGeo.rotateX(Math.PI / 2);
  const paddleGeo = new THREE.BoxGeometry(0.022, 0.072, 0.008);
  geometries.push(
    colGeo,
    stalkGeo,
    wheelRimGeo,
    markerGeo,
    spokeHGeo,
    spokeVGeo,
    hubCenterGeo,
    emblemGeo,
    paddleGeo,
  );

  const columnMesh = new THREE.Mesh(colGeo, dashLeatherMat);
  columnMesh.position.set(0, 0, 0.12);
  const stalkL = new THREE.Mesh(stalkGeo, carbonMat);
  stalkL.position.set(0.08, 0.015, 0.055);
  stalkL.rotation.z = 0.16;
  const stalkR = new THREE.Mesh(stalkGeo, carbonMat);
  stalkR.position.set(-0.08, 0.015, 0.055);
  stalkR.rotation.z = -0.16;
  steeringMount.add(columnMesh, stalkL, stalkR);

  const steeringWheelPivot = new THREE.Group();
  steeringMount.add(steeringWheelPivot);

  const wheelRim = new THREE.Mesh(wheelRimGeo, wheelAlcantaraMat);
  const topMarker = new THREE.Mesh(markerGeo, topMarkerMat);
  topMarker.rotation.z = Math.PI / 2 - 0.14;
  const spokeHoriz = new THREE.Mesh(spokeHGeo, dashTrimMat);
  const spokeBottom = new THREE.Mesh(spokeVGeo, dashTrimMat);
  spokeBottom.position.set(0, -0.075, 0);
  const wheelHub = new THREE.Mesh(hubCenterGeo, dashLeatherMat);
  const wheelEmblem = new THREE.Mesh(emblemGeo, cockpitAccentMat);
  const paddleL = new THREE.Mesh(paddleGeo, dashTrimMat);
  paddleL.position.set(0.092, 0.02, 0.026);
  const paddleR = new THREE.Mesh(paddleGeo, dashTrimMat);
  paddleR.position.set(-0.092, 0.02, 0.026);

  steeringWheelPivot.add(
    wheelRim,
    topMarker,
    spokeHoriz,
    spokeBottom,
    wheelHub,
    wheelEmblem,
    paddleL,
    paddleR,
  );

  // A-Pillars (leaning BACK toward roof header), Roof Header, Sun Visor, Door Sills & Mirrors
  const pillarGeo = new THREE.BoxGeometry(0.056, 0.92, 0.066);
  const headerGeo = new THREE.BoxGeometry(1.66, 0.08, 0.24);
  const sunStripGeo = new THREE.PlaneGeometry(1.58, 0.13);
  const doorSillGeo = new THREE.BoxGeometry(0.09, 0.12, 1.05);
  const intMirrorGeo = new THREE.BoxGeometry(0.21, 0.058, 0.028);
  const intMirrorGlassGeo = new THREE.PlaneGeometry(0.19, 0.044);
  const wingArmGeo = new THREE.BoxGeometry(0.14, 0.04, 0.05);
  const wingShellGeo = new THREE.BoxGeometry(0.20, 0.105, 0.09);
  const wingMirrorGlassGeo = new THREE.PlaneGeometry(0.175, 0.082);
  geometries.push(
    pillarGeo,
    headerGeo,
    sunStripGeo,
    doorSillGeo,
    intMirrorGeo,
    intMirrorGlassGeo,
    wingArmGeo,
    wingShellGeo,
    wingMirrorGlassGeo,
  );

  const pillarL = new THREE.Mesh(pillarGeo, dashLeatherMat);
  pillarL.position.set(0.81, 1.13, 0.49);
  pillarL.rotation.x = -0.76;
  pillarL.rotation.z = -0.07;
  const pillarR = new THREE.Mesh(pillarGeo, dashLeatherMat);
  pillarR.position.set(-0.81, 1.13, 0.49);
  pillarR.rotation.x = -0.76;
  pillarR.rotation.z = 0.07;

  const roofHeader = new THREE.Mesh(headerGeo, dashLeatherMat);
  roofHeader.position.set(0, 1.44, 0.16);
  const sunStrip = new THREE.Mesh(sunStripGeo, sunStripMat);
  sunStrip.position.set(0, 1.38, 0.21);
  sunStrip.rotation.y = Math.PI;
  sunStrip.rotation.x = 0.65;

  const doorSillL = new THREE.Mesh(doorSillGeo, dashLeatherMat);
  doorSillL.position.set(0.88, 0.77, 0.30);
  const doorSillR = new THREE.Mesh(doorSillGeo, dashLeatherMat);
  doorSillR.position.set(-0.88, 0.77, 0.30);

  const intMirror = new THREE.Mesh(intMirrorGeo, carbonMat);
  intMirror.position.set(0.0, 1.35, 0.25);
  const intMirrorGlass = new THREE.Mesh(intMirrorGlassGeo, mirrorReflectMat);
  intMirrorGlass.position.set(0.0, 1.35, 0.234);
  intMirrorGlass.rotation.y = Math.PI;

  // Left & Right Exterior Wing Mirrors visible beside the A-pillar bases
  const wingArmL = new THREE.Mesh(wingArmGeo, carbonMat);
  wingArmL.position.set(0.93, 0.89, 0.58);
  const wingShellL = new THREE.Mesh(wingShellGeo, paintMat);
  wingShellL.position.set(1.02, 0.91, 0.58);
  const wingGlassL = new THREE.Mesh(wingMirrorGlassGeo, mirrorReflectMat);
  wingGlassL.position.set(1.02, 0.91, 0.533);
  wingGlassL.rotation.y = Math.PI + 0.14;

  const wingArmR = new THREE.Mesh(wingArmGeo, carbonMat);
  wingArmR.position.set(-0.93, 0.89, 0.58);
  const wingShellR = new THREE.Mesh(wingShellGeo, paintMat);
  wingShellR.position.set(-1.02, 0.91, 0.58);
  const wingGlassR = new THREE.Mesh(wingMirrorGlassGeo, mirrorReflectMat);
  wingGlassR.position.set(-1.02, 0.91, 0.533);
  wingGlassR.rotation.y = Math.PI - 0.18;

  cockpitGroup.add(
    pillarL,
    pillarR,
    roofHeader,
    sunStrip,
    doorSillL,
    doorSillR,
    intMirror,
    intMirrorGlass,
    wingArmL,
    wingShellL,
    wingGlassL,
    wingArmR,
    wingShellR,
    wingGlassR,
  );

  let isCockpitMode = false;
  let cockpitSpeedDisplay = 0;
  let cockpitRpmDisplay = 0.12;
  const defaultCockpitEye = new THREE.Vector3(0.36, 1.11, -0.18);

  let externalGroup: THREE.Group | null = null;
  let externalDispose: (() => void) | null = null;
  let externalCockpitMeta: CustomCarCockpitMeta | null = null;
  let externalPaintMats: THREE.MeshStandardMaterial[] = [];

  const restoreExternalCockpitAdjustments = () => {
    if (!externalCockpitMeta) return;
    for (const m of externalCockpitMeta.clippedMeshesInCockpit) {
      m.visible = true;
    }
    for (const g of externalCockpitMeta.glassAdjustments) {
      g.material.opacity = g.originalOpacity;
      g.material.transparent = g.originalTransparent;
      g.material.needsUpdate = true;
    }
  };

  const applyVisibilityState = () => {
    if (externalGroup) {
      // Custom uploaded car: NEVER add procedural cockpit interior; keep uploaded model visible
      cockpitGroup.visible = false;
      proceduralBodyGroup.visible = false;
      externalGroup.visible = true;
      wheelPivotContainers.forEach((wp) => (wp.visible = false));

      if (isCockpitMode) {
        if (externalCockpitMeta) {
          for (const m of externalCockpitMeta.clippedMeshesInCockpit) {
            m.visible = false;
          }
          for (const g of externalCockpitMeta.glassAdjustments) {
            g.material.transparent = true;
            g.material.opacity = Math.min(g.originalOpacity, 0.22);
            g.material.needsUpdate = true;
          }
        }
      } else {
        restoreExternalCockpitAdjustments();
      }
      return;
    }

    if (isCockpitMode) {
      cockpitGroup.visible = true;
      proceduralBodyGroup.visible = false;
      wheelPivotContainers.forEach((wp) => (wp.visible = false));
    } else {
      cockpitGroup.visible = false;
      proceduralBodyGroup.visible = true;
      wheelPivotContainers.forEach((wp) => (wp.visible = true));
    }
  };

  const setCockpitActive = (active: boolean) => {
    if (isCockpitMode === active) return;
    isCockpitMode = active;
    applyVisibilityState();
  };

  const updateCockpit = (
    steerAngle: number,
    speedKmh: number,
    isDrifting: boolean,
    dt: number,
  ) => {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    const alpha = 1 - Math.exp(-14 * safeDt);
    const targetWheelRot = -steerAngle * 5.2;

    if (externalGroup) {
      // Optimize detected custom steering wheel rotation if the uploaded model has one
      const customWheel = externalCockpitMeta?.steeringWheelPivot;
      if (customWheel) {
        customWheel.rotation.z +=
          (targetWheelRot - customWheel.rotation.z) * alpha;
      }
      return;
    }

    // Steering wheel rotation: KeyD has steerAngle < 0 -> positive rotation.z turns top clockwise (right)
    steeringWheelPivot.rotation.z +=
      (targetWheelRot - steeringWheelPivot.rotation.z) * alpha;

    // Smooth speedometer sweep (0..240 km/h across 240 deg)
    const speedNorm = Math.min(1, Math.max(0, speedKmh / 240));
    cockpitSpeedDisplay += (speedNorm - cockpitSpeedDisplay) * alpha;
    speedNeedlePivot.rotation.z = 2.1 - cockpitSpeedDisplay * 4.2;

    // Realistic automatic 5-gear RPM simulation
    const gearBand = speedKmh < 38 ? speedKmh / 38 : ((speedKmh - 20) % 45) / 45;
    const targetRpm = Math.min(
      0.96,
      0.13 + gearBand * 0.72 + (isDrifting ? 0.18 : 0),
    );
    cockpitRpmDisplay += (targetRpm - cockpitRpmDisplay) * alpha;
    rpmNeedlePivot.rotation.z = 2.1 - cockpitRpmDisplay * 4.2;

    if (isDrifting) {
      cockpitDriftLedMat.color.setHex(0xff7b00);
      cockpitDriftLedMat.emissive.setHex(0xff6b00);
      cockpitDriftLedMat.emissiveIntensity = 2.2;
    } else {
      cockpitDriftLedMat.color.setHex(0x1e293b);
      cockpitDriftLedMat.emissive.setHex(0x0f172a);
      cockpitDriftLedMat.emissiveIntensity = 0.4;
    }
  };

  const clearExternalModel = () => {
    restoreExternalCockpitAdjustments();
    externalCockpitMeta = null;
    externalPaintMats = [];
    if (externalGroup) {
      bodyTiltGroup.remove(externalGroup);
      externalGroup = null;
    }
    if (externalDispose) {
      externalDispose();
      externalDispose = null;
    }
    applyVisibilityState();
  };

  const attachExternalModel = (
    group: THREE.Group,
    disposeFn: () => void,
    cockpitMeta?: CustomCarCockpitMeta,
  ) => {
    clearExternalModel();
    externalGroup = group;
    externalDispose = disposeFn;
    externalCockpitMeta = cockpitMeta ?? null;

    const seenMats = new Set<THREE.MeshStandardMaterial>();
    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !child.material) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (
          m instanceof THREE.MeshStandardMaterial &&
          !m.map &&
          /^(body|.*carpaint.*|.*painttnr.*)$/i.test(m.name) &&
          !/trim|carbon|plastic|rubber|glass|light|grille/i.test(m.name) &&
          !seenMats.has(m)
        ) {
          seenMats.add(m);
          externalPaintMats.push(m);
        }
      }
    });

    applyVisibilityState();
    bodyTiltGroup.add(group);
  };

  return {
    root,
    bodyTiltGroup,
    driverDoorPivot,
    frontWheelPivots: [frontPivots[0], frontPivots[1]],
    wheelSpinMeshes,
    brakeLightMaterial,
    headlightBeams,
    steeringWheelPivot,
    setPaintColor: (hex: string) => {
      paintMat.color.set(hex);
      for (let i = 0; i < externalPaintMats.length; i++) {
        externalPaintMats[i].color.set(hex);
      }
    },
    setRimStyle: (style: RimStyle) => {
      rimContainers.forEach((rc) => populateRim(rc, style));
    },
    setCockpitActive,
    updateCockpit,
    getCockpitEyeLocal: () =>
      externalGroup && externalCockpitMeta
        ? externalCockpitMeta.eyeLocal
        : defaultCockpitEye,
    hasProceduralCockpitVisible: () => cockpitGroup.visible,
    attachExternalModel,
    clearExternalModel,
    dispose: () => {
      clearExternalModel();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

export interface PoliceVisualRig {
  root: THREE.Group;
  wheelSpinMeshes: THREE.Group[];
  attachExternalModel: (group: THREE.Group, disposeFn: () => void) => void;
  updatePoliceLights: (sirenActive: boolean, sirenPhase: number) => void;
  dispose: () => void;
}

export function buildPoliceCarMesh(isSoftwareGl: boolean): PoliceVisualRig {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];

  const blackPaint = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.45,
    roughness: 0.3,
    clearcoat: 0.8,
  });
  const whitePaint = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    metalness: 0.25,
    roughness: 0.25,
    clearcoat: 0.85,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x091322,
    metalness: 0.2,
    roughness: 0.14,
  });
  const pushBarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.7,
    roughness: 0.4,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xf0f9ff,
    emissive: 0xd8f3ff,
    emissiveIntensity: 1.4,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff1122,
    emissive: 0xdc2626,
    emissiveIntensity: 1.0,
  });
  const redLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2233,
    emissive: 0xef4444,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  const blueLightMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x3b82f6,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.5,
    roughness: 0.35,
  });

  mats.push(
    blackPaint,
    whitePaint,
    glassMat,
    pushBarMat,
    tireMat,
    rimMat,
    headMat,
    tailMat,
    redLightMat,
    blueLightMat,
    goldAccentMat,
  );

  // Lower black cruiser body + white doors/roof livery
  const lowerGeo = new THREE.BoxGeometry(1.94, 0.52, 4.48);
  const doorPanelGeo = new THREE.BoxGeometry(1.98, 0.4, 1.88);
  const cabinGeo = new THREE.BoxGeometry(1.52, 0.46, 2.02);
  const roofGeo = new THREE.BoxGeometry(1.48, 0.08, 1.72);
  const pushBarGeo = new THREE.BoxGeometry(1.36, 0.34, 0.22);
  const lightBarBaseGeo = new THREE.BoxGeometry(1.26, 0.12, 0.26);
  const lightHalfGeo = new THREE.BoxGeometry(0.48, 0.16, 0.24);
  const badgeGeo = new THREE.BoxGeometry(2.01, 0.11, 1.35);
  const hlGeo = new THREE.BoxGeometry(0.4, 0.11, 0.08);
  const tlGeo = new THREE.BoxGeometry(1.72, 0.1, 0.08);
  const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.28, 12);
  rimGeo.rotateZ(Math.PI / 2);
  geos.push(
    lowerGeo,
    doorPanelGeo,
    cabinGeo,
    roofGeo,
    pushBarGeo,
    lightBarBaseGeo,
    lightHalfGeo,
    badgeGeo,
    hlGeo,
    tlGeo,
    tireGeo,
    rimGeo,
  );

  const lowerBody = new THREE.Mesh(lowerGeo, blackPaint);
  lowerBody.position.set(0, 0.58, 0);
  lowerBody.castShadow = !isSoftwareGl;
  lowerBody.receiveShadow = true;

  const whiteDoors = new THREE.Mesh(doorPanelGeo, whitePaint);
  whiteDoors.position.set(0, 0.62, -0.08);

  const policeStripe = new THREE.Mesh(badgeGeo, goldAccentMat);
  policeStripe.position.set(0, 0.64, -0.08);

  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.position.set(0, 1.05, -0.18);

  const roof = new THREE.Mesh(roofGeo, whitePaint);
  roof.position.set(0, 1.31, -0.2);

  const pushBar = new THREE.Mesh(pushBarGeo, pushBarMat);
  pushBar.position.set(0, 0.44, 2.28);

  // Rooftop emergency lightbar
  const lightBarBase = new THREE.Mesh(lightBarBaseGeo, pushBarMat);
  lightBarBase.position.set(0, 1.39, -0.16);
  const redPod = new THREE.Mesh(lightHalfGeo, redLightMat);
  redPod.position.set(-0.36, 1.44, -0.16);
  const bluePod = new THREE.Mesh(lightHalfGeo, blueLightMat);
  bluePod.position.set(0.36, 1.44, -0.16);

  const hlL = new THREE.Mesh(hlGeo, headMat);
  hlL.position.set(-0.66, 0.58, 2.25);
  const hlR = new THREE.Mesh(hlGeo, headMat);
  hlR.position.set(0.66, 0.58, 2.25);
  const tailBar = new THREE.Mesh(tlGeo, tailMat);
  tailBar.position.set(0, 0.66, -2.25);

  const proceduralGroup = new THREE.Group();
  proceduralGroup.add(
    lowerBody,
    whiteDoors,
    policeStripe,
    cabin,
    roof,
    pushBar,
    lightBarBase,
    hlL,
    hlR,
    tailBar,
  );
  root.add(proceduralGroup);

  const sirenGlowGroup = new THREE.Group();
  sirenGlowGroup.add(redPod, bluePod);
  root.add(sirenGlowGroup);

  const wheelSpinMeshes: THREE.Group[] = [];
  [
    [-0.95, 0.34, 1.36],
    [0.95, 0.34, 1.36],
    [-0.95, 0.34, -1.34],
    [0.95, 0.34, -1.34],
  ].forEach(([wx, wy, wz]) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wg.add(tire, rim);
    proceduralGroup.add(wg);
    wheelSpinMeshes.push(wg);
  });

  const shadowTex = createContactShadowTexture();
  texs.push(shadowTex);
  const contactMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  mats.push(contactMat);
  const contactGeo = new THREE.PlaneGeometry(3.1, 5.4);
  contactGeo.rotateX(-Math.PI / 2);
  geos.push(contactGeo);
  const shadowDisc = new THREE.Mesh(contactGeo, contactMat);
  shadowDisc.position.set(0, 0.02, 0);
  root.add(shadowDisc);

  let externalPoliceGroup: THREE.Group | null = null;
  let externalPoliceDispose: (() => void) | null = null;

  const clearExternalPoliceModel = () => {
    if (externalPoliceGroup) {
      root.remove(externalPoliceGroup);
      externalPoliceGroup = null;
    }
    if (externalPoliceDispose) {
      externalPoliceDispose();
      externalPoliceDispose = null;
    }
  };

  const attachExternalModel = (group: THREE.Group, disposeFn: () => void) => {
    clearExternalPoliceModel();
    externalPoliceGroup = group;
    externalPoliceDispose = disposeFn;
    proceduralGroup.visible = false;
    // Align siren strobe pods onto the Dodge Charger SRT Police rooftop lightbar
    redPod.position.set(-0.28, 1.34, -0.25);
    redPod.scale.set(0.75, 0.55, 0.7);
    bluePod.position.set(0.28, 1.34, -0.25);
    bluePod.scale.set(0.75, 0.55, 0.7);
    sirenGlowGroup.visible = false;
    root.add(group);
  };

  return {
    root,
    wheelSpinMeshes,
    attachExternalModel,
    updatePoliceLights: (sirenActive: boolean, sirenPhase: number) => {
      sirenGlowGroup.visible = externalPoliceGroup ? sirenActive : true;
      if (!sirenActive) {
        redLightMat.emissiveIntensity = 0.25;
        blueLightMat.emissiveIntensity = 0.25;
        return;
      }
      const flashRed = Math.sin(sirenPhase * 16) >= 0;
      redLightMat.emissiveIntensity = flashRed ? 4.5 : 0.2;
      blueLightMat.emissiveIntensity = flashRed ? 0.2 : 4.5;
    },
    dispose: () => {
      clearExternalPoliceModel();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}

export interface CharacterPoseOptions {
  dt?: number;
  isSprinting?: boolean;
  isGrounded?: boolean;
  isMovingBackward?: boolean;
  isInteracting?: boolean;
  isDriving?: boolean;
}

export interface CharacterVisualRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  attachExternalCharacter: (
    modelRoot: THREE.Group,
    controller: CharacterAnimationController,
    disposeFn?: () => void,
  ) => void;
  setHoldingSpoon: (holding: boolean) => void;
  updatePose: (
    walkCycle: number,
    isMoving: boolean,
    isPraying: boolean,
    prayerTimer: number,
    isCuffed?: boolean,
    opts?: CharacterPoseOptions,
  ) => void;
  dispose: () => void;
}

export function buildCharacterMesh(shirtColor = 0xe11d48): CharacterVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c, roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 });

  const headGeo = new THREE.SphereGeometry(0.18, 12, 12);
  const hairGeo = new THREE.SphereGeometry(0.19, 10, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const torsoGeo = new THREE.BoxGeometry(0.46, 0.58, 0.24);
  const limbGeo = new THREE.BoxGeometry(0.15, 0.52, 0.16);
  const legGeo = new THREE.BoxGeometry(0.18, 0.62, 0.18);
  const shoeGeo = new THREE.BoxGeometry(0.19, 0.1, 0.26);

  // Torso & Head
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.y = 1.02;
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 1.48;
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.y = 1.49;
  bodyGroup.add(torso, head, hair);

  // Arms
  const armL = new THREE.Group();
  armL.position.set(-0.32, 1.24, 0);
  const armMeshL = new THREE.Mesh(limbGeo, shirtMat);
  armMeshL.position.y = -0.22;
  armL.add(armMeshL);

  const armR = new THREE.Group();
  armR.position.set(0.32, 1.24, 0);
  const armMeshR = new THREE.Mesh(limbGeo, shirtMat);
  armMeshR.position.y = -0.22;
  armR.add(armMeshR);
  bodyGroup.add(armL, armR);

  // Legs
  const legL = new THREE.Group();
  legL.position.set(-0.12, 0.72, 0);
  const legMeshL = new THREE.Mesh(legGeo, pantsMat);
  legMeshL.position.y = -0.31;
  const shoeL = new THREE.Mesh(shoeGeo, shoeMat);
  shoeL.position.set(0, -0.64, 0.04);
  legL.add(legMeshL, shoeL);

  const legR = new THREE.Group();
  legR.position.set(0.12, 0.72, 0);
  const legMeshR = new THREE.Mesh(legGeo, pantsMat);
  legMeshR.position.y = -0.31;
  const shoeR = new THREE.Mesh(shoeGeo, shoeMat);
  shoeR.position.set(0, -0.64, 0.04);
  legR.add(legMeshR, shoeR);
  bodyGroup.add(legL, legR);

  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    metalness: 0.92,
    roughness: 0.22,
  });
  const cuffGeo = new THREE.TorusGeometry(0.09, 0.025, 8, 16);
  const cuffGroup = new THREE.Group();
  const cuffL = new THREE.Mesh(cuffGeo, cuffMat);
  cuffL.position.set(-0.09, 0, 0);
  const cuffR = new THREE.Mesh(cuffGeo, cuffMat);
  cuffR.position.set(0.09, 0, 0);
  cuffGroup.add(cuffL, cuffR);
  cuffGroup.position.set(0, 0.84, -0.24);
  cuffGroup.visible = false;
  root.add(cuffGroup);

  // Metallic Escape Spoon (Kaşık) attached to procedural right arm and rigged right hand bone
  const spoonMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.18,
  });
  const spoonHandleGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.24, 8);
  const spoonBowlGeo = new THREE.SphereGeometry(0.044, 10, 8);
  const buildSpoonMesh = () => {
    const sg = new THREE.Group();
    const handle = new THREE.Mesh(spoonHandleGeo, spoonMat);
    handle.position.set(0, 0.02, 0);
    const bowl = new THREE.Mesh(spoonBowlGeo, spoonMat);
    bowl.scale.set(0.82, 1.25, 0.38);
    bowl.position.set(0, 0.155, 0.008);
    sg.add(handle, bowl);
    sg.rotation.set(Math.PI * 0.42, 0, 0);
    return sg;
  };
  const procSpoon = buildSpoonMesh();
  procSpoon.position.set(0, -0.49, 0.08);
  procSpoon.visible = false;
  armR.add(procSpoon);

  let extSpoon: THREE.Group | null = null;
  let holdingSpoon = false;
  const _handScale = new THREE.Vector3(1, 1, 1);

  const setHoldingSpoon = (holding: boolean) => {
    holdingSpoon = holding;
    procSpoon.visible = holding && !externalRoot;
    if (extSpoon) {
      extSpoon.visible = holding;
    }
  };

  let externalRoot: THREE.Group | null = null;
  let externalController: CharacterAnimationController | null = null;
  let externalDispose: (() => void) | null = null;

  const attachExternalCharacter = (
    modelRoot: THREE.Group,
    controller: CharacterAnimationController,
    disposeFn?: () => void,
  ) => {
    if (externalRoot) {
      root.remove(externalRoot);
      externalDispose?.();
    }
    if (extSpoon && extSpoon.parent) {
      extSpoon.parent.remove(extSpoon);
    }
    externalRoot = modelRoot;
    externalController = controller;
    externalDispose = disposeFn ?? (() => controller.dispose());
    root.add(modelRoot);
    bodyGroup.visible = false;
    procSpoon.visible = false;

    const bones = findHumanoidBones(modelRoot);
    const handBone = bones.rHand ?? bones.rForearm;
    if (handBone) {
      modelRoot.updateMatrixWorld(true);
      handBone.getWorldScale(_handScale);
      const invS = 1 / Math.max(0.005, _handScale.y);
      extSpoon = buildSpoonMesh();
      extSpoon.scale.setScalar(invS);
      extSpoon.position.set(0, 0.06 * invS, 0.03 * invS);
      extSpoon.visible = holdingSpoon;
      handBone.add(extSpoon);
    }
  };

  const updatePose = (
    walkCycle: number,
    isMoving: boolean,
    isPraying: boolean,
    prayerTimer: number,
    isCuffed = false,
    opts?: CharacterPoseOptions,
  ) => {
    cuffGroup.visible = isCuffed;
    if (externalController) {
      externalController.update({
        dt: opts?.dt ?? 1 / 60,
        isMoving,
        isSprinting: opts?.isSprinting,
        isGrounded: opts?.isGrounded,
        isMovingBackward: opts?.isMovingBackward,
        isPraying,
        prayerTimer,
        isCuffed,
        isDriving: opts?.isDriving,
        isInteracting: opts?.isInteracting,
      });
      return;
    }

    if (isCuffed) {
      bodyGroup.position.y = 0;
      bodyGroup.rotation.x = 0.08;
      armL.rotation.set(0.58, 0, -0.26);
      armR.rotation.set(0.58, 0, 0.26);
      legL.rotation.x = 0;
      legR.rotation.x = 0;
      return;
    }

    armL.rotation.z = 0;
    armR.rotation.z = 0;

    if (isPraying) {
      // Prayer cycle: standing (0..1.5s) -> Ruku bow (1.5..3s) -> Sujud prostration (3..5s) -> return
      if (prayerTimer < 1.5) {
        bodyGroup.position.y = 0;
        bodyGroup.rotation.x = 0;
        armL.rotation.x = -0.45;
        armR.rotation.x = -0.45;
      } else if (prayerTimer < 3.0) {
        bodyGroup.position.y = -0.08;
        bodyGroup.rotation.x = 1.15; // Ruku bow
        armL.rotation.x = -0.2;
        armR.rotation.x = -0.2;
      } else if (prayerTimer < 5.0) {
        bodyGroup.position.y = -0.55;
        bodyGroup.rotation.x = 1.48; // Sujud
        armL.rotation.x = -0.8;
        armR.rotation.x = -0.8;
      } else {
        bodyGroup.position.y = 0;
        bodyGroup.rotation.x = 0;
        armL.rotation.x = 0;
        armR.rotation.x = 0;
      }
      legL.rotation.x = 0;
      legR.rotation.x = 0;
      return;
    }

    bodyGroup.position.y = isMoving ? Math.abs(Math.sin(walkCycle)) * 0.05 : 0;
    bodyGroup.rotation.x = isMoving ? 0.06 : 0;
    const swing = isMoving ? Math.sin(walkCycle) * 0.65 : 0;
    legL.rotation.x = swing;
    legR.rotation.x = -swing;
    armL.rotation.x = -swing * 0.75;
    if (opts?.isInteracting) {
      armR.rotation.x = -1.35 + Math.sin(performance.now() * 0.025) * 0.45;
    } else if (holdingSpoon) {
      armR.rotation.x = isMoving ? swing * 0.4 - 0.55 : -0.65;
    } else {
      armR.rotation.x = swing * 0.75;
    }
  };

  return {
    root,
    bodyGroup,
    armL,
    armR,
    legL,
    legR,
    attachExternalCharacter,
    setHoldingSpoon,
    updatePose,
    dispose: () => {
      externalDispose?.();
      [headGeo, hairGeo, torsoGeo, limbGeo, legGeo, shoeGeo, cuffGeo, spoonHandleGeo, spoonBowlGeo].forEach((g) => g.dispose());
      [skinMat, shirtMat, pantsMat, hairMat, shoeMat, cuffMat, spoonMat].forEach((m) => m.dispose());
    },
  };
}

export function buildBoatMesh(): { root: THREE.Group; dispose: () => void } {
  const root = new THREE.Group();
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.15,
    clearcoat: 0.8,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.3,
    metalness: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.15,
    transparent: true,
    opacity: 0.8,
  });
  const motorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });

  // Pointed hull shape along +Z
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.25, -2.8);
  hullShape.lineTo(1.25, -2.8);
  hullShape.lineTo(1.1, 1.2);
  hullShape.lineTo(0, 3.2);
  hullShape.lineTo(-1.1, 1.2);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.85,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.1,
  });
  hullGeo.rotateX(Math.PI / 2);
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.y = 0.65;

  const stripeGeo = new THREE.BoxGeometry(2.35, 0.22, 4.4);
  const stripe = new THREE.Mesh(stripeGeo, trimMat);
  stripe.position.set(0, 0.55, -0.35);

  const shieldGeo = new THREE.BoxGeometry(1.9, 0.45, 0.9);
  const shield = new THREE.Mesh(shieldGeo, glassMat);
  shield.position.set(0, 0.95, 0.55);
  shield.rotation.x = -0.4;

  const motorGeo = new THREE.BoxGeometry(0.42, 0.65, 0.5);
  const motorL = new THREE.Mesh(motorGeo, motorMat);
  motorL.position.set(-0.45, 0.55, -2.95);
  const motorR = new THREE.Mesh(motorGeo, motorMat);
  motorR.position.set(0.45, 0.55, -2.95);

  root.add(hull, stripe, shield, motorL, motorR);

  return {
    root,
    dispose: () => {
      [hullGeo, stripeGeo, shieldGeo, motorGeo].forEach((g) => g.dispose());
      [hullMat, trimMat, glassMat, motorMat].forEach((m) => m.dispose());
    },
  };
}

export interface PlaneVisualRig {
  root: THREE.Group;
  propeller: THREE.Group | null;
  attachExternalModel: (group: THREE.Group, disposeFn: () => void) => void;
  dispose: () => void;
}

export function buildPlaneMesh(variant: PlaneVariant): PlaneVisualRig {
  const root = new THREE.Group();
  const proceduralGroup = new THREE.Group();
  root.add(proceduralGroup);
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const bodyColors: Record<PlaneVariant, number> = {
    fighter: 0x64748b,
    airliner: 0xf8fafc,
    prop: 0xfacc15,
    bizjet: 0xe2e8f0,
  };
  const accentColors: Record<PlaneVariant, number> = {
    fighter: 0xdc2626,
    airliner: 0x0284c7,
    prop: 0xb91c1c,
    bizjet: 0x0f172a,
  };

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColors[variant],
    metalness: variant === 'fighter' ? 0.65 : 0.35,
    roughness: 0.28,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColors[variant],
    roughness: 0.35,
    metalness: 0.4,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.35,
    roughness: 0.1,
  });
  const gearStrutMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.7,
    roughness: 0.35,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.85,
  });
  const burnerMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xf97316,
    emissiveIntensity: 1.5,
  });
  const navRedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.6,
  });
  const navGreenMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x22c55e,
    emissiveIntensity: 1.6,
  });
  mats.push(bodyMat, accentMat, canopyMat, gearStrutMat, tireMat, burnerMat, navRedMat, navGreenMat);

  const gearWheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 12);
  gearWheelGeo.rotateZ(Math.PI / 2);
  const gearStrutGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8);
  const navGeo = new THREE.SphereGeometry(0.14, 8, 8);
  geos.push(gearWheelGeo, gearStrutGeo, navGeo);

  const addLandingGear = (noseZ: number, mainX: number, mainZ: number, dropY: number) => {
    const points = [
      { x: 0, z: noseZ },
      { x: -mainX, z: mainZ },
      { x: mainX, z: mainZ },
    ];
    points.forEach((pt) => {
      const strut = new THREE.Mesh(gearStrutGeo, gearStrutMat);
      strut.scale.y = dropY / 0.9;
      strut.position.set(pt.x, -dropY * 0.5, pt.z);
      const wheel = new THREE.Mesh(gearWheelGeo, tireMat);
      wheel.position.set(pt.x, -dropY + 0.14, pt.z);
      proceduralGroup.add(strut, wheel);
    });
  };

  const addNavLights = (wingHalfSpan: number, wingY: number, wingZ: number) => {
    const port = new THREE.Mesh(navGeo, navRedMat);
    port.position.set(-wingHalfSpan, wingY, wingZ);
    const stbd = new THREE.Mesh(navGeo, navGreenMat);
    stbd.position.set(wingHalfSpan, wingY, wingZ);
    proceduralGroup.add(port, stbd);
  };

  let propeller: THREE.Group | null = null;

  if (variant === 'fighter') {
    const fuseGeo = new THREE.CylinderGeometry(0.46, 0.74, 11.2, 12);
    fuseGeo.rotateX(Math.PI / 2);
    const noseGeo = new THREE.ConeGeometry(0.46, 2.8, 12);
    noseGeo.rotateX(Math.PI / 2);
    const wingGeo = new THREE.BoxGeometry(9.4, 0.12, 3.6);
    const hStabGeo = new THREE.BoxGeometry(4.8, 0.1, 1.5);
    const tailGeo = new THREE.BoxGeometry(0.14, 2.4, 2.0);
    const canGeo = new THREE.BoxGeometry(0.75, 0.58, 2.8);
    const nozzleGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.8, 12);
    nozzleGeo.rotateX(Math.PI / 2);
    geos.push(fuseGeo, noseGeo, wingGeo, hStabGeo, tailGeo, canGeo, nozzleGeo);

    const fuse = new THREE.Mesh(fuseGeo, bodyMat);
    const nose = new THREE.Mesh(noseGeo, accentMat);
    nose.position.z = 7.0;
    const wings = new THREE.Mesh(wingGeo, bodyMat);
    wings.position.set(0, -0.08, -0.6);
    const hStab = new THREE.Mesh(hStabGeo, accentMat);
    hStab.position.set(0, -0.06, -4.6);
    const tail = new THREE.Mesh(tailGeo, accentMat);
    tail.position.set(0, 1.3, -4.5);
    const canopy = new THREE.Mesh(canGeo, canopyMat);
    canopy.position.set(0, 0.68, 2.5);
    const nozzle = new THREE.Mesh(nozzleGeo, burnerMat);
    nozzle.position.set(0, 0, -5.8);

    proceduralGroup.add(fuse, nose, wings, hStab, tail, canopy, nozzle);
    addLandingGear(3.8, 1.5, -1.2, 1.0);
    addNavLights(4.7, -0.08, -0.6);
  } else if (variant === 'airliner') {
    const fuseGeo = new THREE.CylinderGeometry(1.25, 1.15, 17.0, 16);
    fuseGeo.rotateX(Math.PI / 2);
    const noseGeo = new THREE.SphereGeometry(1.25, 14, 14);
    const wingGeo = new THREE.BoxGeometry(18.6, 0.22, 3.2);
    const tailGeo = new THREE.BoxGeometry(0.24, 3.8, 2.6);
    const hTailGeo = new THREE.BoxGeometry(6.4, 0.16, 1.6);
    const engGeo = new THREE.CylinderGeometry(0.52, 0.48, 2.3, 12);
    engGeo.rotateX(Math.PI / 2);
    const visorGeo = new THREE.BoxGeometry(1.5, 0.45, 0.9);
    const windowStripeGeo = new THREE.BoxGeometry(2.54, 0.26, 12.2);
    geos.push(fuseGeo, noseGeo, wingGeo, tailGeo, hTailGeo, engGeo, visorGeo, windowStripeGeo);

    const fuse = new THREE.Mesh(fuseGeo, bodyMat);
    fuse.position.y = 0.6;
    const nose = new THREE.Mesh(noseGeo, bodyMat);
    nose.position.set(0, 0.6, 8.4);
    const visor = new THREE.Mesh(visorGeo, canopyMat);
    visor.position.set(0, 1.05, 8.85);
    const windowStripe = new THREE.Mesh(windowStripeGeo, canopyMat);
    windowStripe.position.set(0, 0.88, 0.8);
    const wings = new THREE.Mesh(wingGeo, bodyMat);
    wings.position.set(0, 0.2, 0.6);
    const tail = new THREE.Mesh(tailGeo, accentMat);
    tail.position.set(0, 2.8, -7.2);
    const hTail = new THREE.Mesh(hTailGeo, accentMat);
    hTail.position.set(0, 1.15, -7.4);
    const engL = new THREE.Mesh(engGeo, accentMat);
    engL.position.set(-4.2, -0.25, 1.4);
    const engR = new THREE.Mesh(engGeo, accentMat);
    engR.position.set(4.2, -0.25, 1.4);

    proceduralGroup.add(fuse, nose, visor, windowStripe, wings, tail, hTail, engL, engR);
    addLandingGear(6.4, 2.2, -0.5, 1.8);
    addNavLights(9.3, 0.2, 0.6);
  } else if (variant === 'prop') {
    const fuseGeo = new THREE.BoxGeometry(1.15, 1.15, 7.2);
    const wingGeo = new THREE.BoxGeometry(10.4, 0.14, 1.7);
    const hTailGeo = new THREE.BoxGeometry(3.4, 0.1, 0.9);
    const tailGeo = new THREE.BoxGeometry(0.12, 1.7, 1.3);
    const bladeGeo = new THREE.BoxGeometry(2.4, 0.2, 0.08);
    const canGeo = new THREE.BoxGeometry(0.98, 0.56, 2.0);
    geos.push(fuseGeo, wingGeo, hTailGeo, tailGeo, bladeGeo, canGeo);

    const fuse = new THREE.Mesh(fuseGeo, bodyMat);
    const wing = new THREE.Mesh(wingGeo, accentMat);
    wing.position.set(0, 0.84, 0.4);
    const hTail = new THREE.Mesh(hTailGeo, accentMat);
    hTail.position.set(0, 0.35, -3.1);
    const tail = new THREE.Mesh(tailGeo, accentMat);
    tail.position.set(0, 0.95, -3.1);
    const canopy = new THREE.Mesh(canGeo, canopyMat);
    canopy.position.set(0, 0.6, 0.85);

    propeller = new THREE.Group();
    propeller.position.set(0, 0.1, 3.75);
    const b1 = new THREE.Mesh(bladeGeo, canopyMat);
    const b2 = new THREE.Mesh(bladeGeo, canopyMat);
    b2.rotation.z = Math.PI / 2;
    propeller.add(b1, b2);

    proceduralGroup.add(fuse, wing, hTail, tail, canopy, propeller);
    addLandingGear(2.5, 1.25, -0.3, 0.9);
    addNavLights(5.2, 0.84, 0.4);
  } else {
    // bizjet (Kartal Özel Jet)
    const fuseGeo = new THREE.CylinderGeometry(0.78, 0.74, 11.6, 14);
    fuseGeo.rotateX(Math.PI / 2);
    const noseGeo = new THREE.ConeGeometry(0.78, 2.4, 14);
    noseGeo.rotateX(Math.PI / 2);
    const wingGeo = new THREE.BoxGeometry(12.2, 0.16, 2.2);
    const wingletGeo = new THREE.BoxGeometry(0.12, 0.9, 0.7);
    const tailGeo = new THREE.BoxGeometry(0.16, 2.5, 1.7);
    const tTailGeo = new THREE.BoxGeometry(4.2, 0.14, 1.1);
    const engGeo = new THREE.CylinderGeometry(0.34, 0.34, 1.9, 12);
    engGeo.rotateX(Math.PI / 2);
    const visorGeo = new THREE.BoxGeometry(1.05, 0.38, 1.2);
    geos.push(fuseGeo, noseGeo, wingGeo, wingletGeo, tailGeo, tTailGeo, engGeo, visorGeo);

    const fuse = new THREE.Mesh(fuseGeo, bodyMat);
    const nose = new THREE.Mesh(noseGeo, bodyMat);
    nose.position.z = 7.0;
    const visor = new THREE.Mesh(visorGeo, canopyMat);
    visor.position.set(0, 0.56, 5.2);
    const wings = new THREE.Mesh(wingGeo, bodyMat);
    wings.position.set(0, -0.22, 0.2);
    const wL = new THREE.Mesh(wingletGeo, accentMat);
    wL.position.set(-6.05, 0.2, 0.1);
    const wR = new THREE.Mesh(wingletGeo, accentMat);
    wR.position.set(6.05, 0.2, 0.1);
    const tail = new THREE.Mesh(tailGeo, accentMat);
    tail.position.set(0, 1.45, -4.8);
    const tTail = new THREE.Mesh(tTailGeo, accentMat);
    tTail.position.set(0, 2.65, -5.1);
    const engL = new THREE.Mesh(engGeo, accentMat);
    engL.position.set(-1.15, 0.4, -3.5);
    const engR = new THREE.Mesh(engGeo, accentMat);
    engR.position.set(1.15, 0.4, -3.5);

    proceduralGroup.add(fuse, nose, visor, wings, wL, wR, tail, tTail, engL, engR);
    addLandingGear(4.4, 1.4, -0.6, 1.1);
    addNavLights(6.1, -0.22, 0.2);
  }

  let externalPlaneGroup: THREE.Group | null = null;
  let externalPlaneDispose: (() => void) | null = null;

  const clearExternalPlaneModel = () => {
    if (externalPlaneGroup) {
      root.remove(externalPlaneGroup);
      externalPlaneGroup = null;
    }
    if (externalPlaneDispose) {
      externalPlaneDispose();
      externalPlaneDispose = null;
    }
  };

  const attachExternalModel = (group: THREE.Group, disposeFn: () => void) => {
    clearExternalPlaneModel();
    externalPlaneGroup = group;
    externalPlaneDispose = disposeFn;
    proceduralGroup.visible = false;
    root.add(group);
  };

  return {
    root,
    propeller,
    attachExternalModel,
    dispose: () => {
      clearExternalPlaneModel();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
