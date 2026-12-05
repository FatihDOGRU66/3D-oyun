import {
  BoatState,
  CheckpointGate,
  CityBuilding,
  EnterablePlace,
  PedestrianAgent,
  PlaneState,
  PoliceCarState,
  TrafficAgent,
  VehicleState,
} from './types';

export const WORLD_BOUND = 880;
export const SEA_LEVEL = 0;

export const ROAD_XS = [-400, -320, -240, -160, -80, 0, 80] as const;
export const ROAD_ZS = [-400, -320, -240, -160, -80, 0, 80, 160, 240, 320, 400] as const;

// Expanded Mainland spans x in [-640, 142], z in [-620, 620]
// Sea channel separates Mainland from Island at x in [142, 272]
// FTH Bridge (bridge_road_lowpoly.glb) connects Mainland (x = 119.5, z = 0)
// over a 46m cable-stayed main tower at x = 228 to a 90° right-curving exit
// onto Airport Island at (x = 316.75, z = 41.25).
// Airport Island spans x in [272, 565], z in [-285, 285]

export interface BridgeSplineNode {
  x: number;
  z: number;
  y: number;
  halfWidth?: number;
}

export interface BridgeProjection {
  onDeck: boolean;
  deckY: number;
  s: number;
  lateral: number;
  halfWidth: number;
  tangentX: number;
  tangentZ: number;
}

export const FTH_BRIDGE_WEST_X = 119.5;
export const FTH_BRIDGE_EAST_EXIT_X = 316.75;
export const FTH_BRIDGE_EAST_EXIT_Z = 41.25;
export const FTH_BRIDGE_TOWER_X = 228.0;

export const FTH_BRIDGE_SPLINE: readonly BridgeSplineNode[] = [
  { x: 119.5, z: 0.0, y: 3.20, halfWidth: 4.16 },
  { x: 125.5, z: 0.0, y: 3.43, halfWidth: 4.16 },
  { x: 131.5, z: 0.0, y: 3.98, halfWidth: 4.16 },
  { x: 137.5, z: 0.0, y: 4.73, halfWidth: 4.16 },
  { x: 143.5, z: 0.0, y: 5.51, halfWidth: 4.16 },
  { x: 149.5, z: 0.0, y: 6.27, halfWidth: 4.16 },
  { x: 155.5, z: 0.0, y: 6.92, halfWidth: 4.16 },
  { x: 161.5, z: 0.0, y: 7.49, halfWidth: 4.16 },
  { x: 167.5, z: 0.0, y: 8.00, halfWidth: 4.16 },
  { x: 173.5, z: 0.0, y: 8.46, halfWidth: 4.16 },
  { x: 179.5, z: 0.0, y: 8.89, halfWidth: 4.16 },
  { x: 185.5, z: 0.0, y: 9.28, halfWidth: 4.16 },
  { x: 191.5, z: 0.0, y: 9.66, halfWidth: 4.16 },
  { x: 197.5, z: 0.0, y: 10.06, halfWidth: 4.16 },
  { x: 203.5, z: 0.0, y: 10.43, halfWidth: 4.16 },
  { x: 209.5, z: 0.0, y: 10.69, halfWidth: 4.16 },
  { x: 215.5, z: 0.0, y: 10.87, halfWidth: 4.16 },
  { x: 221.5, z: 0.0, y: 11.00, halfWidth: 4.16 },
  { x: 227.5, z: 0.0, y: 11.09, halfWidth: 4.16 },
  { x: 233.5, z: 0.0, y: 11.15, halfWidth: 4.16 },
  { x: 239.6, z: 0.0, y: 11.18, halfWidth: 4.16 },
  { x: 245.6, z: 0.0, y: 11.18, halfWidth: 4.16 },
  { x: 251.5, z: 0.0, y: 11.13, halfWidth: 4.16 },
  { x: 257.5, z: 0.0, y: 11.00, halfWidth: 4.16 },
  { x: 263.6, z: 0.0, y: 10.77, halfWidth: 4.16 },
  { x: 269.6, z: 0.25, y: 10.49, halfWidth: 4.16 },
  { x: 275.6, z: 0.50, y: 10.18, halfWidth: 4.16 },
  { x: 281.6, z: 1.00, y: 9.83, halfWidth: 4.16 },
  { x: 287.6, z: 1.88, y: 9.31, halfWidth: 4.16 },
  { x: 293.6, z: 3.88, y: 8.66, halfWidth: 4.16 },
  { x: 299.6, z: 6.88, y: 7.93, halfWidth: 4.16 },
  { x: 305.25, z: 11.0, y: 7.01, halfWidth: 4.16 },
  { x: 308.63, z: 14.0, y: 6.36, halfWidth: 4.16 },
  { x: 311.25, z: 17.0, y: 5.71, halfWidth: 4.16 },
  { x: 313.13, z: 20.0, y: 5.13, halfWidth: 4.16 },
  { x: 314.63, z: 23.0, y: 4.66, halfWidth: 4.16 },
  { x: 315.63, z: 26.0, y: 4.30, halfWidth: 4.16 },
  { x: 316.38, z: 29.0, y: 3.99, halfWidth: 4.16 },
  { x: 316.63, z: 32.0, y: 3.70, halfWidth: 4.16 },
  { x: 316.75, z: 35.0, y: 3.50, halfWidth: 4.16 },
  { x: 316.75, z: 38.0, y: 3.34, halfWidth: 4.16 },
  { x: 316.75, z: 41.25, y: 3.20, halfWidth: 4.16 },
];

