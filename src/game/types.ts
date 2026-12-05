export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover' | 'wasted';

export type ControlMode = 'car' | 'foot' | 'boat' | 'plane';

export type CameraMode = 'chase' | 'cockpit' | 'hood' | 'bumper';

export type InputMode = 'pc' | 'mobile';

export type RimStyle = 'sport5' | 'turbine' | 'mesh' | 'star';

export type CarModelId =
  | 'bmw_m5'
  | 'npc_bmw_m4'
  | 'npc_renault_megane'
  | 'coupe_sport'
  | 'opel_mokka'
  | 'mercedes_elegance'
  | 'shadow_aventador'
  | 'hyundai_ix35'
  | 'midnight_motorsport'
  | 'custom_3d';

export interface VehicleCustomization {
  modelId: CarModelId;
  colorHex: string;
  colorName: string;
  rimStyle: RimStyle;
  customModelLabel?: string;
  customModelStatus?: string;
  customModelAssetId?: string;
  customModelFormat?: 'glb' | 'fbx';
  customModelUrl?: string;
}

export type MapPresetId = 'default_city' | 'custom_3d';

export interface MapCustomization {
  mapId: MapPresetId;
  customMapLabel?: string;
  customMapStatus?: string;
  customMapScale: number;
  customMapAssetId?: string;
  customMapFormat?: 'glb' | 'fbx';
  customMapUrl?: string;
}

export type PlaneVariant = 'fighter' | 'airliner' | 'prop' | 'bizjet';

export type CarVariant = 'coupe' | 'sedan' | 'suv' | 'taxi' | 'muscle';

export type PrayerName = 'İmsak' | 'Öğle' | 'İkindi' | 'Akşam' | 'Yatsı';

export type PoliceReason = 'none' | 'speeding' | 'reckless' | 'manslaughter';

export interface PoliceCarState {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  rotation: number;
  speed: number;
  mode: 'patrol' | 'chase';
  targetX: number;
  targetZ: number;
  patrolAxis: 'x' | 'z';
  patrolDir: 1 | -1;
  sirenActive: boolean;
  sirenPhase: number;
  seed: number;
}

export interface ControlInputs {
  throttle: number; // 0..1 (W / Up)
  brake: number; // 0..1 (S / Down)
  steer: number; // -1 (left) .. 1 (right)
  handbrake: number; // 0 | 1 (Space)
  pitchUp: number; // 0 | 1 (ArrowUp / Q for plane)
  pitchDown: number; // 0 | 1 (ArrowDown / Z for plane)
  sprint: number; // 0 | 1 (Shift on foot)
}

export interface VehicleState {
  id: string;
  variant: CarVariant;
  colorHex: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy?: number;
  vz: number;
  isAirborne?: boolean;
  rotation: number; // Yaw in radians (0 = facing +Z)
  speedKmh: number;
  forwardSpeed: number;
  lateralSpeed: number;
  steerAngle: number;
  pitch: number; // Suspension pitch + terrain slope
  roll: number;
  wheelSpin: number;
  gear: 'D (OTOMATİK)' | 'R (GERİ)' | 'N (BOŞ)' | 'P (EL FRENİ)';
  rpmRatio: number;
  isDrifting: boolean;
  isBraking: boolean;
}

export interface CharacterState {
  x: number;
  y: number;
  z: number;
  vy: number;
  rotation: number;
  walkCycle: number;
  isMoving: boolean;
  isSprinting?: boolean;
  isMovingBackward?: boolean;
  isGrounded: boolean;
  isPraying: boolean;
  prayerTimer: number;
  isCuffed?: boolean;
  holdingSpoon?: boolean;
  interactAnimTimer?: number;
  transitioning: 'none' | 'entering' | 'exiting';
  transitionTimer: number;
}

export interface BoatState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  rotation: number;
  speedKmh: number;
  roll: number;
  pitch: number;
}

export interface PlaneState {
  id: string;
  variant: PlaneVariant;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speedMs: number;
  throttle: number;
  isAirborne: boolean;
  isCrashing: boolean;
  crashTimer: number;
  propSpin: number;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
}

export interface CityBuilding {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  style: 0 | 1 | 2;
  accentHue: number;
  kind?: 'skyscraper' | 'house' | 'apartment' | 'hangar';
}

export interface EnterablePlace {
  id: string;
  kind: 'shop' | 'home' | 'mosque';
  name: string;
  category: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  doorFacing: 'N' | 'S' | 'E' | 'W';
  accentColor: string;
  interactX: number;
  interactZ: number;
  interactLabel: string;
  items?: { name: string; price: number }[];
}

export interface PedestrianAgent {
  id: number;
  name: string;
  role: string;
  x: number;
  z: number;
  baseX: number;
  baseZ: number;
  dir: number;
  axis: 'x' | 'z';
  range: number;
  speed: number;
  shirtColor: number;
  walkPhase: number;
  dialogue: string[];
  alive?: boolean;
  deathTimer?: number;
}

