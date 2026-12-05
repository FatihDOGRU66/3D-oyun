import * as THREE from 'three';
import {
  createAsphaltTextures,
  createGrassTerrainTexture,
  createMosqueCarpetTexture,
  createRunwayTexture,
  createSeaWaterTexture,
  createSignTexture,
  createTvDisplayRig,
} from './textures';
import { EnterablePlace } from './types';
import {
  AIRPORT_RUNWAY,
  bridgeDeckHeightAt,
  ENTERABLE_PLACES,
  FTH_BRIDGE_EAST_EXIT_X,
  FTH_BRIDGE_EAST_EXIT_Z,
  FTH_BRIDGE_WEST_X,
  groundHeightAt,
  SEA_LEVEL,
} from './worldData';

export const CITY_ROAD_XS = [-400, -320, -240, -160, -80, 0, 80] as const;
export const CITY_ROAD_ZS = [-400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 400] as const;

export interface RoadNetworkPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  pitch: number;
  roll: number;
  length: number;
}

export function computeCityRoadNetworkLayout(): {
  intersections: RoadNetworkPlacement[];
  straightSegments: RoadNetworkPlacement[];
} {
  const intersections: RoadNetworkPlacement[] = [];
  const straightSegments: RoadNetworkPlacement[] = [];
  const placedKeys = new Set<string>();
  const armSpan = 19.65;

  for (const rx of CITY_ROAD_XS) {
    for (const rz of CITY_ROAD_ZS) {
      const c = groundHeightAt(rx, rz);
      if (c < 1.2) continue;
      const hxm = groundHeightAt(rx - 14, rz);
      const hxp = groundHeightAt(rx + 14, rz);
      const hzm = groundHeightAt(rx, rz - 14);
      const hzp = groundHeightAt(rx, rz + 14);
      const fitErr = Math.max(
        Math.abs((hxm + hxp) * 0.5 - c),
        Math.abs((hzm + hzp) * 0.5 - c),
      );
      if (fitErr >= 1.2) continue;

      const avgY = (c + hxm + hxp + hzm + hzp) * 0.2 + 0.06;
      const pitch = -Math.atan2(hzp - hzm, 28);
      const roll = Math.atan2(hxp - hxm, 28);
      intersections.push({
        x: rx,
        y: avgY,
        z: rz,
        rotY: 0,
        pitch,
        roll,
        length: 39.54,
      });
      placedKeys.add(`${rx},${rz}`);
    }
  }

  const pushStraightSpan = (
    fixedCoord: number,
    axis: 'x' | 'z',
    start: number,
    end: number,
  ) => {
    const span = end - start;
    if (span <= 1.0) return;
    const steps = Math.max(1, Math.round(span / 10));
    const stepLen = span / steps;
    for (let s = 0; s < steps; s++) {
      const t0 = start + s * stepLen;
      const t1 = t0 + stepLen;
      const x0 = axis === 'z' ? fixedCoord : t0;
      const z0 = axis === 'z' ? t0 : fixedCoord;
      const x1 = axis === 'z' ? fixedCoord : t1;
      const z1 = axis === 'z' ? t1 : fixedCoord;
      const h0 = groundHeightAt(x0, z0);
      const h1 = groundHeightAt(x1, z1);
      if (h0 < 1.2 || h1 < 1.2) continue;
      straightSegments.push({
        x: (x0 + x1) * 0.5,
        y: (h0 + h1) * 0.5 + 0.06,
        z: (z0 + z1) * 0.5,
        rotY: axis === 'z' ? 0 : Math.PI / 2,
        pitch: -Math.atan2(h1 - h0, stepLen),
        roll: 0,
        length: stepLen + 0.12,
      });
    }
  };

  // North-south segments between intersections
  for (const rx of CITY_ROAD_XS) {
    for (let i = 0; i < CITY_ROAD_ZS.length - 1; i++) {
      const rz0 = CITY_ROAD_ZS[i];
      const rz1 = CITY_ROAD_ZS[i + 1];
      const zStart = placedKeys.has(`${rx},${rz0}`) ? rz0 + armSpan : rz0;
      const zEnd = placedKeys.has(`${rx},${rz1}`) ? rz1 - armSpan : rz1;
      pushStraightSpan(rx, 'z', zStart, zEnd);
    }
  }

  // East-west segments between intersections + FTH bridge approaches
  for (const rz of CITY_ROAD_ZS) {
    for (let i = 0; i < CITY_ROAD_XS.length - 1; i++) {
      const rx0 = CITY_ROAD_XS[i];
      const rx1 = CITY_ROAD_XS[i + 1];
      const xStart = placedKeys.has(`${rx0},${rz}`) ? rx0 + armSpan : rx0;
      const xEnd = placedKeys.has(`${rx1},${rz}`) ? rx1 - armSpan : rx1;
      pushStraightSpan(rz, 'x', xStart, xEnd);
    }
  }

  // Bridge western entry (x = 80..FTH_BRIDGE_WEST_X, z = 0)
  const bridgeApproachStart = placedKeys.has('80,0') ? 80 + armSpan : 80;
  pushStraightSpan(0, 'x', bridgeApproachStart, FTH_BRIDGE_WEST_X + 0.6);

  // Airport Island curved exit road connecting right-curving FTH Bridge exit
  // (316.75, 41.25 heading +Z) -> smooth 90° curve East onto Airport Apron (348.5, 61.0)
  const exitX = FTH_BRIDGE_EAST_EXIT_X;
  const exitZ = FTH_BRIDGE_EAST_EXIT_Z;
  const curveR = 13.0;
  const curveStartZ = 48.0;
  const curveCenterX = exitX + curveR; // 329.75
  const curveEndZ = curveStartZ + curveR; // 61.0

  // 1) Short South straight connector flush with bridge exit touchdown
  const southLen = curveStartZ - (exitZ - 0.4);
  straightSegments.push({
    x: exitX,
    y: groundHeightAt(exitX, (exitZ + curveStartZ) * 0.5) + 0.06,
    z: (exitZ - 0.4 + curveStartZ) * 0.5,
    rotY: 0,
    pitch: 0,
    roll: 0,
    length: southLen + 0.4,
  });

  // 2) Smooth 6-chord 90-degree curve turning left (+Z -> +X)
  const curveSteps = 6;
  const chordLen = 2 * curveR * Math.sin(Math.PI / (4 * curveSteps)) + 1.25;
  for (let k = 0; k < curveSteps; k++) {
    const theta = ((k + 0.5) * (Math.PI * 0.5)) / curveSteps;
    const cx = curveCenterX - curveR * Math.cos(theta);
    const cz = curveStartZ + curveR * Math.sin(theta);
    straightSegments.push({
      x: cx,
      y: groundHeightAt(cx, cz) + 0.06,
      z: cz,
      rotY: theta,
      pitch: 0,
      roll: 0,
      length: chordLen,
    });
  }

  // 3) Straight East approach along z = 61 onto the Airport Apron (x = 344..400)
  pushStraightSpan(curveEndZ, 'x', curveCenterX - 0.4, 348.5);

  return { intersections, straightSegments };
}