const BRIDGE_SEG_STARTS: number[] = [];
const BRIDGE_SEG_LENS: number[] = [];
let bridgeTotalLen = 0;
for (let i = 0; i < FTH_BRIDGE_SPLINE.length - 1; i++) {
  const a = FTH_BRIDGE_SPLINE[i];
  const b = FTH_BRIDGE_SPLINE[i + 1];
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  BRIDGE_SEG_STARTS.push(bridgeTotalLen);
  BRIDGE_SEG_LENS.push(len);
  bridgeTotalLen += len;
}

export function projectOntoBridge(x: number, z: number): BridgeProjection {
  let bestDistSq = Infinity;
  let bestCx = FTH_BRIDGE_SPLINE[0].x;
  let bestCz = FTH_BRIDGE_SPLINE[0].z;
  let bestY = FTH_BRIDGE_SPLINE[0].y;
  let bestHw = FTH_BRIDGE_SPLINE[0].halfWidth ?? 4.16;
  let bestTx = 1;
  let bestTz = 0;
  let bestS = 0;

  for (let i = 0; i < FTH_BRIDGE_SPLINE.length - 1; i++) {
    const a = FTH_BRIDGE_SPLINE[i];
    const b = FTH_BRIDGE_SPLINE[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const segLen = BRIDGE_SEG_LENS[i];
    if (segLen < 1e-6) continue;
    const segLenSq = segLen * segLen;
    const rawT = ((x - a.x) * abx + (z - a.z) * abz) / segLenSq;
    const t = Math.max(0, Math.min(1, rawT));
    const cx = a.x + abx * t;
    const cz = a.z + abz * t;
    const dx = x - cx;
    const dz = z - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestCx = cx;
      bestCz = cz;
      bestY = a.y + (b.y - a.y) * t;
      const hwA = a.halfWidth ?? 4.16;
      const hwB = b.halfWidth ?? 4.16;
      bestHw = hwA + (hwB - hwA) * t;
      bestTx = abx / segLen;
      bestTz = abz / segLen;
      bestS = (BRIDGE_SEG_STARTS[i] + segLen * t) / bridgeTotalLen;
    }
  }

  // Right-hand perpendicular normal in (X, Z) space where +Y is up: right = (-tz, tx)
  const lateral = (x - bestCx) * -bestTz + (z - bestCz) * bestTx;
  const dist = Math.sqrt(bestDistSq);
  const onDeck = dist <= bestHw + 0.65;

  return {
    onDeck,
    deckY: bestY,
    s: bestS,
    lateral,
    halfWidth: bestHw,
    tangentX: bestTx,
    tangentZ: bestTz,
  };
}

export function isOnBridgeDeck(x: number, z: number): boolean {
  return projectOntoBridge(x, z).onDeck;
}

export function bridgeDeckHeightAt(x: number, z = 0): number {
  return projectOntoBridge(x, z).deckY;
}