export type TrafficReactionState =
  | 'cruise'
  | 'emergency_brake'
  | 'honk_stop'
  | 'swerve_avoid'
  | 'recovering';

export interface TrafficAgent {
  id: number;
  x: number;
  z: number;
  rotation: number;
  speed: number;
  baseSpeed?: number;
  axis: 'x' | 'z';
  lanePos: number;
  minLimit: number;
  maxLimit: number;
  dir: 1 | -1;
  color: number;
  reactionState?: TrafficReactionState;
  reactionTimer?: number;
  hornTimer?: number;
  hornCooldown?: number;
  brakeLightsOn?: boolean;
  hazardsOn?: boolean;
  swerveOffset?: number;
  brakeDivePitch?: number;
}

export interface CheckpointGate {
  id: number;
  x: number;
  z: number;
  rotationY: number;
  radius: number;
  label: string;
}

export interface DayNightInfo {
  timeOfDay: number; // 0..1 (0.0 = midnight, 0.25 = dawn, 0.5 = noon, 0.85 = sunset)
  hour: number;
  minute: number;
  clockLabel: string;
  isDaytime: boolean;
  sunElevation: number; // -1..1
  activePrayer: PrayerName | null;
}

export interface InteractionTarget {
  type:
    | 'enter_car'
    | 'enter_boat'
    | 'enter_plane'
    | 'talk_pedestrian'
    | 'tv'
    | 'shop'
    | 'pray'
    | 'dig_prison_wall';
  id: string;
  label: string;
  keyHint: 'F' | 'E';
}

export interface PlaneSpec {
  massKg: number;
  maxSpeedMs: number;
  stallSpeedMs: number;
  liftSpeedMs: number;
  accel: number;
  dragCoeff: number;
  wingLiftFactor: number;
  maxBankRad: number;
  turnRate: number;
  pitchRate: number;
  groundOffset: number;
  wheelBrakeDecel: number;
}

export interface InventoryItem {
  name: string;
  category: string;
  price: number;
  quantity: number;
}

export interface HudSnapshot {
  controlMode: ControlMode;
  speedKmh: number;
  altitudeM: number;
  gear: string;
  rpmRatio: number;
  isDrifting: boolean;
  isCrashing: boolean;
  cameraMode: CameraMode;
  inputMode: InputMode;
  score: number;
  money: number;
  checkpointsCleared: number;
  totalCheckpoints: number;
  clockLabel: string;
  isDaytime: boolean;
  activePrayer: PrayerName | null;
  prayerProgress: number; // 0..1 when praying
  tvChannel: number;
  tvOpen: boolean;
  modOpen: boolean;
  inventoryOpen: boolean;
  inventory: InventoryItem[];
  itemUseNotice: string | null;
  itemBoostTimer: number;
  customization: VehicleCustomization;
  interaction: InteractionTarget | null;
  activeDialogue: { speaker: string; role: string; lines: string[]; idx: number } | null;
  activeShop: { name: string; category: string; items: { name: string; price: number }[] } | null;
  muted: boolean;
  planeName: string;
  activePlaneIdx: number;
  zoneName: string;
  wantedLevel: number;
  policeReason: PoliceReason;
  policeDistanceM: number;
  policeTicketNotice: string | null;
  policePardonNotice: string | null;
  sevapPoints: number;
  planeCrashNotice: string | null;
  wastedStage: 'none' | 'handcuffing' | 'wasted';
  trafficNotice: string | null;
  isImprisoned: boolean;
  prisonDigProgress: number;
  prisonWallBreached: boolean;
  deadlyPursuit: boolean;
  arrestToPrison: boolean;
  mapOpen: boolean;
  mapCustomization: MapCustomization;
  multiplayerOpen: boolean;
  multiplayer: MultiplayerHudState;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  controlMode: ControlMode;
  x: number;
  y: number;
  z: number;
  rotation: number;
  pitch: number;
  roll: number;
  steerAngle: number;
  wheelSpin: number;
  speedKmh: number;
  isDrifting: boolean;
  isBraking: boolean;
  carVariant: CarVariant;
  modelId: CarModelId;
  colorHex: string;
  rimStyle: RimStyle;
  customModelLabel?: string;
  customModelAssetId?: string;
  customModelFormat?: 'glb' | 'fbx';
  customModelUrl?: string;
  planeVariant?: PlaneVariant;
}

export interface SharedRoomMapState {
  mapId: MapPresetId;
  customMapLabel?: string;
  customMapScale: number;
  customMapAssetId?: string;
  customMapFormat?: 'glb' | 'fbx';
  customMapUrl?: string;
  sharedByName?: string;
}

export interface MultiplayerChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  ts: number;
}

export interface MultiplayerHudState {
  connected: boolean;
  connecting: boolean;
  playerId: string | null;
  playerName: string;
  roomId: string;
  remotePlayers: RemotePlayerState[];
  roomMap: SharedRoomMapState;
  chatMessages: MultiplayerChatMessage[];
  statusNotice: string | null;
}