export interface WorldStructuresHandle {
  waterTex: THREE.Texture;
  tvRig: ReturnType<typeof createTvDisplayRig>;
  nightGlowMaterials: THREE.MeshStandardMaterial[];
  proceduralRoadsGroup: THREE.Group;
  proceduralBridgeGroup: THREE.Group;
  proceduralMosqueGroup: THREE.Group;
  dispose: () => void;
}

export function buildWorldStructures(
  scene: THREE.Object3D,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): WorldStructuresHandle {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const nightGlowMaterials: THREE.MeshStandardMaterial[] = [];

  // 1. Continuous Multi-Elevation Terrain Mesh (Sprawling City, Mountains, Ridges, Valleys, Lakes, Beaches, Island)
  const terrainSize = 1960;
  const segs = 224;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const grassWeights = new Float32Array(posAttr.count);
  const sampleH = (tx: number, tz: number) => {
    if (tx > 142 && tx <= 151 && Math.abs(tz) <= 6.2) return 3.2;
    if (tx > 142 && tx < 272) return -2.5;
    if (tx >= 272 && tx <= 360 && tz >= -18 && tz <= 74) return 3.2;
    if (tx >= 118 && tx <= 142 && Math.abs(tz) <= 13) return 3.2;
    return groundHeightAt(tx, tz);
  };

  const roadXs = [-400, -320, -240, -160, -80, 0, 80];
  const roadZs = [-400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 400];

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    // Keep sea channel seabed below bridge arch
    const h = sampleH(x, z);
    posAttr.setY(i, h);

    // Finite-difference terrain slope to reveal cliff faces & mountain ridges
    const eps = 3.0;
    const dhx = sampleH(x + eps, z) - h;
    const dhz = sampleH(x, z + eps) - h;
    const slope = Math.hypot(dhx, dhz) / eps;

    // Road corridor asphalt tint across expanded avenue network & curved Airport exit road
    let onMainRoad = false;
    const onCurvedIslandRoad =
      (Math.abs(x - FTH_BRIDGE_EAST_EXIT_X) < 9.5 && z >= 40 && z <= 49) ||
      (Math.abs(Math.hypot(x - 329.75, z - 48.0) - 13.0) < 9.5 && x <= 330.5 && z >= 47.5) ||
      (Math.abs(z - 61.0) < 9.5 && x >= 329 && x <= 355);
    if ((Math.abs(z) < 11.5 && x > -425 && x < FTH_BRIDGE_WEST_X + 2) || onCurvedIslandRoad) {
      onMainRoad = true;
    } else if (Math.abs(z) < 420) {
      for (const rx of roadXs) {
        if (Math.abs(x - rx) < 9.8) {
          onMainRoad = true;
          break;
        }
      }
    }
    if (!onMainRoad && x > -425 && x < 98) {
      for (const rz of roadZs) {
        if (Math.abs(z - rz) < 9.8) {
          onMainRoad = true;
          break;
        }
      }
    }

    // Concrete/stone plaza pavement across the entire city center & urban blocks (no green lawns downtown)
    const inPrisonPad = Math.abs(x + 200) <= 28.5 && Math.abs(z + 280) <= 28.5;
    const onRunwayOrApron = x >= 342 && x <= 462 && Math.abs(z) <= 242;
    const inCityCorePlaza =
      (x >= -252 &&
        x <= 106 &&
        Math.abs(z) <= 252 &&
        !(Math.hypot(x + 175, z - 165) < 30 && h > 6.0)) ||
      inPrisonPad;

    // Outer countryside emerald turf vs. urban concrete plaza
    const meadowWave = Math.sin(x * 0.055) * Math.cos(z * 0.055) * 0.04;
    const plazaTile = Math.sin(x * 0.35) * Math.cos(z * 0.35) * 0.008;
    let r = inCityCorePlaza ? 0.095 + plazaTile : 0.024 + Math.max(-0.008, meadowWave * 0.3);
    let g = inCityCorePlaza ? 0.1 + plazaTile : 0.44 + meadowWave;
    let b = inCityCorePlaza ? 0.11 + plazaTile : 0.036;
    let grassWeight = inCityCorePlaza || onRunwayOrApron ? 0.0 : 1.0;

    if (onMainRoad && h > 0.6) {
      r = 0.022;
      g = 0.025;
      b = 0.032; // Dark asphalt
      grassWeight = 0.0;
    } else if (h < 0.05) {
      r = 0.02;
      g = 0.075;
      b = 0.11; // Seabed & valley lakebed
      grassWeight = 0.0;
    } else if (h < 1.25) {
      r = 0.36;
      g = 0.28;
      b = 0.14; // Golden coastal sand & lake shoreline
      grassWeight = 0.0;
    } else if (slope > 0.36 && h > 6.5) {
      r = 0.16;
      g = 0.155;
      b = 0.165; // Exposed rocky cliff face
      grassWeight = 0.0;
    } else if (h > 25.5) {
      r = 0.31;
      g = 0.33;
      b = 0.37; // High rocky alpine peak
      grassWeight = 0.0;
    } else if (h > 11.0) {
      r = 0.022;
      g = 0.36 + meadowWave * 0.5;
      b = 0.035; // Rich emerald mountain hillside green
      grassWeight = 1.0;
    } else if (inCityCorePlaza) {
      r = 0.095 + plazaTile;
      g = 0.1 + plazaTile;
      b = 0.11 + plazaTile; // Sleek urban stone & concrete plaza
      grassWeight = 0.0;
    } else if (x >= 272) {
      r = 0.028;
      g = 0.42 + meadowWave * 0.6;
      b = 0.04; // Vibrant emerald island grass
      grassWeight = onRunwayOrApron ? 0.0 : 1.0;
    }

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
    grassWeights[i] = grassWeight;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.setAttribute('grassWeight', new THREE.BufferAttribute(grassWeights, 1));
  terrainGeo.computeVertexNormals();
  geos.push(terrainGeo);

  const grassTerrainTex = createGrassTerrainTexture(maxAnisotropy);
  texs.push(grassTerrainTex);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.08,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassMap = { value: grassTerrainTex };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float grassWeight;
        varying float vGrassWeight;
        varying vec2 vGrassUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGrassWeight = grassWeight;
        vGrassUv = position.xz * 0.095;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uGrassMap;
        varying float vGrassWeight;
        varying vec2 vGrassUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (vGrassWeight > 0.001) {
          vec3 gTex = texture2D(uGrassMap, vGrassUv).rgb;
          vec3 gMacro = texture2D(uGrassMap, vGrassUv * 0.27 + vec2(0.37, 0.61)).rgb;
          vec3 grassAlbedo = mix(gTex, gMacro, 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, grassAlbedo * vec3(0.95, 1.04, 0.92), vGrassWeight * 0.95);
        }`,
      );
  };
  terrainMat.customProgramCacheKey = () => 'terrain-grass-turf-v1';
  mats.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 2. Surrounding Sea Water Surface
  const waterTex = createSeaWaterTexture(maxAnisotropy);
  texs.push(waterTex);
  const waterGeo = new THREE.PlaneGeometry(2600, 2600);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: waterTex,
    roughness: 0.22,
    metalness: 0.45,
    envMapIntensity: 0.75,
  });
  geos.push(waterGeo);
  mats.push(waterMat);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = SEA_LEVEL;
  scene.add(waterMesh);

  // 3. Road Markings on Expanded Mainland Boulevards
  const dashGeo = new THREE.PlaneGeometry(0.34, 4.2);
  dashGeo.rotateX(-Math.PI / 2);
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  geos.push(dashGeo);
  mats.push(dashMat);

  const dummy = new THREE.Object3D();
  const dashes: { x: number; z: number; rotY: number }[] = [];
  for (let z = -400; z <= 400; z += 12) {
    let nearCross = false;
    for (const rz of roadZs) {
      if (Math.abs(z - rz) < 12) {
        nearCross = true;
        break;
      }
    }
    if (nearCross) continue;
    for (const rx of roadXs) {
      if (groundHeightAt(rx, z) >= 1.2) {
        dashes.push({ x: rx, z, rotY: 0 });
      }
    }
  }
  for (let x = -410; x <= Math.floor(FTH_BRIDGE_WEST_X - 4); x += 12) {
    let nearCross = false;
    for (const rx of roadXs) {
      if (Math.abs(x - rx) < 12) {
        nearCross = true;
        break;
      }
    }
    if (nearCross) continue;
    for (const rz of roadZs) {
      if (rz !== 0 && x >= 92) continue;
      if (groundHeightAt(x, rz) >= 1.2) {
        dashes.push({ x, z: rz, rotY: Math.PI / 2 });
      }
    }
  }
  // Curved bridge exit highway dashes on Airport Island (316.75, 42..48) -> curve -> Apron (346, 61)
  dashes.push({ x: FTH_BRIDGE_EAST_EXIT_X, z: 45, rotY: 0 });
  for (let k = 0; k < 4; k++) {
    const theta = ((k + 0.5) * (Math.PI * 0.5)) / 4;
    dashes.push({
      x: 329.75 - 13 * Math.cos(theta),
      z: 48.0 + 13 * Math.sin(theta),
      rotY: theta,
    });
  }
  for (let x = 335; x <= 345; x += 10) {
    dashes.push({ x, z: 61, rotY: Math.PI / 2 });
  }
  const proceduralRoadsGroup = new THREE.Group();
  scene.add(proceduralRoadsGroup);

  const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashes.length);
  dashes.forEach((d, idx) => {
    const h = groundHeightAt(d.x, d.z) + 0.08;
    dummy.position.set(d.x, h, d.z);
    dummy.rotation.set(0, d.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(idx, dummy.matrix);
  });
  dashInst.instanceMatrix.needsUpdate = true;
  dashInst.computeBoundingSphere();
  proceduralRoadsGroup.add(dashInst);

  // 3b. Textured Asphalt Boulevard Strips conforming to terrain slopes
  const { map: asphaltMap } = createAsphaltTextures(maxAnisotropy);
  texs.push(asphaltMap);
  const cityRoadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltMap,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  mats.push(cityRoadMat);

  const roadSegGeo = new THREE.PlaneGeometry(17.5, 10.4);
  roadSegGeo.rotateX(-Math.PI / 2);
  geos.push(roadSegGeo);

  const roadSegs: { x: number; z: number; rotY: number; pitch: number; y: number }[] = [];
  for (let z = -410; z < 410; z += 10) {
    for (const rx of roadXs) {
      const h0 = groundHeightAt(rx, z);
      const h1 = groundHeightAt(rx, z + 10);
      if (h0 < 1.2 || h1 < 1.2) continue;
      roadSegs.push({
        x: rx,
        z: z + 5,
        rotY: 0,
        pitch: -Math.atan2(h1 - h0, 10),
        y: (h0 + h1) * 0.5 + 0.04,
      });
    }
  }
  for (let x = -420; x < Math.round(FTH_BRIDGE_WEST_X); x += 10) {
    let atIntersection = false;
    for (const rx of roadXs) {
      if (Math.abs(x + 5 - rx) < 10) {
        atIntersection = true;
        break;
      }
    }
    if (atIntersection) continue;
    for (const rz of roadZs) {
      if (rz !== 0 && x >= 92) continue;
      const h0 = groundHeightAt(x, rz);
      const h1 = groundHeightAt(x + 10, rz);
      if (h0 < 1.2 || h1 < 1.2) continue;
      roadSegs.push({
        x: x + 5,
        z: rz,
        rotY: Math.PI / 2,
        pitch: -Math.atan2(h1 - h0, 10),
        y: (h0 + h1) * 0.5 + 0.04,
      });
    }
  }
  // Airport Island curved bridge exit road connecting (316.75, 41.25) smoothly to Airport Apron (z=61)
  roadSegs.push({
    x: FTH_BRIDGE_EAST_EXIT_X,
    z: 44.5,
    rotY: 0,
    pitch: 0,
    y: 3.24,
  });
  for (let k = 0; k < 5; k++) {
    const theta = ((k + 0.5) * (Math.PI * 0.5)) / 5;
    roadSegs.push({
      x: 329.75 - 13 * Math.cos(theta),
      z: 48.0 + 13 * Math.sin(theta),
      rotY: theta,
      pitch: 0,
      y: 3.24,
    });
  }
  for (let x = 330; x < 350; x += 10) {
    roadSegs.push({
      x: x + 5,
      z: 61,
      rotY: Math.PI / 2,
      pitch: 0,
      y: 3.24,
    });
  }
  const cityRoadInst = new THREE.InstancedMesh(roadSegGeo, cityRoadMat, roadSegs.length);
  roadSegs.forEach((rs, idx) => {
    dummy.position.set(rs.x, rs.y, rs.z);
    dummy.rotation.set(rs.pitch, rs.rotY, 0, 'YXZ');
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cityRoadInst.setMatrixAt(idx, dummy.matrix);
  });
  cityRoadInst.instanceMatrix.needsUpdate = true;
  cityRoadInst.receiveShadow = true;
  cityRoadInst.computeBoundingSphere();
  proceduralRoadsGroup.add(cityRoadInst);

  // 4. Procedural Fallback FTH KÖPRÜSÜ (hidden when GLB FTH Bridge model loads)
  const proceduralBridgeGroup = new THREE.Group();
  scene.add(proceduralBridgeGroup);

  const bridgeRoadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltMap,
    roughness: 0.85,
    metalness: 0.05,
    envMapIntensity: 0.1,
  });
  const towerSteelMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.65,
    roughness: 0.35,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.85,
    roughness: 0.25,
  });
  mats.push(bridgeRoadMat, towerSteelMat, cableMat);

  const deckSegs = 24;
  const segLen = (284 - 136) / deckSegs;
  const deckGeo = new THREE.BoxGeometry(segLen + 0.3, 0.7, 18.5);
  const railGeo = new THREE.BoxGeometry(segLen + 0.2, 1.1, 0.45);
  geos.push(deckGeo, railGeo);

  for (let i = 0; i < deckSegs; i++) {
    const x0 = 136 + i * segLen;
    const x1 = x0 + segLen;
    const xm = (x0 + x1) * 0.5;
    const y0 = bridgeDeckHeightAt(x0);
    const y1 = bridgeDeckHeightAt(x1);
    const ym = (y0 + y1) * 0.5;
    const slope = Math.atan2(y1 - y0, segLen);

    const segMesh = new THREE.Mesh(deckGeo, bridgeRoadMat);
    segMesh.position.set(xm, ym - 0.35, 0);
    segMesh.rotation.z = slope;
    segMesh.receiveShadow = true;
    proceduralBridgeGroup.add(segMesh);

    [-8.9, 8.9].forEach((rz) => {
      const rail = new THREE.Mesh(railGeo, cableMat);
      rail.position.set(xm, ym + 0.55, rz);
      rail.rotation.z = slope;
      proceduralBridgeGroup.add(rail);
    });
  }

  // Two monumental FTH Bridge Pylons + Crossbeams + Sign
  const pylonGeo = new THREE.BoxGeometry(2.4, 34, 2.2);
  const crossGeo = new THREE.BoxGeometry(2.0, 1.8, 19.6);
  geos.push(pylonGeo, crossGeo);
  [175, 245].forEach((px) => {
    [-9.2, 9.2].forEach((pz) => {
      const pylon = new THREE.Mesh(pylonGeo, towerSteelMat);
      pylon.position.set(px, 16, pz);
      pylon.castShadow = !isSoftwareGl;
      proceduralBridgeGroup.add(pylon);
    });
    const topCross = new THREE.Mesh(crossGeo, towerSteelMat);
    topCross.position.set(px, 30.5, 0);
    const midCross = new THREE.Mesh(crossGeo, towerSteelMat);
    midCross.position.set(px, 19.5, 0);
    proceduralBridgeGroup.add(topCross, midCross);
  });

  // Bridge Sign Board
  const bridgeSignTex = createSignTexture('FTH KÖPRÜSÜ', 'ŞEHİR ↔ ADA HAVALİMANI', '#fbbf24');
  texs.push(bridgeSignTex);
  const signGeo = new THREE.BoxGeometry(0.4, 2.6, 11);
  const signMat = new THREE.MeshStandardMaterial({
    map: bridgeSignTex,
    emissive: 0xffffff,
    emissiveMap: bridgeSignTex,
    emissiveIntensity: 0.6,
  });
  geos.push(signGeo);
  mats.push(signMat);
  const bSign = new THREE.Mesh(signGeo, signMat);
  bSign.position.set(174.5, 19.5, 0);
  proceduralBridgeGroup.add(bSign);

  // Suspension cables
  const cableGeo = new THREE.CylinderGeometry(0.14, 0.14, 1, 6);
  geos.push(cableGeo);
  [-9.2, 9.2].forEach((cz) => {
    for (let x = 142; x < 278; x += 6) {
      const hDeck = bridgeDeckHeightAt(x);
      // Anchor cable height profile
      const d1 = Math.abs(x - 175);
      const d2 = Math.abs(x - 245);
      const cableTop =
        x < 175
          ? 32 - (d1 / 40) * 24
          : x > 245
            ? 32 - (d2 / 40) * 24
            : 16 + ((Math.abs(x - 210) / 35) ** 2) * 16;
      const len = Math.max(1, cableTop - hDeck);
      const hanger = new THREE.Mesh(cableGeo, cableMat);
      hanger.scale.set(1, len, 1);
      hanger.position.set(x, hDeck + len * 0.5, cz);
      proceduralBridgeGroup.add(hanger);
    }
  });

  // 5. Harbor Piers (Liman) at x = 128..154, z = 22..36
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  mats.push(woodMat);
  const pierGeo = new THREE.BoxGeometry(24, 0.5, 6);
  const pierPilingGeo = new THREE.CylinderGeometry(0.25, 0.25, 4, 8);
  geos.push(pierGeo, pierPilingGeo);

  const mainPier = new THREE.Mesh(pierGeo, woodMat);
  mainPier.position.set(142, 1.0, 28);
  scene.add(mainPier);

  for (let px = 132; px <= 152; px += 5) {
    [-2.5, 2.5].forEach((oz) => {
      const piling = new THREE.Mesh(pierPilingGeo, woodMat);
      piling.position.set(px, -0.4, 28 + oz);
      scene.add(piling);
    });
  }

  const harborSignTex = createSignTexture('SAHİL LİMANI', '[F] HIZ TEKNESİNE BİN', '#38bdf8');
  texs.push(harborSignTex);
  const hSignMat = new THREE.MeshStandardMaterial({
    map: harborSignTex,
    emissive: 0xffffff,
    emissiveMap: harborSignTex,
    emissiveIntensity: 0.45,
  });
  mats.push(hSignMat);
  const hSignGeo = new THREE.BoxGeometry(0.3, 1.8, 5.5);
  geos.push(hSignGeo);
  const hSign = new THREE.Mesh(hSignGeo, hSignMat);
  hSign.position.set(131, 3.0, 28);
  scene.add(hSign);

  // 5b. Coastal Lighthouse (Deniz Feneri) on Sandy SE Peninsula
  const lhBaseGeo = new THREE.CylinderGeometry(2.1, 2.8, 16, 12);
  const lhCapGeo = new THREE.CylinderGeometry(2.3, 2.3, 2.2, 12);
  const lhRoofGeo = new THREE.ConeGeometry(2.5, 2.4, 12);
  const lhWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const lhRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
  const lhBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfacc15,
    emissiveIntensity: 1.6,
  });
  geos.push(lhBaseGeo, lhCapGeo, lhRoofGeo);
  mats.push(lhWhiteMat, lhRedMat, lhBeaconMat);
  nightGlowMaterials.push(lhBeaconMat);

  const lhY = groundHeightAt(114, -92);
  const lhGroup = new THREE.Group();
  lhGroup.position.set(114, lhY, -92);
  const lhTower = new THREE.Mesh(lhBaseGeo, lhWhiteMat);
  lhTower.position.y = 8;
  const lhBand = new THREE.Mesh(lhCapGeo, lhRedMat);
  lhBand.scale.set(1.06, 2.2, 1.06);
  lhBand.position.y = 10;
  const lhLantern = new THREE.Mesh(lhCapGeo, lhBeaconMat);
  lhLantern.scale.set(0.85, 1.0, 0.85);
  lhLantern.position.y = 17;
  const lhRoof = new THREE.Mesh(lhRoofGeo, lhRedMat);
  lhRoof.position.y = 19.2;
  lhGroup.add(lhTower, lhBand, lhLantern, lhRoof);
  scene.add(lhGroup);

  // 6. Wide International Airport Runway (60m x 480m) + Apron + Taxiways + Edge Lights
  const runwayTex = createRunwayTexture(maxAnisotropy);
  texs.push(runwayTex);
  const runwayGeo = new THREE.PlaneGeometry(AIRPORT_RUNWAY.width, AIRPORT_RUNWAY.length);
  runwayGeo.rotateX(-Math.PI / 2);
  const runwayMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: runwayTex,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  geos.push(runwayGeo);
  mats.push(runwayMat);
  const runway = new THREE.Mesh(runwayGeo, runwayMat);
  runway.position.set(AIRPORT_RUNWAY.centerX, 3.25, 0);
  runway.receiveShadow = true;
  scene.add(runway);

  // Wide Apron & Parallel Taxiway Connectors (x = 342..400)
  const apronGeo = new THREE.PlaneGeometry(58, 290);
  apronGeo.rotateX(-Math.PI / 2);
  geos.push(apronGeo);
  const apron = new THREE.Mesh(apronGeo, bridgeRoadMat);
  apron.position.set(371, 3.23, 0);
  apron.receiveShadow = true;
  scene.add(apron);

  // Taxiway yellow centerlines connecting apron to runway thresholds
  const taxiStripeGeo = new THREE.PlaneGeometry(42, 0.45);
  taxiStripeGeo.rotateX(-Math.PI / 2);
  const taxiStripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });
  geos.push(taxiStripeGeo);
  mats.push(taxiStripeMat);
  [-195, -145, 0, 145].forEach((tz) => {
    const ts = new THREE.Mesh(taxiStripeGeo, taxiStripeMat);
    ts.position.set(378, 3.26, tz);
    scene.add(ts);
  });

  // Runway Edge & Threshold Lights (instanced)
  const rLightGeo = new THREE.SphereGeometry(0.32, 8, 8);
  const edgeLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
  });
  const threshLightMat = new THREE.MeshStandardMaterial({
    color: 0x6ee7b7,
    emissive: 0x10b981,
    emissiveIntensity: 1.6,
  });
  geos.push(rLightGeo);
  mats.push(edgeLightMat, threshLightMat);
  nightGlowMaterials.push(edgeLightMat, threshLightMat);

  const edgeCoords: { x: number; z: number }[] = [];
  for (let lz = -230; lz <= 230; lz += 28) {
    edgeCoords.push(
      { x: AIRPORT_RUNWAY.centerX - AIRPORT_RUNWAY.halfWidth - 1.2, z: lz },
      { x: AIRPORT_RUNWAY.centerX + AIRPORT_RUNWAY.halfWidth + 1.2, z: lz },
    );
  }
  const edgeInst = new THREE.InstancedMesh(rLightGeo, edgeLightMat, edgeCoords.length);
  edgeCoords.forEach((ec, idx) => {
    dummy.position.set(ec.x, 3.45, ec.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    edgeInst.setMatrixAt(idx, dummy.matrix);
  });
  edgeInst.instanceMatrix.needsUpdate = true;
  scene.add(edgeInst);

  const threshCoords: { x: number; z: number }[] = [];
  for (let lx = AIRPORT_RUNWAY.centerX - 26; lx <= AIRPORT_RUNWAY.centerX + 26; lx += 6.5) {
    threshCoords.push({ x: lx, z: -241 }, { x: lx, z: 241 });
  }
  const threshInst = new THREE.InstancedMesh(rLightGeo, threshLightMat, threshCoords.length);
  threshCoords.forEach((tc, idx) => {
    dummy.position.set(tc.x, 3.45, tc.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    threshInst.setMatrixAt(idx, dummy.matrix);
  });
  threshInst.instanceMatrix.needsUpdate = true;
  scene.add(threshInst);

  const airportSignTex = createSignTexture('ADA HAVALİMANI · PİST 36', '4 UÇAK UÇUŞA HAZIR · [F] / [1-4]', '#00ffcc');
  texs.push(airportSignTex);
  const apSignMat = new THREE.MeshStandardMaterial({
    map: airportSignTex,
    emissive: 0xffffff,
    emissiveMap: airportSignTex,
    emissiveIntensity: 0.55,
  });
  mats.push(apSignMat);
  const apSign = new THREE.Mesh(hSignGeo, apSignMat);
  apSign.scale.set(1.2, 1.35, 1.5);
  apSign.position.set(342, 6.2, -165);
  scene.add(apSign);

  // 7. Enterable Buildings (6 Shops, Home with TV, Mosque with Dome & Minarets)
  const tvRig = createTvDisplayRig();
  texs.push(tvRig.texture);

  const mosqueCarpetTex = createMosqueCarpetTexture(maxAnisotropy);
  texs.push(mosqueCarpetTex);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.82 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
  const counterMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.7 });
  const sofaMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
  const domeMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.4, metalness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.85, roughness: 0.25 });
  const glassWallMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    transparent: true,
    opacity: 0.32,
    roughness: 0.1,
  });
  const interiorLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfde68a,
    emissiveIntensity: 0.7,
  });
  mats.push(
    wallMat,
    darkTrimMat,
    counterMat,
    sofaMat,
    domeMat,
    goldMat,
    glassWallMat,
    interiorLightMat,
  );
  nightGlowMaterials.push(interiorLightMat);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  geos.push(boxGeo);

  const proceduralMosqueGroup = new THREE.Group();

  const buildOpenWallBuilding = (ep: EnterablePlace) => {
    const baseY = groundHeightAt(ep.x, ep.z);
    const group = new THREE.Group();
    group.position.set(ep.x, baseY, ep.z);
    const targetParent = ep.kind === 'mosque' ? proceduralMosqueGroup : group;
    if (ep.kind === 'mosque') {
      group.add(proceduralMosqueGroup);
    }

    const w = ep.width;
    const d = ep.depth;
    const h = ep.height;
    const wt = 0.42;
    const doorW = 4.0;

    // Floor slab
    const floorMat =
      ep.kind === 'mosque'
        ? new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: mosqueCarpetTex,
            roughness: 0.9,
          })
        : new THREE.MeshStandardMaterial({
            color: ep.kind === 'home' ? 0x92400e : 0xcbd5e1,
            roughness: 0.82,
          });
    mats.push(floorMat);
    const floor = new THREE.Mesh(boxGeo, floorMat);
    floor.scale.set(w, 0.22, d);
    floor.position.y = 0.11;
    floor.receiveShadow = true;
    targetParent.add(floor);

    // Ceiling / Roof slab
    const roof = new THREE.Mesh(boxGeo, darkTrimMat);
    roof.scale.set(w + 0.6, 0.4, d + 0.6);
    roof.position.y = h + 0.2;
    roof.castShadow = !isSoftwareGl;
    targetParent.add(roof);

    // Helper for wall segments (with open doorway on doorFacing side)
    const addWall = (sx: number, sy: number, sz: number, px: number, py: number, pz: number, mat = wallMat) => {
      const m = new THREE.Mesh(boxGeo, mat);
      m.scale.set(sx, sy, sz);
      m.position.set(px, py, pz);
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = true;
      targetParent.add(m);
    };

    const sideWallW = (w - doorW) * 0.5;
    const sideWallD = (d - doorW) * 0.5;

    // North (+Z) & South (-Z)
    if (ep.doorFacing === 'N') {
      addWall(sideWallW, h, wt, -(doorW + sideWallW) * 0.5, h * 0.5, d * 0.5);
      addWall(sideWallW, h, wt, (doorW + sideWallW) * 0.5, h * 0.5, d * 0.5);
      addWall(doorW, h - 3.2, wt, 0, 3.2 + (h - 3.2) * 0.5, d * 0.5);
    } else {
      addWall(w, h, wt, 0, h * 0.5, d * 0.5);
    }

    if (ep.doorFacing === 'S') {
      addWall(sideWallW, h, wt, -(doorW + sideWallW) * 0.5, h * 0.5, -d * 0.5);
      addWall(sideWallW, h, wt, (doorW + sideWallW) * 0.5, h * 0.5, -d * 0.5);
      addWall(doorW, h - 3.2, wt, 0, 3.2 + (h - 3.2) * 0.5, -d * 0.5);
    } else {
      addWall(w, h, wt, 0, h * 0.5, -d * 0.5);
    }

    // East (+X) & West (-X)
    if (ep.doorFacing === 'E') {
      addWall(wt, h, sideWallD, w * 0.5, h * 0.5, -(doorW + sideWallD) * 0.5, glassWallMat);
      addWall(wt, h, sideWallD, w * 0.5, h * 0.5, (doorW + sideWallD) * 0.5, glassWallMat);
      addWall(wt, h - 3.2, doorW, w * 0.5, 3.2 + (h - 3.2) * 0.5, 0);
    } else {
      addWall(wt, h, d, w * 0.5, h * 0.5, 0);
    }

    if (ep.doorFacing === 'W') {
      addWall(wt, h, sideWallD, -w * 0.5, h * 0.5, -(doorW + sideWallD) * 0.5, glassWallMat);
      addWall(wt, h, sideWallD, -w * 0.5, h * 0.5, (doorW + sideWallD) * 0.5, glassWallMat);
      addWall(wt, h - 3.2, doorW, -w * 0.5, 3.2 + (h - 3.2) * 0.5, 0);
    } else {
      addWall(wt, h, d, -w * 0.5, h * 0.5, 0);
    }

    // Interior ceiling light panel
    const lightPanel = new THREE.Mesh(boxGeo, interiorLightMat);
    lightPanel.scale.set(w * 0.45, 0.1, d * 0.45);
    lightPanel.position.y = h - 0.1;
    targetParent.add(lightPanel);

    // Exterior Signage facing street (always visible above portal)
    const signTex = createSignTexture(ep.name.toUpperCase(), ep.category.toUpperCase(), ep.accentColor);
    texs.push(signTex);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.45,
    });
    mats.push(signMat);
    const sign = new THREE.Mesh(boxGeo, signMat);
    const signY = ep.kind === 'mosque' ? 4.35 : h - 0.6;
    if (ep.doorFacing === 'E' || ep.doorFacing === 'W') {
      sign.scale.set(0.25, 1.5, 6.2);
      sign.position.set(ep.doorFacing === 'E' ? w * 0.5 + 0.35 : -w * 0.5 - 0.35, signY, 0);
    } else {
      sign.scale.set(6.2, 1.5, 0.25);
      sign.position.set(0, signY, ep.doorFacing === 'N' ? d * 0.5 + 0.35 : -d * 0.5 - 0.35);
    }
    group.add(sign);

    // Interior Props per Kind
    if (ep.kind === 'home') {
      // Sofa, coffee table, rug, bed, and interactive TV screen on West wall
      const sofa = new THREE.Mesh(boxGeo, sofaMat);
      sofa.scale.set(1.3, 0.9, 3.6);
      sofa.position.set(1.2, 0.55, 0);
      const table = new THREE.Mesh(boxGeo, counterMat);
      table.scale.set(1.1, 0.5, 2.0);
      table.position.set(-1.2, 0.35, 0);

      const bed = new THREE.Mesh(boxGeo, sofaMat);
      bed.scale.set(2.8, 0.65, 2.2);
      bed.position.set(-3.8, 0.4, -3.6);

      const tvFrame = new THREE.Mesh(boxGeo, darkTrimMat);
      tvFrame.scale.set(0.2, 1.8, 3.2);
      tvFrame.position.set(-w * 0.5 + 0.45, 2.1, 0);

      const tvScreenMat = new THREE.MeshBasicMaterial({ map: tvRig.texture });
      mats.push(tvScreenMat);
      const tvScreen = new THREE.Mesh(boxGeo, tvScreenMat);
      tvScreen.scale.set(0.24, 1.55, 2.9);
      tvScreen.position.set(-w * 0.5 + 0.48, 2.1, 0);

      group.add(sofa, table, bed, tvFrame, tvScreen);
    } else if (ep.kind === 'shop') {
      // Sales counter, shelves, colorful merchandise, and NPC cashier
      const counter = new THREE.Mesh(boxGeo, counterMat);
      counter.scale.set(1.2, 1.1, 5.2);
      const counterX = ep.doorFacing === 'E' ? -2.8 : 2.8;
      counter.position.set(counterX, 0.65, 0);

      const shelf = new THREE.Mesh(boxGeo, darkTrimMat);
      shelf.scale.set(1.0, 2.8, 8.5);
      shelf.position.set(ep.doorFacing === 'E' ? -w * 0.5 + 0.9 : w * 0.5 - 0.9, 1.5, 0);

      const accentMat = new THREE.MeshStandardMaterial({ color: ep.accentColor, roughness: 0.4 });
      mats.push(accentMat);
      for (let k = -3; k <= 3; k += 1.5) {
        const box = new THREE.Mesh(boxGeo, accentMat);
        box.scale.set(0.5, 0.55, 0.7);
        box.position.set(shelf.position.x, 1.9, k);
        group.add(box);
      }

      // Simple cashier figure behind counter
      const cashier = new THREE.Mesh(boxGeo, accentMat);
      cashier.scale.set(0.5, 1.4, 0.5);
      cashier.position.set(counterX + (ep.doorFacing === 'E' ? -1.1 : 1.1), 0.9, 0);

      group.add(counter, shelf, cashier);
    } else if (ep.kind === 'mosque') {
      // Procedural Fallback Mosque Dome + Twin Minarets + Mihrab + Chandelier
      const domeGeo = new THREE.SphereGeometry(7.2, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
      const minaretGeo = new THREE.CylinderGeometry(0.85, 1.1, 24, 12);
      const coneGeo = new THREE.ConeGeometry(1.1, 3.8, 12);
      const balconyGeo = new THREE.CylinderGeometry(1.5, 1.4, 0.5, 12);
      geos.push(domeGeo, minaretGeo, coneGeo, balconyGeo);

      const dome = new THREE.Mesh(domeGeo, domeMat);
      dome.position.y = h + 0.2;
      const finial = new THREE.Mesh(coneGeo, goldMat);
      finial.scale.set(0.3, 0.5, 0.3);
      finial.position.y = h + 8.0;
      targetParent.add(dome, finial);

      [-d * 0.5 - 1.4, d * 0.5 + 1.4].forEach((mz) => {
        const shaft = new THREE.Mesh(minaretGeo, wallMat);
        shaft.position.set(-w * 0.5 + 1.5, 12, mz);
        const balc = new THREE.Mesh(balconyGeo, domeMat);
        balc.position.set(-w * 0.5 + 1.5, 19.5, mz);
        const topCone = new THREE.Mesh(coneGeo, domeMat);
        topCone.position.set(-w * 0.5 + 1.5, 25.8, mz);
        targetParent.add(shaft, balc, topCone);
      });

      // Interior Mihrab & Minber on East wall
      const mihrab = new THREE.Mesh(boxGeo, goldMat);
      mihrab.scale.set(0.6, 4.2, 3.0);
      mihrab.position.set(w * 0.5 - 0.5, 2.2, 0);

      const chandelierGeo = new THREE.CylinderGeometry(2.4, 2.4, 0.25, 16);
      geos.push(chandelierGeo);
      const chandelier = new THREE.Mesh(chandelierGeo, goldMat);
      chandelier.position.set(0, h - 2.2, 0);

      targetParent.add(mihrab, chandelier);
    }

    scene.add(group);
  };

  ENTERABLE_PLACES.forEach(buildOpenWallBuilding);

  return {
    waterTex,
    tvRig,
    nightGlowMaterials,
    proceduralRoadsGroup,
    proceduralBridgeGroup,
    proceduralMosqueGroup,
    dispose: () => {
      dashInst.dispose();
      cityRoadInst.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
    },
  };
}