export function groundHeightAt(x: number, z: number): number {
  // Bridge surface takes precedence when on FTH Bridge corridor
  const bridgeProj = projectOntoBridge(x, z);
  if (bridgeProj.onDeck) {
    return bridgeProj.deckY;
  }

  // Airport Island (expanded plateau + eastern scenic ridge behind runway)
  if (x >= 272 && x <= 565 && Math.abs(z) <= 285) {
    // Seamless 3.2m elevated plateau covering curved FTH Bridge exit (316.75, 41.25) -> Apron
    if (x >= 280 && x <= 360 && z >= -18 && z <= 74) {
      return 3.2;
    }
    const edgeX = Math.min(x - 272, 565 - x);
    const edgeZ = 285 - Math.abs(z);
    const coastFactor = Math.min(1, Math.min(edgeX, edgeZ) / 20);
    if (coastFactor <= 0.14) return -1.3;
    const basePlateau = 3.2 * Math.min(1, coastFactor * 1.45);
    // Scenic ridge east of runway (x > 478)
    const eastRidge =
      x > 478 && x < 545 && Math.abs(z) < 210
        ? 13.5 *
          Math.sin(Math.min(1, (x - 478) / 67) * Math.PI) *
          Math.cos((z / 210) * (Math.PI * 0.48))
        : 0;
    return basePlateau + eastRidge;
  }

  // Solid earthen abutment under the FTH Bridge west stone embankment (x = 120..151, |z| <= 6.2)
  if (x > 142 && x <= 151 && Math.abs(z) <= 6.2) {
    return 3.2;
  }

  // Sea channel & outer ocean around massively expanded mainland
  if (x > 142 || x < -640 || Math.abs(z) > 620) {
    return -2.5;
  }

  // Seamless west approach abutment for FTH Bridge along z = 0 (x in 98..140, |z| <= 13)
  const inBridgeApproachCorridor = x >= 98 && x <= 140 && Math.abs(z) <= 13;

  // Smooth mainland coastal slope near eastern edge (except bridge approach corridor)
  let coastHeight = 3.2;
  if (x > 118 && !inBridgeApproachCorridor) {
    const t = Math.min(1, (x - 118) / 24);
    const zBlend = Math.abs(z) < 20 ? Math.max(0, (Math.abs(z) - 13) / 7) : 1;
    coastHeight = 3.2 * (1 - t * zBlend) - 1.5 * t * zBlend;
  }
  // Western & North/South outer shoreline drop-off
  if (x < -595) {
    const t = Math.min(1, (-595 - x) / 45);
    coastHeight = Math.min(coastHeight, 3.2 * (1 - t) - 1.6 * t);
  }
  if (Math.abs(z) > 575) {
    const t = Math.min(1, (Math.abs(z) - 575) / 45);
    coastHeight = Math.min(coastHeight, 3.2 * (1 - t) - 1.6 * t);
  }
  // Sandy coastal peninsula cove in SE (x in 110..138, z in -135..-55)
  if (x > 112 && z < -55 && z > -135) {
    const coveT = Math.min(1, (x - 112) / 26);
    coastHeight = Math.min(coastHeight, 3.2 * (1 - coveT * 0.85) + 0.45 * coveT);
  }

  // Flat concrete pad for the State Prison compound at (-200, -280)
  const distPrisonPad = Math.max(Math.abs(x + 200), Math.abs(z + 280));
  if (distPrisonPad <= 29.5) {
    return 3.2;
  }
  const prisonPadBlend = Math.max(0, Math.min(1, (distPrisonPad - 29.5) / 6.5));

  // Keep central spawn downtown grid flat at 3.2m
  const centralFlatX = Math.max(0, Math.min(1, (Math.abs(x) - 72) / 36));
  const centralFlatZ = Math.max(0, Math.min(1, (Math.abs(z) - 72) / 36));
  const centralFlat = Math.max(centralFlatX, centralFlatZ);

  // Keep bridge approach corridor around z=0, x in [85, 142] smooth at 3.2m
  const bridgeApproachBlend =
    x > 85 && Math.abs(z) < 24
      ? Math.max(0, (Math.abs(z) - 13) / 11)
      : 1;

  // Pronounced Geographic Landforms across the expanded world:
  // 1. Inner Kuzey Park Tepesi (scenic emerald hill inside north-west city at (-175, 165))
  const parkHillNW =
    11.5 * Math.exp(-((x + 175) ** 2 + (z - 165) ** 2) / 4200);

  // 2. Massive Outer Kuzeybatı Zirve Dağı (twin-peak alpine range up to +38m)
  const mountainNW =
    35.0 * Math.exp(-((x + 485) ** 2 + (z - 465) ** 2) / 15000) +
    22.0 * Math.exp(-((x + 390) ** 2 + (z - 505) ** 2) / 11000);

  // 3. Outer Batı Sıradağları (rugged western mountain range rising +30m)
  const ridgeWest =
    29.0 * Math.exp(-((x + 545) ** 2) / 4800 - (z ** 2) / 95000);

  // 4. Outer Güneybatı Yaylası (high terrace plateau +24m)
  const plateauSW =
    24.0 * Math.exp(-((x + 475) ** 2 + (z + 455) ** 2) / 16500);

  // 5. Outer Kuzey Sırtı (scenic northern hills +20m)
  const ridgeN =
    19.0 * Math.exp(-((x - 30) ** 2 + (z - 485) ** 2) / 14000);

  // 6. Güneydoğu Vadi Gölü (deep valley rim +8m surrounding a sunken lake basin down to -1.7m)
  const distValleyLake = Math.hypot(x - 78, z + 178);
  const valleyRim =
    9.5 * Math.exp(-((distValleyLake - 56) ** 2) / 750);
  const lakeBasin =
    -5.0 * Math.exp(-(distValleyLake ** 2) / 1450);

  // 7. Southern Outer Canyon & Lake Basin (-240, -470)
  const distSouthBasin = Math.hypot(x + 210, z + 470);
  const southRim = 14.0 * Math.exp(-((distSouthBasin - 70) ** 2) / 1200);
  const southLake = -5.2 * Math.exp(-(distSouthBasin ** 2) / 2200);

  // Gentle rolling countryside waves
  const roll = Math.sin(x * 0.016) * Math.cos(z * 0.016) * 1.3;

  const terrainWave =
    centralFlat *
    bridgeApproachBlend *
    prisonPadBlend *
    (parkHillNW + mountainNW + ridgeWest + plateauSW + ridgeN + valleyRim + lakeBasin + southRim + southLake + roll);

  // Keep primary cross-avenues (x=0, z=0) smoothly graded near the harbor & city core
  const mainAxisSmooth =
    Math.abs(x) < 12 && z < 410 && z > -410
      ? 0.25
      : Math.abs(z) < 12 && x > -460
        ? 0.12
        : 1.0;

  return Math.max(-2.3, coastHeight + terrainWave * mainAxisSmooth);
}

export const PRISON_COMPOUND = {
  centerX: -200,
  centerZ: -280,
  groundY: 3.2,
  scale: 180,
  spawnX: -200,
  spawnZ: -274,
  spawnYaw: -Math.PI / 2,
  digSpotX: -215.6,
  digSpotZ: -274.4,
  breachWallX: -216.6,
  breachMinZ: -276.8,
  breachMaxZ: -272.0,
  escapeMinX: -222.5,
  yardMinX: -216.2,
  yardMaxX: -185.2,
  yardMinZ: -279.2,
  yardMaxZ: -268.2,
  outerMinX: -221.2,
  outerMaxX: -184.5,
  outerMinZ: -300.0,
  outerMaxZ: -267.5,
  getawayCarX: -234,
  getawayCarZ: -274,
} as const;

export function getZoneName(x: number, z: number): string {
  if (isOnBridgeDeck(x, z)) return 'FTH Köprüsü';
  if (Math.abs(x - PRISON_COMPOUND.centerX) <= 30 && Math.abs(z - PRISON_COMPOUND.centerZ) <= 30) {
    return 'Şehir Hapishanesi';
  }
  if (x >= 270) return 'Ada Havalimanı';
  if (x > 108 && z >= -50 && z <= 70) return 'Sahil Limanı';
  if (x > 102 && z < -50 && z > -145) return 'Kumsal Sahil';
  if (x < -380 && z > 360) return 'Kuzeybatı Zirvesi';
  if (x < -480 && Math.abs(z) <= 340) return 'Batı Sıradağları';
  if (x < -370 && z < -360) return 'Güneybatı Yaylası';
  if (x > 25 && z < -125 && z > -245) return 'Vadi Gölü';
  if (x < -120 && z > 110 && z < 230) return 'Kuzey Park Tepesi';
  if (Math.hypot(x, z) > 250) return 'Yeni Şehir Banliyösü';
  if (Math.hypot(x, z) > 135) return 'Büyük Bulvarlar';
  return 'Şehir Merkezi';
}

// 6 Enterable Shops + Home + Mosque
export const ENTERABLE_PLACES: EnterablePlace[] = [
  {
    id: 'home',
    kind: 'home',
    name: 'Evim',
    category: 'Konut · TV & Dinlenme',
    x: -24,
    z: 20,
    width: 14,
    depth: 12,
    height: 5.5,
    doorFacing: 'E',
    accentColor: '#f59e0b',
    interactX: -26.5,
    interactZ: 20,
    interactLabel: 'Televizyon İzle',
  },
  {
    id: 'mosque',
    kind: 'mosque',
    name: 'Merkez Camii',
    category: 'İbadet · 5 Vakit Ezan',
    x: 28,
    z: 24,
    width: 22,
    depth: 22,
    height: 11,
    doorFacing: 'W',
    accentColor: '#10b981',
    interactX: 29.5,
    interactZ: 24,
    interactLabel: 'Namaz Kıl',
  },
  {
    id: 'shop-market',
    kind: 'shop',
    name: 'Yıldız Süpermarket',
    category: 'Market',
    x: -24,
    z: -24,
    width: 14,
    depth: 12,
    height: 5.2,
    doorFacing: 'E',
    accentColor: '#38bdf8',
    interactX: -26,
    interactZ: -24,
    interactLabel: 'Alışveriş Yap',
    items: [
      { name: 'Soğuk Su', price: 15 },
      { name: 'Enerji İçeceği', price: 45 },
      { name: 'Atıştırmalık Paket', price: 35 },
    ],
  },
  {
    id: 'shop-cafe',
    kind: 'shop',
    name: 'Boğaz Kahvehanesi',
    category: 'Kafe & Çay Evi',
    x: 24,
    z: -24,
    width: 14,
    depth: 12,
    height: 5.0,
    doorFacing: 'W',
    accentColor: '#fb923c',
    interactX: 26,
    interactZ: -24,
    interactLabel: 'Kahve & Çay Sipariş Et',
    items: [
      { name: 'Türk Kahvesi', price: 50 },
      { name: 'Demli Çay', price: 20 },
      { name: 'Tost Menü', price: 95 },
    ],
  },
  {
    id: 'shop-bakery',
    kind: 'shop',
    name: 'Sıcak Fırın',
    category: 'Fırın & Pastane',
    x: -24,
    z: 62,
    width: 14,
    depth: 12,
    height: 5.0,
    doorFacing: 'E',
    accentColor: '#fbbf24',
    interactX: -26,
    interactZ: 62,
    interactLabel: 'Fırın Tezgahı',
    items: [
      { name: 'Çıtır Simit', price: 18 },
      { name: 'Su Böreği', price: 85 },
      { name: 'Baklava Kutusu', price: 240 },
    ],
  },
  {
    id: 'shop-tech',
    kind: 'shop',
    name: 'TeknoDünya',
    category: 'Elektronik Mağazası',
    x: 24,
    z: 62,
    width: 14,
    depth: 12,
    height: 5.6,
    doorFacing: 'W',
    accentColor: '#6366f1',
    interactX: 26,
    interactZ: 62,
    interactLabel: 'Teknoloji Reyonu',
    items: [
      { name: 'Araç Kamerası', price: 450 },
      { name: 'Akıllı Saat', price: 890 },
      { name: 'Kablosuz Kulaklık', price: 620 },
    ],
  },
  {
    id: 'shop-boutique',
    kind: 'shop',
    name: 'Cadde Butik',
    category: 'Giyim Mağazası',
    x: -24,
    z: -62,
    width: 14,
    depth: 12,
    height: 5.2,
    doorFacing: 'E',
    accentColor: '#ec4899',
    interactX: -26,
    interactZ: -62,
    interactLabel: 'Koleksiyona Bak',
    items: [
      { name: 'Yarış Ceketi', price: 780 },
      { name: 'Güneş Gözlüğü', price: 290 },
      { name: 'Deri Eldiven', price: 190 },
    ],
  },
  {
    id: 'shop-garage',
    kind: 'shop',
    name: 'Turbo Oto Aksesuar',
    category: 'Oto Modifiye Dükkanı',
    x: 24,
    z: -62,
    width: 14,
    depth: 12,
    height: 5.4,
    doorFacing: 'W',
    accentColor: '#ef4444',
    interactX: 26,
    interactZ: -62,
    interactLabel: 'Oto Parça & Aksesuar',
    items: [
      { name: 'Performans Lastik Seti', price: 950 },
      { name: 'Seramik Boya Koruma', price: 600 },
      { name: 'Turbo Hava Filtresi', price: 420 },
    ],
  },
];

// Deterministic sprawling metropolis generator (skyscrapers, mid-rise apartments, suburban houses)
function generateCityBuildings(): CityBuilding[] {
  const list: CityBuilding[] = [];
  const roadXs = ROAD_XS;
  const roadZs = ROAD_ZS;

  const isClear = (x: number, z: number, w: number, d: number): boolean => {
    const hw = w * 0.5;
    const hd = d * 0.5;

    // 1. Keep above sea/lake water and off steep cliff edges
    const hCenter = groundHeightAt(x, z);
    if (hCenter < 1.8) return false;
    const hMax = Math.max(
      groundHeightAt(x - hw, z - hd),
      groundHeightAt(x + hw, z + hd),
    );
    const hMin = Math.min(
      groundHeightAt(x - hw, z - hd),
      groundHeightAt(x + hw, z + hd),
    );
    if (hMin < 1.2 || hMax - hMin > 5.5) return false;

    // Keep Kuzey Park Tepesi (-175, 165) peak clear while packing its surroundings
    if (Math.hypot(x + 175, z - 165) < 28) return false;

    // Keep State Prison (-200, -280) city block completely clear
    if (Math.abs(x + 200) < hw + 30 && Math.abs(z + 280) < hd + 30) return false;

    // 2. Keep main avenues and pedestrian sidewalks clear (12.2m half-width corridor)
    for (const rx of roadXs) {
      if (Math.abs(x - rx) < hw + 12.2) return false;
    }
    for (const rz of roadZs) {
      if (Math.abs(z - rz) < hd + 12.2) return false;
    }

    // 3. Keep harbor shoreline & parked car zones clear
    if (x > 96 && z > -25 && z < 65) return false;
    if (Math.abs(x - 13) < hw + 4.2 && Math.abs(z + 14) < hd + 4.8) return false;
    if (Math.abs(x - 13) < hw + 4.2 && Math.abs(z - 52) < hd + 4.8) return false;
    if (Math.abs(x + 14) < hw + 4.2 && Math.abs(z - 18) < hd + 4.8) return false;

    // 4. Keep Enterable Places clear with compact doorway clearance
    for (const ep of ENTERABLE_PLACES) {
      if (
        Math.abs(x - ep.x) < hw + ep.width * 0.5 + 3.0 &&
        Math.abs(z - ep.z) < hd + ep.depth * 0.5 + 3.0
      ) {
        return false;
      }
    }

    // 5. Tightly pack adjacent buildings in city core (0.7m alleys), 1.8m in outer suburbs
    const minAlleyGap = Math.hypot(x, z) < 275 ? 0.7 : 1.8;
    for (const b of list) {
      if (
        Math.abs(x - b.x) < hw + b.width * 0.5 + minAlleyGap &&
        Math.abs(z - b.z) < hd + b.depth * 0.5 + minAlleyGap
      ) {
        return false;
      }
    }
    return true;
  };

  let idx = 0;
  const hues = [205, 195, 215, 34, 185, 350, 260, 165, 25];

  // A. Ultra-dense 3x3 grid inside every 80m downtown & midtown block, plus outer suburban blocks
  const blockOriginsX = [-320, -240, -160, -80, 0];
  const blockOriginsZ = [-320, -240, -160, -80, 0, 80, 160, 240];
  const subOffsets = [21.5, 40.0, 58.5];

  for (let bxIdx = 0; bxIdx < blockOriginsX.length; bxIdx++) {
    for (let bzIdx = 0; bzIdx < blockOriginsZ.length; bzIdx++) {
      const originX = blockOriginsX[bxIdx];
      const originZ = blockOriginsZ[bzIdx];
      for (let sx = 0; sx < subOffsets.length; sx++) {
        for (let sz = 0; sz < subOffsets.length; sz++) {
          const bx = originX + subOffsets[sx];
          const bz = originZ + subOffsets[sz];
          idx++;
          const dist = Math.hypot(bx, bz);
          const inCore = bx >= -255 && bx <= 90 && Math.abs(bz) <= 255;

          // Keep outer far-rim suburbs slightly more varied while leaving zero empty plots in city center
          if (!inCore && dist > 330 && (sx + sz + bxIdx + bzIdx) % 3 === 1) continue;

          let kind: CityBuilding['kind'];
          if (dist < 175) {
            kind = idx % 4 === 0 ? 'apartment' : 'skyscraper';
          } else if (dist < 285) {
            kind = idx % 3 === 0 ? 'apartment' : idx % 5 === 0 ? 'house' : 'skyscraper';
          } else {
            kind = idx % 4 === 0 ? 'apartment' : 'house';
          }

          const baseW =
            kind === 'skyscraper'
              ? 17.2 + ((idx * 3) % 2) * 0.4
              : kind === 'apartment'
                ? 16.6 + ((idx * 5) % 2) * 0.6
                : 12.0 + (idx % 3) * 1.2;
          const baseD =
            kind === 'skyscraper'
              ? 17.2 + ((idx * 7) % 2) * 0.4
              : kind === 'apartment'
                ? 16.6 + ((idx * 3) % 2) * 0.6
                : 12.0 + ((idx + 1) % 3) * 1.2;

          const height =
            kind === 'skyscraper'
              ? 40 + ((idx * 17) % 68) // 40m .. 107m towers
              : kind === 'apartment'
                ? 17 + ((idx * 11) % 16)
                : 7.0 + (idx % 4) * 1.3;

          const style = (idx % 3) as 0 | 1 | 2;
          const accentHue =
            kind === 'house' ? [28, 38, 195, 16, 150][idx % 5] : hues[idx % hues.length];

          // Try full dense 17.4m footprint first, then smaller infill footprints near shops/cars
          const sizeScales = inCore ? [1.0, 0.86, 0.74] : [1.0, 0.82];
          for (const sc of sizeScales) {
            const w = Number((baseW * sc).toFixed(2));
            const d = Number((baseD * sc).toFixed(2));
            if (isClear(bx, bz, w, d)) {
              list.push({
                id: `${kind}-${idx}`,
                kind,
                x: bx,
                z: bz,
                width: w,
                depth: d,
                height,
                style,
                accentHue,
              });
              break;
            }
          }
        }
      }
    }
  }

  // B. Central Block Infill behind & beside Enterable Places & East Avenue Strip
  const centralInfill: [number, number, number, number, CityBuilding['kind'], number][] = [
    [-41.5, 21.5, 13.5, 15, 'skyscraper', 66],
    [-41.5, -21.5, 13.5, 15, 'skyscraper', 58],
    [-41.5, 58.5, 13.5, 15, 'skyscraper', 62],
    [-41.5, -58.5, 13.5, 15, 'skyscraper', 54],
    [41.5, -21.5, 13.5, 15, 'skyscraper', 64],
    [41.5, 58.5, 13.5, 15, 'skyscraper', 72],
    [41.5, -58.5, 13.5, 15, 'skyscraper', 56],
    [42.5, 45.0, 12.5, 10, 'apartment', 26],
    [102, -46, 14, 16, 'apartment', 24],
    [102, -68, 14, 16, 'apartment', 22],
    [102, 102, 14, 16, 'skyscraper', 46],
    [102, 124, 14, 16, 'apartment', 26],
  ];
  centralInfill.forEach(([fx, fz, fw, fd, fkind, fh], k) => {
    if (isClear(fx, fz, fw, fd)) {
      list.push({
        id: `infill-${k}`,
        kind: fkind,
        x: fx,
        z: fz,
        width: fw,
        depth: fd,
        height: fh,
        style: (k % 3) as 0 | 1 | 2,
        accentHue: hues[(k + 2) % hues.length],
      });
    }
  });

  // C. Additional Outer Suburban Neighborhoods (West, Far North, Far South)
  const extraSuburbs: [number, number][] = [
    [-372, -372], [-346, -372], [-372, -346], [-346, -346],
    [-372, -214], [-346, -186], [-372, -136], [-346, -56], [-372, 30], [-346, 106], [-372, 186], [-346, 266], [-372, 346],
    [-435, -185], [-435, -135], [-435, -55], [-435, 55], [-435, 135], [-435, 185],
    [-265, -430], [-215, -430], [-135, -430], [-55, -430], [35, -430],
    [-265, 430], [-215, 430], [-135, 430], [-55, 430], [35, 430],
    [54, -106], [54, 106], [32, -104],
  ];
  extraSuburbs.forEach(([hx, hz], k) => {
    const w = 11 + (k % 3);
    const d = 11 + ((k + 1) % 3);
    const h = 7.2 + (k % 4) * 1.3;
    if (isClear(hx, hz, w, d)) {
      list.push({
        id: `suburb-${k}`,
        kind: 'house',
        x: hx,
        z: hz,
        width: w,
        depth: d,
        height: h,
        style: (k % 3) as 0 | 1 | 2,
        accentHue: [28, 38, 195, 16, 150][k % 5],
      });
    }
  });

  // D. Airport Island Terminal, Control Tower & Hangars (west of wide apron)
  list.push(
    { id: 'ap-term', kind: 'apartment', x: 320, z: -85, width: 32, depth: 26, height: 13, style: 0, accentHue: 195 },
    { id: 'ap-tower', kind: 'skyscraper', x: 326, z: -118, width: 9, depth: 9, height: 34, style: 2, accentHue: 175 },
    { id: 'ap-hangar1', kind: 'hangar', x: 322, z: 85, width: 30, depth: 24, height: 11, style: 2, accentHue: 210 },
    { id: 'ap-hangar2', kind: 'hangar', x: 322, z: 122, width: 28, depth: 22, height: 10.5, style: 1, accentHue: 200 },
  );

  return list;
}

// Dense expansive city skyline, apartments, suburban houses, and airport facilities
export const CITY_BUILDINGS: CityBuilding[] = generateCityBuildings();

export const AIRPORT_RUNWAY = {
  centerX: 430,
  width: 60,
  length: 480,
  halfWidth: 30,
  halfLength: 240,
  apronMinX: 344,
  apronMaxX: 400,
  apronHalfZ: 145,
};

export const PARKED_CARS_INIT: VehicleState[] = [
  {
    id: 'car-player',
    variant: 'coupe',
    colorHex: '#c81422',
    x: 0,
    y: groundHeightAt(0, 0),
    z: 0,
    vx: 0,
    vz: 0,
    rotation: 0,
    speedKmh: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    gear: 'N (BOŞ)',
    rpmRatio: 0.12,
    isDrifting: false,
    isBraking: false,
    vy: 0,
    isAirborne: false,
  },
  {
    id: 'car-home-suv',
    variant: 'suv',
    colorHex: '#1e3a8a',
    x: -14,
    y: groundHeightAt(-14, 18),
    z: 18,
    vx: 0,
    vz: 0,
    rotation: 0,
    speedKmh: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    gear: 'N (BOŞ)',
    rpmRatio: 0.1,
    isDrifting: false,
    isBraking: false,
    vy: 0,
    isAirborne: false,
  },
  {
    id: 'car-taxi',
    variant: 'taxi',
    colorHex: '#eab308',
    x: 13,
    y: groundHeightAt(13, -14),
    z: -14,
    vx: 0,
    vz: 0,
    rotation: Math.PI,
    speedKmh: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    gear: 'N (BOŞ)',
    rpmRatio: 0.1,
    isDrifting: false,
    isBraking: false,
    vy: 0,
    isAirborne: false,
  },
  {
    id: 'car-muscle',
    variant: 'muscle',
    colorHex: '#059669',
    x: 13,
    y: groundHeightAt(13, 52),
    z: 52,
    vx: 0,
    vz: 0,
    rotation: 0,
    speedKmh: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    gear: 'N (BOŞ)',
    rpmRatio: 0.1,
    isDrifting: false,
    isBraking: false,
    vy: 0,
    isAirborne: false,
  },
  {
    id: 'car-harbor-sedan',
    variant: 'sedan',
    colorHex: '#e2e8f0',
    x: 106,
    y: groundHeightAt(106, 14),
    z: 14,
    vx: 0,
    vz: 0,
    rotation: Math.PI / 2,
    speedKmh: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    gear: 'N (BOŞ)',
    rpmRatio: 0.1,
    isDrifting: false,
    isBraking: false,
    vy: 0,
    isAirborne: false,
  },
  {
    id: 'car-airport-suv',
    variant: 'suv',
    colorHex: '#f97316',
    x: 302,
    y: groundHeightAt(302, -55),
    z: -55,
    vx: 0,
    vz: 0,
    rotation: 0,
    speedKmh: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    gear: 'N (BOŞ)',
    rpmRatio: 0.1,
    isDrifting: false,
    isBraking: false,
    vy: 0,
    isAirborne: false,
  },
];

export const INITIAL_BOAT: BoatState = {
  x: 148,
  y: SEA_LEVEL + 0.15,
  z: 28,
  vx: 0,
  vz: 0,
  rotation: Math.PI * 0.45,
  speedKmh: 0,
  roll: 0,
  pitch: 0,
};

// 4 Distinct Planes Staged Flight-Ready on the Wide 60x480m Runway (facing +Z along runway)
export const INITIAL_PLANES: PlaneState[] = [
  {
    id: 'plane-fighter',
    variant: 'fighter',
    name: 'F-16 Şahin Jet',
    x: 414,
    y: 4.35,
    z: -195,
    yaw: 0,
    pitch: 0,
    roll: 0,
    speedMs: 0,
    throttle: 0,
    isAirborne: false,
    isCrashing: false,
    crashTimer: 0,
    propSpin: 0,
    spawnX: 414,
    spawnZ: -195,
    spawnYaw: 0,
  },
  {
    id: 'plane-airliner',
    variant: 'airliner',
    name: 'CityJet CRJ-900 Yolcu',
    x: 446,
    y: 5.15,
    z: -195,
    yaw: 0,
    pitch: 0,
    roll: 0,
    speedMs: 0,
    throttle: 0,
    isAirborne: false,
    isCrashing: false,
    crashTimer: 0,
    propSpin: 0,
    spawnX: 446,
    spawnZ: -195,
    spawnYaw: 0,
  },
  {
    id: 'plane-prop',
    variant: 'prop',
    name: 'Cessna Akrobasi',
    x: 414,
    y: 4.25,
    z: -145,
    yaw: 0,
    pitch: 0,
    roll: 0,
    speedMs: 0,
    throttle: 0,
    isAirborne: false,
    isCrashing: false,
    crashTimer: 0,
    propSpin: 0,
    spawnX: 414,
    spawnZ: -145,
    spawnYaw: 0,
  },
  {
    id: 'plane-bizjet',
    variant: 'bizjet',
    name: 'Kartal Özel Jet',
    x: 446,
    y: 4.45,
    z: -145,
    yaw: 0,
    pitch: 0,
    roll: 0,
    speedMs: 0,
    throttle: 0,
    isAirborne: false,
    isCrashing: false,
    crashTimer: 0,
    propSpin: 0,
    spawnX: 446,
    spawnZ: -145,
    spawnYaw: 0,
  },
];

export const INITIAL_PEDESTRIANS: PedestrianAgent[] = [
  {
    id: 1,
    name: 'Ahmet Amca',
    role: 'Mahalle Sakini',
    x: -11.5,
    z: 14,
    baseX: -11.5,
    baseZ: 14,
    dir: 1,
    axis: 'z',
    range: 14,
    speed: 1.4,
    shirtColor: 0x3b82f6,
    walkPhase: 0,
    dialogue: [
      'Hoş geldin evladım! Hava bugün mis gibi, uzun bir gün bizi bekliyor.',
      'Karşıdaki Merkez Camii’nde 5 vakit ezan okunuyor, vaktinde uğramayı unutma.',
      'Evin hemen şurada; içeride televizyonu açıp dinlenebilirsin.',
    ],
  },
  {
    id: 2,
    name: 'Zeynep',
    role: 'Mimar',
    x: 11.5,
    z: 36,
    baseX: 11.5,
    baseZ: 36,
    dir: -1,
    axis: 'z',
    range: 16,
    speed: 1.6,
    shirtColor: 0xec4899,
    walkPhase: 1.2,
    dialogue: [
      'Doğu sahilindeki FTH Köprüsü’nü gördün mü? Tam bir mühendislik harikası!',
      'Köprüyü geçersen doğrudan Ada Havalimanı’na ulaşırsın.',
      'Kuzey Tepesi’ne çıkarsan tüm şehri yüksekten izleyebilirsin.',
    ],
  },
  {
    id: 3,
    name: 'Kaptan Murat',
    role: 'Liman Görevlisi',
    x: 122,
    z: 18,
    baseX: 122,
    baseZ: 18,
    dir: 1,
    axis: 'z',
    range: 18,
    speed: 1.3,
    shirtColor: 0x06b6d4,
    walkPhase: 2.1,
    dialogue: [
      'İskelede bağlı hız teknesi hazır! [F] tuşuyla tekneye atlayıp denize açılabilirsin.',
      'FTH Köprüsü’nün altından tekneyle geçip Ada etrafında tur atmak harika.',
    ],
  },
  {
    id: 4,
    name: 'Selin',
    role: 'Kafe Baristası',
    x: 12,
    z: -24,
    baseX: 12,
    baseZ: -24,
    dir: 1,
    axis: 'z',
    range: 12,
    speed: 1.5,
    shirtColor: 0xf59e0b,
    walkPhase: 0.7,
    dialogue: [
      'Boğaz Kahvehanesi’nde taze çay ve Türk kahvemiz var, içeri buyur!',
      'Akşam saatlerinde dükkanların ışıkları çok güzel görünüyor.',
    ],
  },
  {
    id: 5,
    name: 'Pilot Emre',
    role: 'Havalimanı Teknisyeni',
    x: 348,
    z: -42,
    baseX: 348,
    baseZ: -42,
    dir: 1,
    axis: 'z',
    range: 25,
    speed: 1.7,
    shirtColor: 0x10b981,
    walkPhase: 1.9,
    dialogue: [
      'Apronda 4 farklı uçağımız hazır: F-16 Jet, Yolcu Uçağı, Pervaneli Akrobasi ve Özel Jet!',
      'Pistte hızlandıktan sonra [Q] veya [Yukarı Ok] ile burnu kaldırıp havalanabilirsin.',
      'Aman dikkat! Havadayken binalara veya yere çarparsan uçak alev alır.',
    ],
  },
  {
    id: 6,
    name: 'Usta Kemal',
    role: 'Modifiye Ustası',
    x: 12,
    z: -62,
    baseX: 12,
    baseZ: -62,
    dir: -1,
    axis: 'z',
    range: 14,
    speed: 1.35,
    shirtColor: 0xef4444,
    walkPhase: 3.0,
    dialogue: [
      'Aracının rengini ve jantlarını değiştirmek istersen üst menüdeki Modifiye [G] butonuna bas!',
      'Direksiyon hassasiyetini şehir sürüşüne göre yumuşattık, virajları keyifle dönebilirsin.',
    ],
  },
];

export const INITIAL_TRAFFIC: TrafficAgent[] = [
  { id: 1, x: -4.2, z: -140, rotation: 0, speed: 13, axis: 'z', lanePos: -4.2, minLimit: -380, maxLimit: 380, dir: 1, color: 0x334155 },
  { id: 2, x: 4.2, z: 120, rotation: Math.PI, speed: 14, axis: 'z', lanePos: 4.2, minLimit: -380, maxLimit: 380, dir: -1, color: 0x1d4ed8 },
  { id: 3, x: -75, z: 4.2, rotation: Math.PI / 2, speed: 14, axis: 'x', lanePos: 4.2, minLimit: -420, maxLimit: 108, dir: 1, color: 0xf8fafc },
  { id: 4, x: -140, z: -4.2, rotation: -Math.PI / 2, speed: 14, axis: 'x', lanePos: -4.2, minLimit: -420, maxLimit: 108, dir: -1, color: 0xd97706 },
  { id: 5, x: -84.2, z: -40, rotation: 0, speed: 12, axis: 'z', lanePos: -84.2, minLimit: -380, maxLimit: 380, dir: 1, color: 0x0f766e },
  { id: 6, x: -164.2, z: 60, rotation: 0, speed: 13, axis: 'z', lanePos: -164.2, minLimit: -360, maxLimit: 360, dir: 1, color: 0xb91c1c },
  { id: 7, x: -235.8, z: -110, rotation: Math.PI, speed: 13, axis: 'z', lanePos: -235.8, minLimit: -360, maxLimit: 360, dir: -1, color: 0x6d28d9 },
  { id: 8, x: -120, z: 84.2, rotation: Math.PI / 2, speed: 12, axis: 'x', lanePos: 84.2, minLimit: -410, maxLimit: 90, dir: 1, color: 0x0284c7 },
  { id: 9, x: -180, z: -84.2, rotation: -Math.PI / 2, speed: 13, axis: 'x', lanePos: -84.2, minLimit: -410, maxLimit: 90, dir: -1, color: 0x15803d },
  { id: 10, x: -324.2, z: 120, rotation: 0, speed: 14, axis: 'z', lanePos: -324.2, minLimit: -350, maxLimit: 350, dir: 1, color: 0xf59e0b },
];

// 8-Gate City & FTH Bridge Street Circuit
export const CHECKPOINT_GATES: CheckpointGate[] = [
  { id: 1, x: 0, z: 46, rotationY: 0, radius: 8.5, label: 'Merkez Bulvarı' },
  { id: 2, x: 0, z: 96, rotationY: 0, radius: 8.5, label: 'Kuzey Kavşağı' },
  { id: 3, x: -80, z: 80, rotationY: Math.PI / 2, radius: 8.5, label: 'Tepe Yolu' },
  { id: 4, x: -80, z: -80, rotationY: 0, radius: 8.5, label: 'Güneybatı Yokuşu' },
  { id: 5, x: 0, z: -80, rotationY: Math.PI / 2, radius: 8.5, label: 'Vadi Çıkışı' },
  { id: 6, x: 105, z: 0, rotationY: Math.PI / 2, radius: 8.5, label: 'Liman Girişi' },
  { id: 7, x: 210, z: 0, rotationY: Math.PI / 2, radius: 9.0, label: 'FTH Köprüsü Zirvesi' },
  { id: 8, x: 316.75, z: 46, rotationY: 0, radius: 10.0, label: 'Ada Havalimanı Kapısı' },
];

export const INITIAL_POLICE_CARS: PoliceCarState[] = [
  {
    id: 'police-1',
    x: -55,
    y: groundHeightAt(-55, 80),
    z: 80 - 3.8,
    vx: 14,
    vz: 0,
    rotation: Math.PI / 2,
    speed: 14,
    mode: 'patrol',
    targetX: 0,
    targetZ: 80,
    patrolAxis: 'x',
    patrolDir: 1,
    sirenActive: false,
    sirenPhase: 0,
    seed: 1337,
  },
  {
    id: 'police-2',
    x: -160 + 3.8,
    y: groundHeightAt(-160, -80),
    z: -50,
    vx: 0,
    vz: -14,
    rotation: Math.PI,
    speed: 14,
    mode: 'patrol',
    targetX: -160,
    targetZ: -160,
    patrolAxis: 'z',
    patrolDir: -1,
    sirenActive: false,
    sirenPhase: 1.5,
    seed: 7331,
  },
];
