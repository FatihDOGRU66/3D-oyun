import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { SoundEngine } from './game/audio';
import { CitySceneHandle, createCityScene } from './game/cityScene';
import { InputManager, TouchButtonKey } from './game/InputManager';
import {
  clearSavedCustomCar,
  clearSavedCustomMap,
  loadSavedCarCustomization,
  loadSavedCustomCarBinary,
  loadSavedCustomMapBinary,
  saveCarCustomizationState,
  saveCustomCarBinary,
  saveCustomMapBinary,
  updateSavedCustomMapScale,
} from './game/mapStorage';
import {
  CAR_MODEL_PRESETS,
  detectModelFormat,
  MapSurfaceAnalysis,
} from './game/modelLoader';
import {
  DEFAULT_ROOM_ID,
  isSameSharedMap,
  resolveSafeAssetUrl,
  sanitizePlayerName,
  sanitizeRoomId,
} from './game/multiplayer';
import {
  MultiplayerClient,
  MultiplayerSnapshot,
  uploadCustomAsset,
} from './game/multiplayerClient';
import {
  computeLandingShakeTrauma,
  PLANE_SPECS,
  resolveDayNightState,
  stepBoatPhysics,
  stepCharacterPhysics,
  stepParkedCarCoast,
  stepPlanePhysics,
  stepVehiclePhysics,
} from './game/physics';
import {
  createInitialPoliceManagerState,
  evaluatePoliceTrigger,
  FATAL_PED_SPEED_KMH,
  POLICE_PARDON_MESSAGE,
  SEVAP_PER_PRAYER,
  shouldPolicePardon,
  stepPoliceCarAI,
} from './game/policeAi';
import {
  addItemToInventory,
  useSingleInventoryItem,
} from './game/inventory';
import {
  stepTrafficAgentAI,
  triggerTrafficCollision,
} from './game/trafficAi';
import {
  BoatState,
  CameraMode,
  CarModelId,
  CharacterState,
  ControlMode,
  GamePhase,
  HudSnapshot,
  InteractionTarget,
  InventoryItem,
  MapCustomization,
  MultiplayerHudState,
  PedestrianAgent,
  PlaneState,
  PoliceCarState,
  PrayerName,
  RemotePlayerState,
  SharedRoomMapState,
  TrafficAgent,
  VehicleCustomization,
  VehicleState,
} from './game/types';
import {
  CHECKPOINT_GATES,
  CITY_BUILDINGS,
  ENTERABLE_PLACES,
  getZoneName,
  groundHeightAt,
  INITIAL_BOAT,
  INITIAL_PEDESTRIANS,
  INITIAL_PLANES,
  INITIAL_POLICE_CARS,
  INITIAL_TRAFFIC,
  PARKED_CARS_INIT,
  PRISON_COMPOUND,
} from './game/worldData';

const CAMERA_SEQUENCE: CameraMode[] = ['chase', 'cockpit', 'hood', 'bumper'];
const DAY_CYCLE_SECONDS = 240; // 180s bright daytime, 60s dusk/night/dawn

function cloneInitialState() {
  return {
    cars: PARKED_CARS_INIT.map((c) => ({ ...c })),
    activeCarIdx: 0,
    character: {
      x: -2,
      y: groundHeightAt(-2, 0),
      z: 0,
      vy: 0,
      rotation: 0,
      walkCycle: 0,
      isMoving: false,
      isGrounded: true,
      isPraying: false,
      prayerTimer: 0,
      isCuffed: false,
      holdingSpoon: false,
      interactAnimTimer: 0,
      transitioning: 'none' as const,
      transitionTimer: 0,
    } as CharacterState,
    boat: { ...INITIAL_BOAT } as BoatState,
    planes: INITIAL_PLANES.map((p) => ({ ...p })) as PlaneState[],
    activePlaneIdx: 0,
    pedestrians: INITIAL_PEDESTRIANS.map((p) => ({ ...p, alive: true })) as PedestrianAgent[],
    pedHitCooldown: 0,
    traffic: INITIAL_TRAFFIC.map((t) => ({ ...t })) as TrafficAgent[],
    trafficNotice: null as string | null,
    trafficNoticeTimer: 0,
    globalHornCooldown: 0,
    policeCars: INITIAL_POLICE_CARS.map((p) => ({ ...p })) as PoliceCarState[],
    policeManager: createInitialPoliceManagerState(),
    controlMode: 'car' as ControlMode,
    cameraIdx: 0,
    checkpointIdx: 0,
    score: 0,
    money: 2500,
    cycleProgress: 0.16, // Starts ~09:00 bright morning daylight
    lastPrayerTriggered: null as PrayerName | null,
    tvOn: false,
    tvChannel: 0,
    tvOpen: false,
    modOpen: false,
    mapOpen: false,
    multiplayerOpen: false,
    inventoryOpen: false,
    inventory: [] as InventoryItem[],
    itemUseNotice: null as string | null,
    itemUseNoticeTimer: 0,
    itemBoostTimer: 0,
    activeDialogue: null as HudSnapshot['activeDialogue'],
    activeShop: null as HudSnapshot['activeShop'],
    shakeTrauma: 0,
    smokeTimer: 0,
    doorOpenAmount: 0,
    doorAnimTimer: 0,
    wastedElapsed: 0,
    arrestTransferToPrison: false,
    isImprisoned: false,
    prisonDigProgress: 0,
    prisonWallBreached: false,
    planeCrashNoticeTimer: 0,
    sevapPoints: 0,
    policePardonUsed: false,
    policePardonNoticeTimer: 0,
    customCheckpoints: [] as {
      id: number;
      x: number;
      y: number;
      z: number;
      rotationY: number;
      radius: number;
    }[],
    customPoliceWaypoints: [] as { x: number; z: number }[],
    customWorldBound: 2350,
    customSpawnSpot: { x: 0, y: 0, z: 0, yaw: 0 },
  };
}

function findNearestInteraction(
  sim: ReturnType<typeof cloneInitialState>,
  isCustomMap = false,
): InteractionTarget | null {
  if (sim.controlMode === 'foot') {
    const cx = sim.character.x;
    const cz = sim.character.z;

    // Check parked/owned cars
    for (let i = 0; i < sim.cars.length; i++) {
      if (isCustomMap && i !== sim.activeCarIdx) continue;
      const car = sim.cars[i];
      if (Math.hypot(cx - car.x, cz - car.z) < 4.2) {
        return {
          type: 'enter_car',
          id: String(i),
          label: i === 0 ? 'Aracına Bin' : `Araca Bin (${car.variant.toUpperCase()})`,
          keyHint: 'F',
        };
      }
    }

    if (isCustomMap) return null;

    if (
      sim.isImprisoned &&
      !sim.prisonWallBreached &&
      Math.hypot(cx - PRISON_COMPOUND.digSpotX, cz - PRISON_COMPOUND.digSpotZ) < 4.5
    ) {
      return {
        type: 'dig_prison_wall',
        id: 'prison_escape_wall',
        label: `Kaşıkla Duvarı Kaz (%${Math.round(sim.prisonDigProgress * 100)})`,
        keyHint: 'E',
      };
    }

    // Check harbor speedboat
    if (Math.hypot(cx - sim.boat.x, cz - sim.boat.z) < 7.0) {
      return {
        type: 'enter_boat',
        id: 'boat',
        label: 'Hız Teknesine Bin',
        keyHint: 'F',
      };
    }

    // Check 4 Airport Planes
    for (let i = 0; i < sim.planes.length; i++) {
      const p = sim.planes[i];
      if (Math.hypot(cx - p.x, cz - p.z) < 9.5) {
        return {
          type: 'enter_plane',
          id: String(i),
          label: `Uçağa Bin: ${p.name}`,
          keyHint: 'F',
        };
      }
    }

    // Check Pedestrians for chat
    for (const ped of sim.pedestrians) {
      if (ped.alive !== false && Math.hypot(cx - ped.x, cz - ped.z) < 3.6) {
        return {
          type: 'talk_pedestrian',
          id: String(ped.id),
          label: `${ped.name} ile Konuş`,
          keyHint: 'E',
        };
      }
    }

    // Check Enterable Places (TV inside Home, Pray inside Mosque, Counter inside Shops)
    for (const ep of ENTERABLE_PLACES) {
      if (Math.hypot(cx - ep.interactX, cz - ep.interactZ) < 4.5) {
        return {
          type:
            ep.kind === 'home'
              ? 'tv'
              : ep.kind === 'mosque'
                ? 'pray'
                : 'shop',
          id: ep.id,
          label: ep.interactLabel,
          keyHint: 'E',
        };
      }
    }
  }
  return null;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const sceneRef = useRef<CitySceneHandle | null>(null);

  if (!inputRef.current) inputRef.current = new InputManager();
  if (!soundRef.current) soundRef.current = new SoundEngine();

  const initialAutoStart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [phase, setPhase] = useState<GamePhase>(
    initialAutoStart ? 'playing' : 'title',
  );
  const phaseRef = useRef<GamePhase>(phase);

  const [customization, setCustomization] = useState<VehicleCustomization>({
    modelId: 'bmw_m5',
    colorHex: '#991b1b',
    colorName: 'M5 Metalik Kırmızı',
    rimStyle: 'sport5',
  });
  const initialRoomParam =
    typeof window !== 'undefined'
      ? sanitizeRoomId(new URLSearchParams(window.location.search).get('room'))
      : DEFAULT_ROOM_ID;
  const savedPlayerName =
    typeof window !== 'undefined'
      ? sanitizePlayerName(
          window.localStorage.getItem('streetlife_mp_name') ??
            `Sürücü-${Math.floor(100 + Math.random() * 900)}`,
        )
      : 'Sürücü-101';

  const customRef = useRef(customization);

  const mapCustomRef = useRef<MapCustomization>({
    mapId: 'default_city',
    customMapScale: 1,
  });

  const mpRef = useRef<MultiplayerClient | null>(null);
  const mpStateRef = useRef<MultiplayerHudState>({
    connected: false,
    connecting: true,
    playerId: null,
    playerName: savedPlayerName,
    roomId: initialRoomParam,
    remotePlayers: [],
    roomMap: { mapId: 'default_city', customMapScale: 6 },
    chatMessages: [],
    statusNotice: 'Çok oyunculu sunucusuna bağlanılıyor...',
  });
  const activeSyncedMapKeyRef = useRef<string>('default_city');

  const [touchActive, setTouchActive] = useState<Record<TouchButtonKey, boolean>>({
    left: false,
    right: false,
    gas: false,
    brake: false,
    handbrake: false,
    pitchUp: false,
    pitchDown: false,
  });

  const simRef = useRef(cloneInitialState());

  const [hud, setHud] = useState<HudSnapshot>(() => {
    const sim = simRef.current;
    const dn = resolveDayNightState(sim.cycleProgress);
    return {
      controlMode: 'car',
      speedKmh: 0,
      altitudeM: 0,
      gear: 'N (BOŞ)',
      rpmRatio: 0.12,
      isDrifting: false,
      isCrashing: false,
      cameraMode: 'chase',
      inputMode: inputRef.current!.mode,
      score: 0,
      money: sim.money,
      checkpointsCleared: 0,
      totalCheckpoints: CHECKPOINT_GATES.length,
      clockLabel: dn.clockLabel,
      isDaytime: dn.isDaytime,
      activePrayer: dn.activePrayer,
      prayerProgress: 0,
      tvChannel: 0,
      tvOpen: false,
      modOpen: false,
      inventoryOpen: false,
      inventory: [],
      itemUseNotice: null,
      itemBoostTimer: 0,
      customization: customRef.current,
      interaction: null,
      activeDialogue: null,
      activeShop: null,
      muted: false,
      planeName: '',
      activePlaneIdx: 0,
      zoneName: 'Şehir Merkezi',
      wantedLevel: 0,
      policeReason: 'none',
      policeDistanceM: 0,
      policeTicketNotice: null,
      policePardonNotice: null,
      sevapPoints: 0,
      planeCrashNotice: null,
      wastedStage: 'none',
      trafficNotice: null,
      isImprisoned: false,
      prisonDigProgress: 0,
      prisonWallBreached: false,
      deadlyPursuit: false,
      arrestToPrison: false,
      mapOpen: false,
      mapCustomization: mapCustomRef.current,
      multiplayerOpen: false,
      multiplayer: mpStateRef.current,
    };
  });

  const buildLocalMultiplayerPayload = useCallback((): Omit<RemotePlayerState, 'id'> => {
    const sim = simRef.current;
    const activeCar = sim.cars[sim.activeCarIdx] ?? sim.cars[0];
    const activePlane = sim.planes[sim.activePlaneIdx] ?? sim.planes[0];
    const cust = customRef.current;

    let x = activeCar.x;
    let y = activeCar.y;
    let z = activeCar.z;
    let rotation = activeCar.rotation;
    let pitch = activeCar.pitch;
    let roll = activeCar.roll;
    let steerAngle = activeCar.steerAngle;
    let wheelSpin = activeCar.wheelSpin;
    let speedKmh = activeCar.speedKmh;
    let isDrifting = activeCar.isDrifting;
    let isBraking = activeCar.isBraking;

    if (sim.controlMode === 'foot') {
      x = sim.character.x;
      y = sim.character.y;
      z = sim.character.z;
      rotation = sim.character.rotation;
      pitch = 0;
      roll = 0;
      steerAngle = 0;
      wheelSpin = 0;
      speedKmh = sim.character.isMoving ? 14 : 0;
      isDrifting = false;
      isBraking = false;
    } else if (sim.controlMode === 'boat') {
      x = sim.boat.x;
      y = sim.boat.y;
      z = sim.boat.z;
      rotation = sim.boat.rotation;
      pitch = sim.boat.pitch;
      roll = sim.boat.roll;
      steerAngle = 0;
      wheelSpin = 0;
      speedKmh = sim.boat.speedKmh;
      isDrifting = false;
      isBraking = false;
    } else if (sim.controlMode === 'plane') {
      x = activePlane.x;
      y = activePlane.y;
      z = activePlane.z;
      rotation = activePlane.yaw;
      pitch = activePlane.pitch;
      roll = activePlane.roll;
      steerAngle = 0;
      wheelSpin = 0;
      speedKmh = activePlane.speedMs * 3.6;
      isDrifting = false;
      isBraking = false;
    }

    return {
      name: mpStateRef.current.playerName,
      controlMode: sim.controlMode,
      x,
      y,
      z,
      rotation,
      pitch,
      roll,
      steerAngle,
      wheelSpin,
      speedKmh,
      isDrifting,
      isBraking,
      carVariant: activeCar.variant,
      modelId: cust.modelId,
      colorHex: cust.colorHex,
      rimStyle: cust.rimStyle,
      customModelLabel: cust.customModelLabel,
      customModelAssetId: cust.customModelAssetId,
      customModelFormat: cust.customModelFormat,
      customModelUrl: cust.customModelUrl,
      planeVariant: activePlane.variant,
    };
  }, []);

  const syncBodyState = useCallback((next: GamePhase) => {
    phaseRef.current = next;
    setPhase(next);
    if (typeof document !== 'undefined') {
      document.body.dataset.state = next;
    }
  }, []);

  const syncHudImmediate = useCallback(() => {
    const sim = simRef.current;
    const dn = resolveDayNightState(sim.cycleProgress);
    const activeCar = sim.cars[sim.activeCarIdx] ?? sim.cars[0];
    const activePlane = sim.planes[sim.activePlaneIdx] ?? sim.planes[0];

    let speedKmh = 0;
    let altitudeM = 0;
    let gear = 'YAYA';
    let rpmRatio = 0.1;
    let px = sim.character.x;
    let pz = sim.character.z;

    if (sim.controlMode === 'car') {
      speedKmh = activeCar.speedKmh;
      gear = activeCar.gear;
      rpmRatio = activeCar.rpmRatio;
      px = activeCar.x;
      pz = activeCar.z;
    } else if (sim.controlMode === 'boat') {
      speedKmh = sim.boat.speedKmh;
      gear = 'DENİZ MOTORU';
      rpmRatio = Math.min(1, sim.boat.speedKmh / 110);
      px = sim.boat.x;
      pz = sim.boat.z;
    } else if (sim.controlMode === 'plane') {
      speedKmh = activePlane.speedMs * 3.6;
      altitudeM = Math.max(0, activePlane.y - groundHeightAt(activePlane.x, activePlane.z));
      gear = activePlane.isCrashing ? 'ARIZA / YANGIN' : activePlane.isAirborne ? 'UÇUŞ' : 'PİST';
      rpmRatio = activePlane.throttle;
      px = activePlane.x;
      pz = activePlane.z;
    } else {
      speedKmh = sim.character.isMoving ? 14 : 0;
    }

    let nearestPoliceDistM = Infinity;
    for (let i = 0; i < sim.policeCars.length; i++) {
      const pc = sim.policeCars[i];
      const d = Math.hypot(px - pc.x, pz - pc.z);
      if (d < nearestPoliceDistM) nearestPoliceDistM = d;
    }

    setHud({
      controlMode: sim.controlMode,
      speedKmh,
      altitudeM,
      gear,
      rpmRatio,
      isDrifting: sim.controlMode === 'car' && activeCar.isDrifting,
      isCrashing: sim.controlMode === 'plane' && activePlane.isCrashing,
      cameraMode: CAMERA_SEQUENCE[sim.cameraIdx],
      inputMode: inputRef.current!.mode,
      score: sim.score,
      money: sim.money,
      checkpointsCleared: sim.checkpointIdx,
      totalCheckpoints:
        mapCustomRef.current.mapId === 'custom_3d'
          ? sim.customCheckpoints.length
          : CHECKPOINT_GATES.length,
      clockLabel: dn.clockLabel,
      isDaytime: dn.isDaytime,
      activePrayer: dn.activePrayer,
      prayerProgress: sim.character.isPraying
        ? Math.min(1, sim.character.prayerTimer / 6.0)
        : 0,
      tvChannel: sim.tvChannel,
      tvOpen: sim.tvOpen,
      modOpen: sim.modOpen,
      inventoryOpen: sim.inventoryOpen,
      inventory: sim.inventory,
      itemUseNotice: sim.itemUseNoticeTimer > 0 ? sim.itemUseNotice : null,
      itemBoostTimer: sim.itemBoostTimer,
      customization: customRef.current,
      interaction: findNearestInteraction(
        sim,
        mapCustomRef.current.mapId === 'custom_3d',
      ),
      activeDialogue: sim.activeDialogue,
      activeShop: sim.activeShop,
      muted: soundRef.current!.muted,
      planeName: activePlane.name,
      activePlaneIdx: sim.activePlaneIdx,
      zoneName:
        mapCustomRef.current.mapId === 'custom_3d'
          ? mapCustomRef.current.customMapLabel || 'Özel 3D Harita'
          : getZoneName(px, pz),
      wantedLevel: sim.policeManager.wantedLevel,
      policeReason: sim.policeManager.reason,
      policeDistanceM: Number.isFinite(nearestPoliceDistM)
        ? Math.round(nearestPoliceDistM)
        : 0,
      policeTicketNotice: null,
      policePardonNotice:
        sim.policePardonNoticeTimer > 0 ? POLICE_PARDON_MESSAGE : null,
      sevapPoints: sim.sevapPoints,
      planeCrashNotice:
        sim.planeCrashNoticeTimer > 0 ? 'Daha uçak süremiyon mal!' : null,
      wastedStage:
        phaseRef.current === 'wasted'
          ? sim.wastedElapsed < 1.35
            ? 'handcuffing'
            : 'wasted'
          : 'none',
      trafficNotice: sim.trafficNoticeTimer > 0 ? sim.trafficNotice : null,
      isImprisoned: sim.isImprisoned,
      prisonDigProgress: sim.prisonDigProgress,
      prisonWallBreached: sim.prisonWallBreached,
      deadlyPursuit:
        sim.policeManager.wantedLevel >= 3 || sim.policeManager.reason === 'manslaughter',
      arrestToPrison: sim.arrestTransferToPrison,
      mapOpen: sim.mapOpen,
      mapCustomization: mapCustomRef.current,
      multiplayerOpen: sim.multiplayerOpen,
      multiplayer: mpStateRef.current,
    });
  }, []);

  const handleToggleVehicle = useCallback(() => {
    const sim = simRef.current;
    soundRef.current?.unlock();
    sim.activeDialogue = null;
    sim.activeShop = null;
    sim.modOpen = false;
    sim.mapOpen = false;
    sim.multiplayerOpen = false;
    sim.inventoryOpen = false;
    sim.tvOpen = false;

    if (sim.controlMode === 'car') {
      const car = sim.cars[sim.activeCarIdx];
      // Step out to left side of car with door animation
      const sinR = Math.sin(car.rotation);
      const cosR = Math.cos(car.rotation);
      sim.character = {
        ...sim.character,
        x: car.x - cosR * 2.1,
        y: car.y + 0.1,
        z: car.z + sinR * 2.1,
        vy: 0,
        rotation: car.rotation,
        isMoving: false,
        isGrounded: true,
        isPraying: false,
        transitioning: 'exiting',
        transitionTimer: 0.45,
      };
      sim.doorAnimTimer = 0.55;
      sim.controlMode = 'foot';
      syncHudImmediate();
      return;
    }

    if (sim.controlMode === 'boat') {
      // Disembark onto nearest pier/shore
      sim.character.x = 142;
      sim.character.z = 28;
      sim.character.y = 1.4;
      sim.controlMode = 'foot';
      syncHudImmediate();
      return;
    }

    if (sim.controlMode === 'plane') {
      const p = sim.planes[sim.activePlaneIdx];
      if (!p.isAirborne && !p.isCrashing) {
        sim.character.x = p.x - 4.5;
        sim.character.z = p.z;
        sim.character.y = groundHeightAt(p.x - 4.5, p.z);
        sim.controlMode = 'foot';
        syncHudImmediate();
      }
      return;
    }

    // Currently on foot -> check nearest boardable target
    const target = findNearestInteraction(
      sim,
      mapCustomRef.current.mapId === 'custom_3d',
    );
    if (!target) return;
    if (target.type === 'enter_car') {
      sim.activeCarIdx = Number(target.id);
      sim.character.transitioning = 'entering';
      sim.character.transitionTimer = 0.4;
      sim.doorAnimTimer = 0.5;
      sim.controlMode = 'car';
      soundRef.current?.playCarStart();
    } else if (target.type === 'enter_boat') {
      sim.controlMode = 'boat';
    } else if (target.type === 'enter_plane') {
      sim.activePlaneIdx = Number(target.id);
      sim.controlMode = 'plane';
    }
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleTriggerInteract = useCallback(() => {
    const sim = simRef.current;
    soundRef.current?.unlock();
    const target = findNearestInteraction(
      sim,
      mapCustomRef.current.mapId === 'custom_3d',
    );
    if (!target) return;

    if (target.type === 'talk_pedestrian') {
      sim.character.interactAnimTimer = 1.1;
      const ped = sim.pedestrians.find((p) => String(p.id) === target.id);
      if (ped) {
        sim.activeDialogue = {
          speaker: ped.name,
          role: ped.role,
          lines: ped.dialogue,
          idx: 0,
        };
      }
    } else if (target.type === 'tv') {
      sim.character.interactAnimTimer = 0.9;
      sim.tvOn = true;
      sim.tvOpen = true;
    } else if (target.type === 'shop') {
      sim.character.interactAnimTimer = 1.1;
      const shop = ENTERABLE_PLACES.find((e) => e.id === target.id);
      if (shop && shop.items) {
        sim.activeShop = {
          name: shop.name,
          category: shop.category,
          items: shop.items,
        };
      }
    } else if (target.type === 'pray') {
      if (!sim.character.isPraying) {
        sim.character.isPraying = true;
        sim.character.prayerTimer = 0;
        sim.sevapPoints += SEVAP_PER_PRAYER;
        sim.policePardonUsed = false;
        sim.score += 250;
        sim.itemUseNotice = `Namaz kılındı · +${SEVAP_PER_PRAYER} Sevap Puanı (Toplam: ${sim.sevapPoints})`;
        sim.itemUseNoticeTimer = 4.0;
        soundRef.current?.playCheckpoint();
      }
    } else if (target.type === 'dig_prison_wall') {
      sim.character.interactAnimTimer = 0.65;
      sim.prisonDigProgress = Math.min(1, sim.prisonDigProgress + 0.125);
      soundRef.current?.playSpoonDig(sim.prisonDigProgress);
      sceneRef.current?.spawnParticles(
        PRISON_COMPOUND.breachWallX,
        PRISON_COMPOUND.groundY + 1.2,
        (PRISON_COMPOUND.breachMinZ + PRISON_COMPOUND.breachMaxZ) * 0.5,
        'rubble',
        10,
      );
      sceneRef.current?.setPrisonDigProgress(sim.prisonDigProgress);
      if (sim.prisonDigProgress >= 1) {
        sim.prisonWallBreached = true;
        sim.trafficNotice = 'DUVAR DELİNDİ! Açılan delikten batıya çık ve kaç!';
        sim.trafficNoticeTimer = 5.5;
        soundRef.current?.playCheckpoint();
      } else {
        sim.trafficNotice = `Duvar kaşıkla kazılıyor... %${Math.round(sim.prisonDigProgress * 100)}`;
        sim.trafficNoticeTimer = 2.0;
      }
    }
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleUpdateCustomization = useCallback(
    (next: VehicleCustomization) => {
      customRef.current = next;
      setCustomization(next);
      sceneRef.current?.syncCustomization(next);
      const status = next.customModelStatus ?? '';
      const isTransient =
        status.startsWith('Yükleniyor:') ||
        status.startsWith('Bağlantıdan') ||
        status.startsWith('Hata:') ||
        status.startsWith('ZIP') ||
        status.startsWith('Desteklenmeyen');
      if (!isTransient) {
        void saveCarCustomizationState(next);
        mpRef.current?.sendPlayerUpdate(buildLocalMultiplayerPayload());
      }
      syncHudImmediate();
    },
    [buildLocalMultiplayerPayload, syncHudImmediate],
  );

  const handleSelectCarModel = useCallback(
    (modelId: Exclude<CarModelId, 'custom_3d'>) => {
      const preset = CAR_MODEL_PRESETS.find((p) => p.id === modelId);
      if (!preset) return;
      simRef.current.cars[0].variant = preset.variant;
      void clearSavedCustomCar();
      const next: VehicleCustomization = {
        ...customRef.current,
        modelId: preset.id,
        colorHex: preset.defaultColorHex,
        colorName: preset.defaultColorName,
        customModelLabel: undefined,
        customModelStatus: undefined,
        customModelAssetId: undefined,
        customModelFormat: undefined,
        customModelUrl: undefined,
      };
      handleUpdateCustomization(next);
    },
    [handleUpdateCustomization],
  );

  const handleLoadCustomModelFile = useCallback(
    async (file: File) => {
      const fmt = detectModelFormat(file.name);
      if (fmt === 'zip') {
        handleUpdateCustomization({
          ...customRef.current,
          customModelStatus:
            'ZIP arşivi doğrudan yüklenemez — lütfen içindeki .fbx veya .glb dosyasını çıkarıp seçin.',
        });
        return;
      }
      if (fmt !== 'glb' && fmt !== 'fbx') {
        handleUpdateCustomization({
          ...customRef.current,
          customModelStatus: 'Desteklenmeyen format. Sadece .glb, .gltf veya .fbx seçin.',
        });
        return;
      }
      handleUpdateCustomization({
        ...customRef.current,
        customModelStatus: `Yükleniyor: ${file.name}...`,
      });
      try {
        const buffer = await file.arrayBuffer();
        await sceneRef.current?.loadCustomCarFromBuffer(buffer, fmt);
        await saveCustomCarBinary({
          name: file.name,
          format: fmt,
          buffer: buffer.slice(0),
          savedAt: Date.now(),
        });
        handleUpdateCustomization({
          ...customRef.current,
          modelId: 'custom_3d',
          customModelLabel: file.name,
          customModelFormat: fmt,
          customModelStatus: `Aktif & Kaydedildi: ${file.name} (Sunucuya paylaşılıyor...)`,
        });
        void uploadCustomAsset(buffer.slice(0), 'car', fmt, file.name)
          .then((uploaded) => {
            handleUpdateCustomization({
              ...customRef.current,
              modelId: 'custom_3d',
              customModelLabel: file.name,
              customModelAssetId: uploaded.assetId,
              customModelFormat: fmt,
              customModelUrl: uploaded.url,
              customModelStatus: `Aktif & Çok Oyunculu Paylaşıma Hazır: ${file.name}`,
            });
          })
          .catch(() => {
            // Local custom car still active even if upload fails
          });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Model yüklenemedi.';
        handleUpdateCustomization({
          ...customRef.current,
          customModelStatus: `Hata: ${msg}`,
        });
      }
    },
    [handleUpdateCustomization],
  );

  const handleLoadCustomModelUrl = useCallback(
    async (rawUrl: string) => {
      const url = rawUrl.trim();
      if (!url) return;
      const fmt = detectModelFormat(url);
      if (fmt === 'zip') {
        handleUpdateCustomization({
          ...customRef.current,
          customModelStatus:
            'ZIP bağlantısı doğrudan açılamaz. Modeli .glb olarak dışa aktarın veya arşivi açıp .fbx dosyasını yükleyin.',
        });
        return;
      }
      const resolvedFmt = fmt === 'fbx' ? 'fbx' : 'glb';
      handleUpdateCustomization({
        ...customRef.current,
        customModelStatus: 'Bağlantıdan 3D model indiriliyor...',
      });
      try {
        const res = await sceneRef.current?.loadCustomCarModel(url, resolvedFmt);
        const shortName = url.split('?')[0].split('/').pop() || 'Özel 3D Model';
        if (res?.rawBuffer) {
          await saveCustomCarBinary({
            name: shortName,
            format: resolvedFmt,
            buffer: res.rawBuffer.slice(0),
            savedAt: Date.now(),
          });
        }
        handleUpdateCustomization({
          ...customRef.current,
          modelId: 'custom_3d',
          customModelLabel: shortName,
          customModelFormat: resolvedFmt,
          customModelUrl: url,
          customModelStatus: `Aktif & Kaydedildi: ${shortName}`,
        });
        if (res?.rawBuffer) {
          void uploadCustomAsset(res.rawBuffer.slice(0), 'car', resolvedFmt, shortName)
            .then((uploaded) => {
              handleUpdateCustomization({
                ...customRef.current,
                modelId: 'custom_3d',
                customModelLabel: shortName,
                customModelAssetId: uploaded.assetId,
                customModelFormat: resolvedFmt,
                customModelUrl: uploaded.url,
                customModelStatus: `Aktif & Çok Oyunculu Paylaşıma Hazır: ${shortName}`,
              });
            })
            .catch(() => {
              // Fall back to direct URL if upload fails
            });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Bağlantı yüklenemedi.';
        handleUpdateCustomization({
          ...customRef.current,
          customModelStatus: `Hata: ${msg}`,
        });
      }
    },
    [handleUpdateCustomization],
  );

  const placePlayerAtSpot = useCallback(
    (spot: { x: number; y: number; z: number; yaw?: number }) => {
      const sim = simRef.current;
      const car = sim.cars[sim.activeCarIdx] ?? sim.cars[0];
      const yaw = spot.yaw ?? 0;
      car.x = spot.x;
      car.z = spot.z;
      car.y = spot.y;
      car.vx = 0;
      car.vy = 0;
      car.vz = 0;
      car.isAirborne = false;
      car.rotation = yaw;
      car.pitch = 0;
      car.roll = 0;
      car.gear = 'N (BOŞ)';
      sim.character.x = spot.x - Math.cos(yaw) * 2.5;
      sim.character.z = spot.z + Math.sin(yaw) * 2.5;
      sim.character.y = spot.y;
      sim.character.vy = 0;
      sim.policeManager = createInitialPoliceManagerState();
      sim.trafficNotice = null;
      if (sim.controlMode === 'boat' || sim.controlMode === 'plane') {
        sim.controlMode = 'car';
      }
    },
    [],
  );

  const applyCustomMapAnalysis = useCallback(
    (analysis: MapSurfaceAnalysis, sceneHandle?: CitySceneHandle | null) => {
      const sim = simRef.current;
      sim.customSpawnSpot = { ...analysis.spawnSpot };
      const customGates = analysis.spots
        .slice(0, CHECKPOINT_GATES.length)
        .map((sp, idx) => ({
          id: idx,
          x: sp.x,
          y: sp.y,
          z: sp.z,
          rotationY: sp.yaw,
          radius: 7.5,
        }));
      sim.customCheckpoints = customGates;
      sim.checkpointIdx = 0;
      sceneHandle?.setCustomGatePositions(customGates);

      sim.customPoliceWaypoints = analysis.spots.map((s) => ({ x: s.x, z: s.z }));
      const maxExtent = Math.max(
        Math.abs(analysis.minX),
        Math.abs(analysis.maxX),
        Math.abs(analysis.minZ),
        Math.abs(analysis.maxZ),
      );
      sim.customWorldBound = Math.max(240, Math.min(2350, maxExtent + 20));

      for (let pi = 0; pi < sim.policeCars.length; pi++) {
        const pc = sim.policeCars[pi];
        if (analysis.spots.length > 0) {
          const spotIdx = (analysis.spots.length - 1 - pi) % analysis.spots.length;
          const nextIdx = (spotIdx + 1) % analysis.spots.length;
          const s = analysis.spots[spotIdx];
          const next = analysis.spots[nextIdx];
          pc.x = s.x;
          pc.y = s.y;
          pc.z = s.z;
          pc.vx = 0;
          pc.vz = 0;
          pc.speed = 6;
          pc.rotation = s.yaw;
          pc.mode = 'patrol';
          pc.targetX = next.x;
          pc.targetZ = next.z;
          pc.sirenActive = false;
        } else {
          const ang = (pi / Math.max(1, sim.policeCars.length)) * Math.PI * 2;
          pc.x = analysis.spawnSpot.x + Math.cos(ang) * 32;
          pc.z = analysis.spawnSpot.z + Math.sin(ang) * 32;
          pc.y = analysis.spawnSpot.y;
          pc.vx = 0;
          pc.vz = 0;
          pc.speed = 4;
          pc.mode = 'patrol';
          pc.targetX = analysis.spawnSpot.x;
          pc.targetZ = analysis.spawnSpot.z;
          pc.sirenActive = false;
        }
      }
    },
    [],
  );

  const publishMapToRoom = useCallback((mapMeta: MapCustomization) => {
    const payload: SharedRoomMapState = {
      mapId: mapMeta.mapId,
      customMapLabel: mapMeta.customMapLabel,
      customMapScale: mapMeta.customMapScale || 6,
      customMapAssetId: mapMeta.customMapAssetId,
      customMapFormat: mapMeta.customMapFormat,
      customMapUrl: mapMeta.customMapUrl,
      sharedByName: mpStateRef.current.playerName,
    };
    activeSyncedMapKeyRef.current = `${payload.mapId}|${payload.customMapAssetId ?? ''}|${payload.customMapUrl ?? ''}|${payload.customMapScale}`;
    mpRef.current?.publishRoomMap(payload);
  }, []);

  const handleToggleMapMenu = useCallback(() => {
    const sim = simRef.current;
    sim.modOpen = false;
    sim.inventoryOpen = false;
    sim.multiplayerOpen = false;
    sim.activeShop = null;
    sim.mapOpen = !sim.mapOpen;
    inputRef.current?.clearHeldInputs();
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleToggleMultiplayerMenu = useCallback(() => {
    const sim = simRef.current;
    sim.modOpen = false;
    sim.mapOpen = false;
    sim.inventoryOpen = false;
    sim.activeShop = null;
    sim.multiplayerOpen = !sim.multiplayerOpen;
    inputRef.current?.clearHeldInputs();
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleSelectDefaultMap = useCallback(() => {
    void clearSavedCustomMap();
    sceneRef.current?.clearCustomMapModel();
    const sim = simRef.current;
    sim.customCheckpoints = [];
    sim.customPoliceWaypoints = [];
    sim.customSpawnSpot = { x: 0, y: groundHeightAt(0, 0), z: 0, yaw: 0 };
    sim.policeCars = INITIAL_POLICE_CARS.map((p) => ({ ...p }));
    sim.checkpointIdx = 0;
    const nextMap: MapCustomization = {
      mapId: 'default_city',
      customMapScale: 1,
      customMapStatus: 'Varsayılan şehir haritasına dönüldü.',
    };
    mapCustomRef.current = nextMap;
    publishMapToRoom(nextMap);
    placePlayerAtSpot({ x: 0, y: groundHeightAt(0, 0), z: 0, yaw: 0 });
    syncHudImmediate();
  }, [placePlayerAtSpot, publishMapToRoom, syncHudImmediate]);

  const handleLoadCustomMapFile = useCallback(
    async (file: File) => {
      const fmt = detectModelFormat(file.name);
      if (fmt === 'zip') {
        mapCustomRef.current = {
          ...mapCustomRef.current,
          customMapStatus:
            'ZIP arşivi doğrudan yüklenemez — lütfen içindeki .glb, .gltf veya .fbx harita dosyasını çıkarıp seçin.',
        };
        syncHudImmediate();
        return;
      }
      if (fmt !== 'glb' && fmt !== 'fbx') {
        mapCustomRef.current = {
          ...mapCustomRef.current,
          customMapStatus:
            'Desteklenmeyen format. Sadece .glb, .gltf veya .fbx harita seçin.',
        };
        syncHudImmediate();
        return;
      }
      mapCustomRef.current = {
        ...mapCustomRef.current,
        customMapStatus: `Harita yükleniyor & taranıyor: ${file.name}...`,
      };
      syncHudImmediate();
      try {
        const buffer = await file.arrayBuffer();
        const res = await sceneRef.current?.loadCustomMapFromBuffer(
          buffer,
          fmt,
          mapCustomRef.current.customMapScale,
        );
        await saveCustomMapBinary({
          name: file.name,
          format: fmt,
          scale: mapCustomRef.current.customMapScale,
          buffer: buffer.slice(0),
          savedAt: Date.now(),
        });
        mapCustomRef.current = {
          ...mapCustomRef.current,
          mapId: 'custom_3d',
          customMapLabel: file.name,
          customMapFormat: fmt,
          customMapStatus: `Aktif & Kaydedildi: ${file.name} (Çok oyunculu odaya yükleniyor...)`,
        };
        if (res?.analysis) {
          applyCustomMapAnalysis(res.analysis, sceneRef.current);
          placePlayerAtSpot(res.analysis.spawnSpot);
        } else {
          placePlayerAtSpot({ x: 0, y: res?.groundYAtOrigin ?? 0, z: 0, yaw: 0 });
        }
        syncHudImmediate();
        void uploadCustomAsset(buffer.slice(0), 'map', fmt, file.name)
          .then((uploaded) => {
            const nextMap: MapCustomization = {
              ...mapCustomRef.current,
              mapId: 'custom_3d',
              customMapLabel: file.name,
              customMapAssetId: uploaded.assetId,
              customMapFormat: fmt,
              customMapUrl: uploaded.url,
              customMapStatus: `Aktif & Oda İle Paylaşıldı: ${file.name}`,
            };
            mapCustomRef.current = nextMap;
            publishMapToRoom(nextMap);
            syncHudImmediate();
          })
          .catch(() => {
            // Keep local custom map active even if upload fails
          });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Harita yüklenemedi.';
        mapCustomRef.current = {
          ...mapCustomRef.current,
          customMapStatus: `Hata: ${msg}`,
        };
        syncHudImmediate();
      }
    },
    [applyCustomMapAnalysis, placePlayerAtSpot, publishMapToRoom, syncHudImmediate],
  );

  const handleLoadCustomMapUrl = useCallback(
    async (rawUrl: string) => {
      const url = rawUrl.trim();
      if (!url) return;
      const fmt = detectModelFormat(url);
      if (fmt === 'zip') {
        mapCustomRef.current = {
          ...mapCustomRef.current,
          customMapStatus:
            'ZIP bağlantısı doğrudan açılamaz. Haritayı .glb olarak indirin ve Dosya Seç ile yükleyin.',
        };
        syncHudImmediate();
        return;
      }
      const resolvedFmt = fmt === 'fbx' ? 'fbx' : 'glb';
      mapCustomRef.current = {
        ...mapCustomRef.current,
        customMapStatus: 'Bağlantıdan 3D harita indiriliyor...',
      };
      syncHudImmediate();
      try {
        const res = await sceneRef.current?.loadCustomMapModel(
          url,
          resolvedFmt,
          mapCustomRef.current.customMapScale,
        );
        const shortName = url.split('?')[0].split('/').pop() || 'Özel 3D Harita';
        if (res?.rawBuffer) {
          await saveCustomMapBinary({
            name: shortName,
            format: resolvedFmt,
            scale: mapCustomRef.current.customMapScale,
            buffer: res.rawBuffer.slice(0),
            savedAt: Date.now(),
          });
        }
        const initialMeta: MapCustomization = {
          ...mapCustomRef.current,
          mapId: 'custom_3d',
          customMapLabel: shortName,
          customMapFormat: resolvedFmt,
          customMapUrl: url,
          customMapStatus: `Aktif & Kaydedildi: ${shortName}`,
        };
        mapCustomRef.current = initialMeta;
        if (res?.analysis) {
          applyCustomMapAnalysis(res.analysis, sceneRef.current);
          placePlayerAtSpot(res.analysis.spawnSpot);
        } else {
          placePlayerAtSpot({ x: 0, y: res?.groundYAtOrigin ?? 0, z: 0, yaw: 0 });
        }
        if (res?.rawBuffer) {
          void uploadCustomAsset(res.rawBuffer.slice(0), 'map', resolvedFmt, shortName)
            .then((uploaded) => {
              const nextMap: MapCustomization = {
                ...mapCustomRef.current,
                mapId: 'custom_3d',
                customMapLabel: shortName,
                customMapAssetId: uploaded.assetId,
                customMapFormat: resolvedFmt,
                customMapUrl: uploaded.url,
                customMapStatus: `Aktif & Oda İle Paylaşıldı: ${shortName}`,
              };
              mapCustomRef.current = nextMap;
              publishMapToRoom(nextMap);
              syncHudImmediate();
            })
            .catch(() => {
              publishMapToRoom(initialMeta);
            });
        } else {
          publishMapToRoom(initialMeta);
        }
        syncHudImmediate();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Harita bağlantısı yüklenemedi.';
        mapCustomRef.current = {
          ...mapCustomRef.current,
          customMapStatus: `Hata: ${msg}`,
        };
        syncHudImmediate();
      }
    },
    [applyCustomMapAnalysis, placePlayerAtSpot, publishMapToRoom, syncHudImmediate],
  );

  const handleChangeMapScale = useCallback(
    (scale: number) => {
      const res = sceneRef.current?.setCustomMapScale(scale);
      mapCustomRef.current = {
        ...mapCustomRef.current,
        customMapScale: scale,
        customMapStatus:
          mapCustomRef.current.mapId === 'custom_3d'
            ? `Ölçek güncellendi & kaydedildi: ${scale}x`
            : mapCustomRef.current.customMapStatus,
      };
      if (mapCustomRef.current.mapId === 'custom_3d') {
        void updateSavedCustomMapScale(scale);
        if (res?.analysis) {
          applyCustomMapAnalysis(res.analysis, sceneRef.current);
          placePlayerAtSpot(res.analysis.spawnSpot);
        } else {
          placePlayerAtSpot({ x: 0, y: res?.groundYAtOrigin ?? 0, z: 0, yaw: 0 });
        }
        if (mapCustomRef.current.customMapAssetId || mapCustomRef.current.customMapUrl) {
          publishMapToRoom(mapCustomRef.current);
        }
      }
      syncHudImmediate();
    },
    [applyCustomMapAnalysis, placePlayerAtSpot, publishMapToRoom, syncHudImmediate],
  );

  const handleRespawnAtMapCenter = useCallback(() => {
    const sim = simRef.current;
    if (sim.isImprisoned) {
      sim.trafficNotice = 'Hapistesin! Kaşıkla duvarı [E] kazıp kaçmalısın!';
      sim.trafficNoticeTimer = 3.0;
      syncHudImmediate();
      return;
    }
    const isCustom = mapCustomRef.current.mapId === 'custom_3d';
    if (isCustom) {
      const analysis = sceneRef.current?.getCustomMapAnalysis();
      if (analysis) {
        placePlayerAtSpot(analysis.spawnSpot);
      } else {
        const gy = sceneRef.current?.sampleGroundHeight(0, 0, 2) ?? 0;
        placePlayerAtSpot({ x: 0, y: gy, z: 0, yaw: 0 });
      }
    } else {
      placePlayerAtSpot({ x: 0, y: groundHeightAt(0, 0), z: 0, yaw: 0 });
    }
    simRef.current.mapOpen = false;
    syncHudImmediate();
  }, [placePlayerAtSpot, syncHudImmediate]);

  const handleStart = useCallback(() => {
    soundRef.current?.unlock();
    inputRef.current?.clearHeldInputs();
    syncBodyState('playing');
    syncHudImmediate();
  }, [syncBodyState, syncHudImmediate]);

  const resetSimPreservingCustomMap = useCallback(() => {
    simRef.current = cloneInitialState();
    sceneRef.current?.clearBloodSplatters();
    sceneRef.current?.setPrisonDigProgress(0);
    const activeCustom = customRef.current;
    if (activeCustom.modelId !== 'custom_3d') {
      const preset = CAR_MODEL_PRESETS.find((p) => p.id === activeCustom.modelId);
      if (preset) {
        simRef.current.cars[0].variant = preset.variant;
      }
    }
    const isCustom = mapCustomRef.current.mapId === 'custom_3d';
    const analysis = sceneRef.current?.getCustomMapAnalysis();
    if (isCustom && analysis) {
      applyCustomMapAnalysis(analysis, sceneRef.current);
      placePlayerAtSpot(analysis.spawnSpot);
    } else if (isCustom) {
      placePlayerAtSpot({
        x: 0,
        y: sceneRef.current?.sampleGroundHeight(0, 0, 2) ?? 0,
        z: 0,
        yaw: 0,
      });
    }
  }, [applyCustomMapAnalysis, placePlayerAtSpot]);

  const handleRestart = useCallback(() => {
    soundRef.current?.unlock();
    resetSimPreservingCustomMap();
    inputRef.current?.clearHeldInputs();
    syncBodyState('playing');
    syncHudImmediate();
  }, [resetSimPreservingCustomMap, syncBodyState, syncHudImmediate]);

  const handleResume = useCallback(() => {
    soundRef.current?.unlock();
    inputRef.current?.clearHeldInputs();
    syncBodyState('playing');
  }, [syncBodyState]);

  const handleReturnTitle = useCallback(() => {
    resetSimPreservingCustomMap();
    inputRef.current?.clearHeldInputs();
    syncBodyState('title');
    syncHudImmediate();
  }, [resetSimPreservingCustomMap, syncBodyState, syncHudImmediate]);

  const handleToggleInputMode = useCallback(() => {
    inputRef.current?.toggleMode();
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleCycleCamera = useCallback(() => {
    simRef.current.cameraIdx =
      (simRef.current.cameraIdx + 1) % CAMERA_SEQUENCE.length;
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleResetVehicle = useCallback(() => {
    const sim = simRef.current;
    if (sim.isImprisoned) {
      sim.trafficNotice = 'Hapistesin! Önce kaşıkla batı duvarını [E] kazıp kaç!';
      sim.trafficNoticeTimer = 3.2;
      syncHudImmediate();
      return;
    }
    const isCustomMap = mapCustomRef.current.mapId === 'custom_3d';
    if (isCustomMap) {
      const analysis = sceneRef.current?.getCustomMapAnalysis();
      if (analysis) {
        placePlayerAtSpot(analysis.spawnSpot);
      } else {
        placePlayerAtSpot({
          x: 0,
          y: sceneRef.current?.sampleGroundHeight(0, 0, 2) ?? 0,
          z: 0,
          yaw: 0,
        });
      }
      sim.shakeTrauma = 0;
      syncHudImmediate();
      return;
    }
    if (sim.controlMode === 'car') {
      const car = sim.cars[sim.activeCarIdx];
      const orig = PARKED_CARS_INIT[sim.activeCarIdx] ?? PARKED_CARS_INIT[0];
      car.x = orig.x;
      car.z = orig.z;
      car.y = groundHeightAt(orig.x, orig.z);
      car.vx = 0;
      car.vy = 0;
      car.vz = 0;
      car.isAirborne = false;
      car.rotation = orig.rotation;
      car.gear = 'N (BOŞ)';
    } else if (sim.controlMode === 'plane') {
      const p = sim.planes[sim.activePlaneIdx];
      p.x = p.spawnX;
      p.z = p.spawnZ;
      p.y = groundHeightAt(p.spawnX, p.spawnZ) + PLANE_SPECS[p.variant].groundOffset;
      p.yaw = p.spawnYaw;
      p.pitch = 0;
      p.roll = 0;
      p.speedMs = 0;
      p.throttle = 0;
      p.isAirborne = false;
      p.isCrashing = false;
    } else if (sim.controlMode === 'boat') {
      sim.boat = { ...INITIAL_BOAT };
    }
    sim.policeManager = createInitialPoliceManagerState();
    sim.shakeTrauma = 0;
    syncHudImmediate();
  }, [placePlayerAtSpot, syncHudImmediate]);

  const handleJumpToAirport = useCallback(() => {
    const sim = simRef.current;
    if (sim.isImprisoned) {
      sim.trafficNotice = 'Hapistesin! Havalimanına ışınlanamazsın, duvarı kaz!';
      sim.trafficNoticeTimer = 3.2;
      syncHudImmediate();
      return;
    }
    soundRef.current?.unlock();
    sim.modOpen = false;
    sim.mapOpen = false;
    sim.inventoryOpen = false;
    sim.activeDialogue = null;
    sim.activeShop = null;
    sim.tvOpen = false;
    if (mapCustomRef.current.mapId === 'custom_3d') {
      sceneRef.current?.clearCustomMapModel();
      mapCustomRef.current = {
        ...mapCustomRef.current,
        mapId: 'default_city',
        customMapStatus: 'Havalimanı için varsayılan şehir haritasına geçildi.',
      };
    }
    sim.character = {
      ...sim.character,
      x: 430,
      y: groundHeightAt(430, -218),
      z: -218,
      vy: 0,
      rotation: 0,
      isMoving: false,
      isGrounded: true,
      isPraying: false,
      transitioning: 'none',
      transitionTimer: 0,
    };
    sim.controlMode = 'foot';
    inputRef.current?.clearHeldInputs();
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleSelectPlane = useCallback(
    (idx: number) => {
      const sim = simRef.current;
      if (idx < 0 || idx >= sim.planes.length) return;
      soundRef.current?.unlock();
      sim.modOpen = false;
      sim.inventoryOpen = false;
      sim.activeDialogue = null;
      sim.activeShop = null;
      sim.tvOpen = false;
      const orig = INITIAL_PLANES[idx];
      const spec = PLANE_SPECS[orig.variant];
      const target = sim.planes[idx];
      if (target.isCrashing || Math.hypot(target.x - orig.spawnX, target.z - orig.spawnZ) > 300) {
        sim.planes[idx] = {
          ...orig,
          y: groundHeightAt(orig.spawnX, orig.spawnZ) + spec.groundOffset,
        };
      }
      sim.activePlaneIdx = idx;
      sim.controlMode = 'plane';
      inputRef.current?.clearHeldInputs();
      syncHudImmediate();
    },
    [syncHudImmediate],
  );

  const handleToggleMute = useCallback(() => {
    if (soundRef.current) {
      soundRef.current.muted = !soundRef.current.muted;
      syncHudImmediate();
    }
  }, [syncHudImmediate]);

  const handleTogglePause = useCallback(() => {
    if (phaseRef.current === 'playing') {
      inputRef.current?.clearHeldInputs();
      syncBodyState('paused');
    } else if (phaseRef.current === 'paused') {
      inputRef.current?.clearHeldInputs();
      syncBodyState('playing');
    }
  }, [syncBodyState]);

  const handleToggleModMenu = useCallback(() => {
    simRef.current.inventoryOpen = false;
    simRef.current.mapOpen = false;
    simRef.current.multiplayerOpen = false;
    simRef.current.modOpen = !simRef.current.modOpen;
    inputRef.current?.clearHeldInputs();
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleToggleInventory = useCallback(() => {
    const sim = simRef.current;
    sim.modOpen = false;
    sim.mapOpen = false;
    sim.multiplayerOpen = false;
    sim.activeShop = null;
    sim.inventoryOpen = !sim.inventoryOpen;
    inputRef.current?.clearHeldInputs();
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleJoinMultiplayerRoom = useCallback(
    (roomId: string, playerName: string) => {
      const cleanRoom = sanitizeRoomId(roomId);
      const cleanName = sanitizePlayerName(playerName);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('streetlife_mp_name', cleanName);
        const url = new URL(window.location.href);
        url.searchParams.set('room', cleanRoom);
        window.history.replaceState({}, '', url.toString());
      }
      mpStateRef.current = {
        ...mpStateRef.current,
        roomId: cleanRoom,
        playerName: cleanName,
      };
      mpRef.current?.joinRoom(cleanRoom, cleanName, buildLocalMultiplayerPayload());
      syncHudImmediate();
    },
    [buildLocalMultiplayerPayload, syncHudImmediate],
  );

  const handleSendMultiplayerChat = useCallback((text: string) => {
    mpRef.current?.sendChat(text);
  }, []);

  const handleShareCurrentMapToRoom = useCallback(async () => {
    const cur = mapCustomRef.current;
    if (cur.mapId === 'custom_3d') {
      if (cur.customMapAssetId || cur.customMapUrl) {
        publishMapToRoom(cur);
        simRef.current.itemUseNotice = `Harita ${mpStateRef.current.roomId} odasıyla paylaşıldı!`;
        simRef.current.itemUseNoticeTimer = 3.2;
        syncHudImmediate();
        return;
      }
      const saved = await loadSavedCustomMapBinary();
      if (saved) {
        try {
          const uploaded = await uploadCustomAsset(
            saved.buffer.slice(0),
            'map',
            saved.format,
            saved.name,
          );
          const nextMap: MapCustomization = {
            ...mapCustomRef.current,
            mapId: 'custom_3d',
            customMapLabel: saved.name,
            customMapScale: saved.scale || mapCustomRef.current.customMapScale || 6,
            customMapAssetId: uploaded.assetId,
            customMapFormat: saved.format,
            customMapUrl: uploaded.url,
            customMapStatus: `Oda ile paylaşıldı: ${saved.name}`,
          };
          mapCustomRef.current = nextMap;
          publishMapToRoom(nextMap);
          simRef.current.itemUseNotice = `${saved.name} odadaki herkese gönderildi!`;
          simRef.current.itemUseNoticeTimer = 3.2;
          syncHudImmediate();
          return;
        } catch {
          // Notify fallback below
        }
      }
    }
    publishMapToRoom(mapCustomRef.current);
    simRef.current.itemUseNotice = 'Mevcut harita durumu odaya senkronize edildi.';
    simRef.current.itemUseNoticeTimer = 2.8;
    syncHudImmediate();
  }, [publishMapToRoom, syncHudImmediate]);

  const handleUseItem = useCallback(
    (itemName: string) => {
      const sim = simRef.current;
      const used = useSingleInventoryItem(sim.inventory, itemName);
      if (!used.usedItem) return;
      sim.inventory = used.inventory;
      sim.score += used.effect.scoreBonus;
      if (used.effect.speedBoostSec > 0) {
        sim.itemBoostTimer = Math.max(sim.itemBoostTimer, used.effect.speedBoostSec);
      }
      if (used.effect.clearSpeedingWarning && sim.policeManager.reason === 'speeding') {
        sim.policeManager = createInitialPoliceManagerState();
      }
      sim.itemUseNotice = used.notice;
      sim.itemUseNoticeTimer = 3.5;
      soundRef.current?.playCheckpoint();
      syncHudImmediate();
    },
    [syncHudImmediate],
  );

  const handleSkipTime = useCallback(() => {
    simRef.current.cycleProgress = (simRef.current.cycleProgress + 0.16) % 1;
    syncHudImmediate();
  }, [syncHudImmediate]);

  const handleTouchButton = useCallback(
    (key: TouchButtonKey, pressed: boolean) => {
      soundRef.current?.unlock();
      inputRef.current?.setTouchButton(key, pressed);
      setTouchActive((prev) =>
        prev[key] === pressed ? prev : { ...prev, [key]: pressed },
      );
    },
    [],
  );

  useEffect(() => {
    document.body.dataset.state = phaseRef.current;
  }, []);

  useEffect(() => {
    const input = inputRef.current!;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typingInField =
        target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
      if (typingInField && e.code !== 'Escape') {
        return;
      }
      if (
        phaseRef.current === 'title' &&
        (e.code === 'Enter' || e.code === 'Space')
      ) {
        e.preventDefault();
        handleStart();
        return;
      }
      input.handleKeyDown(e);
    };
    const onKeyUp = (e: KeyboardEvent) => input.handleKeyUp(e);
    const onBlur = () => input.clearHeldInputs();
    const onVis = () => {
      if (document.hidden) input.clearHeldInputs();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [handleStart]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const simInit = simRef.current;
    const cityScene = createCityScene(
      container,
      simInit.cars,
      simInit.planes,
      simInit.pedestrians,
      simInit.traffic,
      simInit.policeCars,
      customRef.current,
    );
    sceneRef.current = cityScene;

    let rafId = 0;
    let timerId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let totalElapsed = 0;
    let hudAccum = 0;
    let mpSendAccum = 0;

    // Connect to Real-Time WebSocket Multiplayer Room
    const mpClient = new MultiplayerClient(
      mpStateRef.current.roomId,
      mpStateRef.current.playerName,
      {
        onStateChange: (snapshot: MultiplayerSnapshot) => {
          mpStateRef.current = snapshot;
          if (!disposed) {
            syncHudImmediate();
          }
        },
        onRemoteMapChanged: (roomMap: SharedRoomMapState, updatedBy?: string) => {
          if (disposed) return;
          const incomingKey = `${roomMap.mapId}|${roomMap.customMapAssetId ?? ''}|${roomMap.customMapUrl ?? ''}|${roomMap.customMapScale || 6}`;
          if (incomingKey === activeSyncedMapKeyRef.current) return;

          if (roomMap.mapId === 'default_city') {
            if (mapCustomRef.current.mapId !== 'default_city') {
              activeSyncedMapKeyRef.current = incomingKey;
              cityScene.clearCustomMapModel();
              const sim = simRef.current;
              sim.customCheckpoints = [];
              sim.customPoliceWaypoints = [];
              sim.customSpawnSpot = { x: 0, y: groundHeightAt(0, 0), z: 0, yaw: 0 };
              sim.policeCars = INITIAL_POLICE_CARS.map((p) => ({ ...p }));
              sim.checkpointIdx = 0;
              mapCustomRef.current = {
                mapId: 'default_city',
                customMapScale: 1,
                customMapStatus: updatedBy
                  ? `${updatedBy} varsayılan şehre geçti.`
                  : 'Oda varsayılan şehir haritasında.',
              };
              placePlayerAtSpot({ x: 0, y: groundHeightAt(0, 0), z: 0, yaw: 0 });
              syncHudImmediate();
            }
            return;
          }

          const safeMapUrl = resolveSafeAssetUrl(
            roomMap.customMapAssetId,
            roomMap.customMapUrl,
          );
          if (!safeMapUrl) return;
          activeSyncedMapKeyRef.current = incomingKey;

          const currentSameMap = isSameSharedMap(
            {
              mapId: mapCustomRef.current.mapId,
              customMapAssetId: mapCustomRef.current.customMapAssetId,
              customMapUrl: mapCustomRef.current.customMapUrl,
              customMapScale: mapCustomRef.current.customMapScale,
            },
            roomMap,
          );
          if (currentSameMap) return;

          const fmt = roomMap.customMapFormat === 'fbx' ? 'fbx' : 'glb';
          const scale = roomMap.customMapScale || 6;
          mapCustomRef.current = {
            ...mapCustomRef.current,
            customMapStatus: `Oda haritası indiriliyor: ${roomMap.customMapLabel ?? 'Özel Harita'}...`,
          };
          syncHudImmediate();
          void cityScene
            .loadCustomMapModel(safeMapUrl, fmt, scale)
            .then((loadedRes) => {
              if (disposed) return;
              mapCustomRef.current = {
                mapId: 'custom_3d',
                customMapScale: scale,
                customMapLabel: roomMap.customMapLabel || 'Paylaşılan Harita',
                customMapAssetId: roomMap.customMapAssetId,
                customMapFormat: fmt,
                customMapUrl: safeMapUrl,
                customMapStatus: updatedBy
                  ? `${updatedBy} haritası senkronize edildi (${scale}x)`
                  : `Oda haritası aktif: ${roomMap.customMapLabel ?? 'Özel Harita'} (${scale}x)`,
              };
              applyCustomMapAnalysis(loadedRes.analysis, cityScene);
              placePlayerAtSpot(loadedRes.analysis.spawnSpot);
              simRef.current.itemUseNotice = `${mapCustomRef.current.customMapLabel} odadan yüklendi!`;
              simRef.current.itemUseNoticeTimer = 3.2;
              cityScene.renderFrame();
              syncHudImmediate();
            })
            .catch(() => {
              if (!disposed) {
                mapCustomRef.current = {
                  ...mapCustomRef.current,
                  customMapStatus: 'Paylaşılan oda haritası indirilemedi.',
                };
                syncHudImmediate();
              }
            });
        },
      },
    );
    mpRef.current = mpClient;
    mpClient.connect();

    // Automatically restore any previously uploaded custom 3D map from IndexedDB
    void loadSavedCustomMapBinary().then(async (saved) => {
      if (!saved || disposed) return;
      try {
        const scale = saved.scale || 1;
        const res = await cityScene.loadCustomMapFromBuffer(
          saved.buffer,
          saved.format,
          scale,
        );
        if (disposed) return;
        mapCustomRef.current = {
          mapId: 'custom_3d',
          customMapScale: scale,
          customMapLabel: saved.name,
          customMapFormat: saved.format,
          customMapStatus: `Kayıtlı harita otomatik algılandı: ${saved.name} (${scale}x)`,
        };
        applyCustomMapAnalysis(res.analysis, cityScene);
        placePlayerAtSpot(res.analysis.spawnSpot);
        cityScene.renderFrame();
        syncHudImmediate();

        // Also upload restored map binary to server cache so user can share it in 1 click
        void uploadCustomAsset(saved.buffer.slice(0), 'map', saved.format, saved.name)
          .then((uploaded) => {
            if (disposed) return;
            mapCustomRef.current = {
              ...mapCustomRef.current,
              customMapAssetId: uploaded.assetId,
              customMapUrl: uploaded.url,
            };
            // If room is currently on default_city, automatically publish user's active city map
            if (mpStateRef.current.roomMap.mapId === 'default_city') {
              publishMapToRoom(mapCustomRef.current);
            }
            syncHudImmediate();
          })
          .catch(() => {
            // Optional share upload
          });
      } catch {
        // Ignore corrupted saved entry and fall back to default city
      }
    });

    // Automatically restore any previously uploaded custom 3D car or garage selection from IndexedDB
    void Promise.all([
      loadSavedCustomCarBinary(),
      loadSavedCarCustomization(),
    ]).then(async ([savedCar, savedCarCustom]) => {
      if (disposed) return;
      if (savedCar) {
        try {
          await cityScene.loadCustomCarFromBuffer(savedCar.buffer, savedCar.format);
          if (disposed) return;
          const base = savedCarCustom ?? customRef.current;
          const restored: VehicleCustomization = {
            ...base,
            modelId: 'custom_3d',
            customModelLabel: savedCar.name,
            customModelFormat: savedCar.format,
            customModelStatus: `Kayıtlı araç otomatik algılandı: ${savedCar.name}`,
          };
          customRef.current = restored;
          setCustomization(restored);
          cityScene.syncCustomization(restored);
          cityScene.renderFrame();
          syncHudImmediate();

          void uploadCustomAsset(savedCar.buffer.slice(0), 'car', savedCar.format, savedCar.name)
            .then((uploaded) => {
              if (disposed) return;
              const syncedCust: VehicleCustomization = {
                ...customRef.current,
                customModelAssetId: uploaded.assetId,
                customModelFormat: savedCar.format,
                customModelUrl: uploaded.url,
              };
              customRef.current = syncedCust;
              setCustomization(syncedCust);
              mpClient.sendPlayerUpdate(buildLocalMultiplayerPayload());
              syncHudImmediate();
            })
            .catch(() => {
              // Optional share upload
            });
          return;
        } catch {
          // Ignore corrupted saved car entry and fall back to preset/default
        }
      }
      if (savedCarCustom && savedCarCustom.modelId !== 'custom_3d' && !disposed) {
        const preset = CAR_MODEL_PRESETS.find((p) => p.id === savedCarCustom.modelId);
        if (preset) {
          simRef.current.cars[0].variant = preset.variant;
        }
        customRef.current = savedCarCustom;
        setCustomization(savedCarCustom);
        cityScene.syncCustomization(savedCarCustom);
        cityScene.renderFrame();
        mpClient.sendPlayerUpdate(buildLocalMultiplayerPayload());
        syncHudImmediate();
      }
    });

    const onResize = () => {
      cityScene.resize(
        container.clientWidth || window.innerWidth,
        container.clientHeight || window.innerHeight,
      );
    };
    window.addEventListener('resize', onResize);

    const afterDraw = (cb: () => void) => {
      const gl = cityScene.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 80);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      totalElapsed += dt;

      const input = inputRef.current!;
      const sound = soundRef.current!;
      const sim = simRef.current;
      const activePhase = phaseRef.current;

      const actions = input.consumeActions();
      if (actions.muteToggle) {
        sound.muted = !sound.muted;
        syncHudImmediate();
      }
      if (actions.pauseToggle && (activePhase === 'playing' || activePhase === 'paused')) {
        handleTogglePause();
      }

      if (activePhase === 'playing') {
        if (actions.modToggle) handleToggleModMenu();
        if (actions.mapToggle) handleToggleMapMenu();
        if (actions.multiplayerToggle) handleToggleMultiplayerMenu();
        if (actions.inventoryToggle) handleToggleInventory();
        const modalOpen =
          sim.modOpen || sim.mapOpen || sim.multiplayerOpen || sim.inventoryOpen;
        if (actions.vehicleToggle && !modalOpen) handleToggleVehicle();
        if (actions.interact && !modalOpen) handleTriggerInteract();
        if (actions.timeSkip && !modalOpen) handleSkipTime();
        if (actions.airportJump && !modalOpen) handleJumpToAirport();
        if (
          actions.selectPlaneIdx !== null &&
          !sim.modOpen &&
          !sim.multiplayerOpen &&
          !sim.inventoryOpen
        ) {
          const curPlane = sim.planes[sim.activePlaneIdx];
          if (sim.controlMode === 'foot' && sim.character.x >= 270) {
            handleSelectPlane(actions.selectPlaneIdx);
          } else if (sim.controlMode === 'plane' && !curPlane.isAirborne && !curPlane.isCrashing) {
            handleSelectPlane(actions.selectPlaneIdx);
          }
        }
        if (actions.cameraToggle) {
          sim.cameraIdx = (sim.cameraIdx + 1) % CAMERA_SEQUENCE.length;
          syncHudImmediate();
        }
        if (actions.reset) handleResetVehicle();

        // Advance long-day cycle & check 5 prayer Ezan announcements
        sim.cycleProgress = (sim.cycleProgress + dt / DAY_CYCLE_SECONDS) % 1;
        const dn = resolveDayNightState(sim.cycleProgress);
        if (dn.activePrayer && dn.activePrayer !== sim.lastPrayerTriggered) {
          sim.lastPrayerTriggered = dn.activePrayer;
          sound.playEzan();
        } else if (!dn.activePrayer) {
          sim.lastPrayerTriggered = null;
        }

        // Update AI Pedestrians & Reactive AI Traffic (braking, swerving, horns, hazards)
        const activeCarCur = sim.cars[sim.activeCarIdx] ?? sim.cars[0];
        const curPlayerX =
          sim.controlMode === 'car'
            ? activeCarCur.x
            : sim.controlMode === 'foot'
              ? sim.character.x
              : 9999;
        const curPlayerZ =
          sim.controlMode === 'car'
            ? activeCarCur.z
            : sim.controlMode === 'foot'
              ? sim.character.z
              : 9999;
        const curPlayerSpeedKmh =
          sim.controlMode === 'car' ? activeCarCur.speedKmh : sim.character.isMoving ? 14 : 0;
        const trafficObstacles = [
          ...sim.cars.map((c) => ({ x: c.x, z: c.z, speed: Math.hypot(c.vx, c.vz) })),
          ...sim.policeCars.map((p) => ({ x: p.x, z: p.z, speed: p.speed })),
          ...sim.traffic.map((t) => ({ x: t.x, z: t.z, speed: t.speed })),
        ];

        sim.globalHornCooldown = Math.max(0, sim.globalHornCooldown - dt);
        for (let ti = 0; ti < sim.traffic.length; ti++) {
          const tRes = stepTrafficAgentAI(sim.traffic[ti], {
            playerX: curPlayerX,
            playerZ: curPlayerZ,
            playerSpeedKmh: curPlayerSpeedKmh,
            playerInVehicle: sim.controlMode === 'car',
            obstacles: trafficObstacles,
            dt,
          });
          sim.traffic[ti] = tRes.agent;
          if (tRes.honkedNow && sim.globalHornCooldown <= 0) {
            sim.globalHornCooldown = 0.65;
            sound.playCarHorn(tRes.distanceToPlayer, tRes.hornPattern, tRes.agent.id);
          }
          if (tRes.noticeText) {
            sim.trafficNotice = tRes.noticeText;
            sim.trafficNoticeTimer = 2.6;
            syncHudImmediate();
          }
        }
        if (sim.trafficNoticeTimer > 0) {
          const prevTNotice = sim.trafficNoticeTimer;
          sim.trafficNoticeTimer = Math.max(0, sim.trafficNoticeTimer - dt);
          if (prevTNotice > 0 && sim.trafficNoticeTimer === 0) {
            sim.trafficNotice = null;
            syncHudImmediate();
          }
        }
        if (sim.pedHitCooldown > 0) {
          sim.pedHitCooldown = Math.max(0, sim.pedHitCooldown - dt);
        }
        for (const ped of sim.pedestrians) {
          if (ped.alive === false) {
            ped.deathTimer = (ped.deathTimer ?? 0) + dt;
            continue;
          }
          const step = ped.dir * ped.speed * dt;
          if (ped.axis === 'z') {
            ped.z += step;
            if (Math.abs(ped.z - ped.baseZ) > ped.range) ped.dir *= -1;
          } else {
            ped.x += step;
            if (Math.abs(ped.x - ped.baseX) > ped.range) ped.dir *= -1;
          }
          ped.walkPhase += ped.speed * dt * 2.1;
        }

        // Door & enter/exit transition timers
        if (sim.doorAnimTimer > 0) {
          sim.doorAnimTimer = Math.max(0, sim.doorAnimTimer - dt);
          sim.doorOpenAmount = Math.sin((sim.doorAnimTimer / 0.55) * Math.PI);
        } else {
          sim.doorOpenAmount = 0;
        }
        if (sim.character.transitioning !== 'none') {
          sim.character.transitionTimer -= dt;
          if (sim.character.transitionTimer <= 0) {
            sim.character.transitioning = 'none';
          }
        }
        if ((sim.character.interactAnimTimer ?? 0) > 0) {
          sim.character.interactAnimTimer = Math.max(
            0,
            (sim.character.interactAnimTimer ?? 0) - dt,
          );
        }
        if (sim.planeCrashNoticeTimer > 0) {
          const prevCrashNotice = sim.planeCrashNoticeTimer;
          sim.planeCrashNoticeTimer = Math.max(0, sim.planeCrashNoticeTimer - dt);
          if (prevCrashNotice > 0 && sim.planeCrashNoticeTimer === 0) {
            syncHudImmediate();
          }
        }
        if (sim.itemUseNoticeTimer > 0) {
          const prevItemNotice = sim.itemUseNoticeTimer;
          sim.itemUseNoticeTimer = Math.max(0, sim.itemUseNoticeTimer - dt);
          if (prevItemNotice > 0 && sim.itemUseNoticeTimer === 0) {
            sim.itemUseNotice = null;
            syncHudImmediate();
          }
        }
        if (sim.itemBoostTimer > 0) {
          sim.itemBoostTimer = Math.max(0, sim.itemBoostTimer - dt);
        }
        if (sim.policePardonNoticeTimer > 0) {
          const prevPardon = sim.policePardonNoticeTimer;
          sim.policePardonNoticeTimer = Math.max(0, sim.policePardonNoticeTimer - dt);
          if (prevPardon > 0 && sim.policePardonNoticeTimer === 0) {
            syncHudImmediate();
          }
        }

        const isCustomMap = mapCustomRef.current.mapId === 'custom_3d';
        const activeBuildings = isCustomMap ? [] : CITY_BUILDINGS;
        const activeEnterables = isCustomMap ? [] : ENTERABLE_PLACES;
        const activeGroundFn = isCustomMap
          ? (gx: number, gz: number, refY?: number) =>
              cityScene.sampleGroundHeight(gx, gz, refY)
          : groundHeightAt;
        const activeWallCollisionFn = isCustomMap
          ? (
              wx: number,
              wz: number,
              wy: number,
              wvx: number,
              wvz: number,
              wr: number,
            ) => cityScene.resolveCustomWallCollision(wx, wz, wy, wvx, wvz, wr)
          : undefined;

        const uiBlocksInput =
          sim.modOpen ||
          sim.mapOpen ||
          sim.multiplayerOpen ||
          sim.inventoryOpen ||
          Boolean(sim.activeShop);
        if (!uiBlocksInput) {
          input.update(dt);
        } else {
          input.clearHeldInputs();
        }

        // Coast any parked/owned cars that were bumped/knocked
        for (let ci = 0; ci < sim.cars.length; ci++) {
          if (sim.controlMode === 'car' && ci === sim.activeCarIdx) continue;
          const oc = sim.cars[ci];
          if (Math.hypot(oc.vx, oc.vz) > 0.05) {
            sim.cars[ci] = stepParkedCarCoast(
              oc,
              dt,
              activeBuildings,
              activeEnterables,
              activeGroundFn,
              isCustomMap,
              activeWallCollisionFn,
            );
          }
        }

        // Step active player entity
        let playerX = 0;
        let playerZ = 0;
        let playerVx = 0;
        let playerVz = 0;
        let playerSpeedKmh = 0;
        let hitTrafficCount = 0;
        let hitCarCount = 0;
        let hitPoliceCount = 0;
        let fatalHitThisTick = false;
        const trafficAndPolice = isCustomMap ? sim.policeCars : [...sim.traffic, ...sim.policeCars];

        if (sim.controlMode === 'car') {
          const carControls = sim.policeManager.isImmobilized
            ? {
                ...input.controls,
                throttle: 0,
                brake: 1,
                handbrake: 1,
              }
            : input.controls;
          const carStepDt =
            !sim.policeManager.isImmobilized &&
            sim.itemBoostTimer > 0 &&
            carControls.throttle > 0.1
              ? dt * 1.18
              : dt;
          const res = stepVehiclePhysics(
            sim.cars[sim.activeCarIdx],
            carControls,
            carStepDt,
            activeBuildings,
            activeEnterables,
            isCustomMap ? [] : sim.cars,
            trafficAndPolice,
            activeGroundFn,
            isCustomMap,
            activeWallCollisionFn,
          );
          sim.cars[sim.activeCarIdx] = res.state;
          playerX = res.state.x;
          playerZ = res.state.z;
          playerVx = res.state.vx;
          playerVz = res.state.vz;
          playerSpeedKmh = res.state.speedKmh;
          hitCarCount = res.carHits.length;

          // Check player car vs alive pedestrians (>50 km/h fatal blood splat + deadly police chase)
          if (!isCustomMap) {
            for (const ped of sim.pedestrians) {
              if (ped.alive === false) continue;
              const pdx = ped.x - res.state.x;
              const pdz = ped.z - res.state.z;
              const pedDist = Math.hypot(pdx, pdz);
              if (pedDist < 2.25) {
                const gy = activeGroundFn(ped.x, ped.z, res.state.y);
                if (res.state.speedKmh > FATAL_PED_SPEED_KMH) {
                  ped.alive = false;
                  ped.deathTimer = 0;
                  fatalHitThisTick = true;
                  sound.playBloodSplat();
                  sound.playCollision(12);
                  cityScene.spawnParticles(ped.x, gy + 0.35, ped.z, 'blood', 32);
                  cityScene.spawnBloodSplatter(ped.x, gy, ped.z);
                  sim.shakeTrauma = Math.min(1, sim.shakeTrauma + 0.52);
                  sim.trafficNotice = 'YAYA ÖLDÜ (50+ km/h)! POLİS ÖLÜMÜNE PEŞİNDE!';
                  sim.trafficNoticeTimer = 5.0;
                  // Bring farthest patrol cruiser closer if all police are very distant
                  let closestDist = Infinity;
                  let farthestIdx = 0;
                  let maxDist = -1;
                  for (let pi = 0; pi < sim.policeCars.length; pi++) {
                    const pd = Math.hypot(res.state.x - sim.policeCars[pi].x, res.state.z - sim.policeCars[pi].z);
                    if (pd < closestDist) closestDist = pd;
                    if (pd > maxDist) {
                      maxDist = pd;
                      farthestIdx = pi;
                    }
                  }
                  if (closestDist > 120 && res.state.x <= 125 && sim.policeCars[farthestIdx]) {
                    const spawnX = Math.max(-380, Math.min(80, res.state.x - Math.sin(res.state.rotation) * 65));
                    const spawnZ = Math.max(-380, Math.min(380, res.state.z - Math.cos(res.state.rotation) * 65));
                    sim.policeCars[farthestIdx] = {
                      ...sim.policeCars[farthestIdx],
                      x: spawnX,
                      z: spawnZ,
                      y: groundHeightAt(spawnX, spawnZ),
                      speed: 22,
                      mode: 'chase',
                      sirenActive: true,
                    };
                  }
                  syncHudImmediate();
                } else if (sim.pedHitCooldown <= 0) {
                  const nx = pedDist > 0.05 ? pdx / pedDist : 1;
                  const nz = pedDist > 0.05 ? pdz / pedDist : 0;
                  ped.x += nx * (2.6 - pedDist);
                  ped.z += nz * (2.6 - pedDist);
                  sim.pedHitCooldown = 0.7;
                  sound.playCollision(Math.max(2, res.state.speedKmh * 0.08));
                  sim.trafficNotice = 'Yayaya yavaş çarptın (50 km/h altı) · Dikkatli sür!';
                  sim.trafficNoticeTimer = 2.5;
                  syncHudImmediate();
                }
              }
            }
          }

          for (const hit of res.carHits) {
            const targetCar = sim.cars[hit.index];
            if (!targetCar) continue;
            targetCar.x += hit.pushX;
            targetCar.z += hit.pushZ;
            targetCar.vx += hit.dvx;
            targetCar.vz += hit.dvz;
            targetCar.rotation += hit.yawDelta;
            targetCar.y = groundHeightAt(targetCar.x, targetCar.z);
            if (hit.impact > 3) {
              cityScene.spawnParticles(
                (res.state.x + targetCar.x) * 0.5,
                res.state.y + 0.65,
                (res.state.z + targetCar.z) * 0.5,
                'smoke',
                4,
              );
            }
          }

          for (const th of res.trafficHits) {
            const trafficLen = isCustomMap ? 0 : sim.traffic.length;
            if (!isCustomMap && th.index < trafficLen) {
              const tr = sim.traffic[th.index];
              if (!tr) continue;
              hitTrafficCount += 1;
              const pushed = {
                ...tr,
                x: tr.x + th.pushX,
                z: tr.z + th.pushZ,
              };
              const wasStopped = pushed.reactionState === 'honk_stop';
              sim.traffic[th.index] = triggerTrafficCollision(pushed, th.impact);
              if (!wasStopped) {
                sound.playCarHorn(3, 'angry', tr.id);
                sim.trafficNotice =
                  'Kaza! Diğer sürücü ani fren yapıp kornaya bastı ve dörtlüleri yaktı!';
                sim.trafficNoticeTimer = 3.0;
                syncHudImmediate();
              }
              if (th.impact > 3) {
                cityScene.spawnParticles(
                  (res.state.x + tr.x) * 0.5,
                  res.state.y + 0.65,
                  (res.state.z + tr.z) * 0.5,
                  'smoke',
                  4,
                );
              }
            } else {
              const pcIdx = th.index - trafficLen;
              const pc = sim.policeCars[pcIdx];
              if (!pc) continue;
              hitPoliceCount += 1;
              pc.x += th.pushX * 0.25;
              pc.z += th.pushZ * 0.25;
              pc.speed *= 0.88;
              if (th.impact > 3) {
                cityScene.spawnParticles(
                  (res.state.x + pc.x) * 0.5,
                  res.state.y + 0.65,
                  (res.state.z + pc.z) * 0.5,
                  'smoke',
                  4,
                );
              }
            }
          }

          if (res.collided && res.impactSpeed > 2.5) {
            sim.shakeTrauma = Math.min(1, sim.shakeTrauma + res.impactSpeed * 0.035);
            sound.playCollision(res.impactSpeed);
          }
          if (res.landingImpact > 5.5) {
            const landingTrauma = computeLandingShakeTrauma(res.landingImpact);
            sim.shakeTrauma = Math.min(1, sim.shakeTrauma + landingTrauma);
            sound.playCollision(res.landingImpact * 0.72);
            cityScene.spawnParticles(
              res.state.x,
              res.state.y + 0.2,
              res.state.z,
              'smoke',
              Math.min(8, Math.round(res.landingImpact * 0.4)),
            );
          }
          if (res.state.isDrifting) {
            sim.score += res.state.speedKmh * 0.45 * dt;
            sim.smokeTimer += dt;
            if (sim.smokeTimer >= 0.045) {
              sim.smokeTimer = 0;
              cityScene.spawnParticles(res.state.x, res.state.y + 0.25, res.state.z, 'smoke', 2);
            }
          }
          sound.updateLoop(
            true,
            'car',
            res.state.rpmRatio,
            input.controls.throttle,
            res.state.isDrifting,
            res.state.speedKmh,
          );
        } else if (sim.controlMode === 'foot') {
          const camYaw = sim.character.rotation;
          const footDt = sim.itemBoostTimer > 0 ? dt * 1.25 : dt;
          sim.character = stepCharacterPhysics(
            sim.character,
            input.controls,
            camYaw,
            footDt,
            activeBuildings,
            activeEnterables,
            isCustomMap ? [] : sim.cars,
            trafficAndPolice,
            activeGroundFn,
            isCustomMap,
            activeWallCollisionFn,
            sim.prisonWallBreached,
          );
          if (
            sim.isImprisoned &&
            sim.prisonWallBreached &&
            sim.character.x < PRISON_COMPOUND.escapeMinX
          ) {
            sim.isImprisoned = false;
            sim.character = {
              ...sim.character,
              holdingSpoon: false,
            };
            sim.score += 1000;
            sim.trafficNotice = 'HAPİSHANEDEN KAÇTIN! ÖZGÜRLÜK (+1000 PUAN)!';
            sim.trafficNoticeTimer = 5.5;
            sound.playCheckpoint();
            syncHudImmediate();
          }
          playerX = sim.character.x;
          playerZ = sim.character.z;
          playerSpeedKmh = sim.character.isMoving ? (input.controls.sprint ? 20 : 14) : 0;
          sound.updateLoop(true, 'foot', 0, 0, false, 0);
        } else if (sim.controlMode === 'boat') {
          sim.boat = stepBoatPhysics(sim.boat, input.controls, dt, totalElapsed);
          playerX = sim.boat.x;
          playerZ = sim.boat.z;
          if (sim.boat.speedKmh > 12) {
            sim.smokeTimer += dt;
            if (sim.smokeTimer >= 0.06) {
              sim.smokeTimer = 0;
              cityScene.spawnParticles(sim.boat.x, 0.2, sim.boat.z, 'wake', 2);
            }
          }
          sound.updateLoop(true, 'boat', 0.4, input.controls.throttle, false, sim.boat.speedKmh);
        } else if (sim.controlMode === 'plane') {
          const idx = sim.activePlaneIdx;
          const pRes = stepPlanePhysics(sim.planes[idx], input.controls, dt, CITY_BUILDINGS);
          sim.planes[idx] = pRes.state;
          playerX = pRes.state.x;
          playerZ = pRes.state.z;

          if (pRes.crashedJustNow) {
            sim.shakeTrauma = 1.0;
            sim.planeCrashNoticeTimer = 5.0;
            sound.playPlaneCrash();
            cityScene.spawnParticles(pRes.state.x, pRes.state.y, pRes.state.z, 'fire', 22);
            syncHudImmediate();
          }
          if (pRes.state.isCrashing) {
            sim.smokeTimer += dt;
            if (sim.smokeTimer >= 0.04) {
              sim.smokeTimer = 0;
              cityScene.spawnParticles(pRes.state.x, pRes.state.y, pRes.state.z, 'fire', 4);
            }
            if (pRes.state.crashTimer <= 0) {
              // Respawn cleanly at runway threshold after fire crash sequence
              const orig = INITIAL_PLANES[idx];
              sim.planes[idx] = {
                ...orig,
                y: groundHeightAt(orig.spawnX, orig.spawnZ) + PLANE_SPECS[orig.variant].groundOffset,
              };
              sim.character.x = orig.spawnX - 6;
              sim.character.z = orig.spawnZ;
              sim.character.y = groundHeightAt(orig.spawnX - 6, orig.spawnZ);
              sim.controlMode = 'foot';
              syncHudImmediate();
            }
          }
          sound.updateLoop(true, 'plane', pRes.state.throttle, pRes.state.throttle, false, pRes.state.speedMs * 3.6);
        }

        // Police Patrol AI, Pursuit Evaluation & Siren Audio (active on both city & uploaded custom maps)
        let nearestPoliceDistM = Infinity;
        for (let pi = 0; pi < sim.policeCars.length; pi++) {
          sim.policeCars[pi] = stepPoliceCarAI(sim.policeCars[pi], {
            wantedLevel: sim.policeManager.wantedLevel,
            playerX,
            playerZ,
            playerVx,
            playerVz,
            dt,
            buildings: activeBuildings,
            enterables: activeEnterables,
            groundFn: isCustomMap ? activeGroundFn : undefined,
            wallCollisionFn: activeWallCollisionFn,
            customWaypoints: isCustomMap ? sim.customPoliceWaypoints : undefined,
            worldBound: isCustomMap ? sim.customWorldBound : undefined,
          });
          const d = Math.hypot(playerX - sim.policeCars[pi].x, playerZ - sim.policeCars[pi].z);
          if (d < nearestPoliceDistM) nearestPoliceDistM = d;
        }
        const prevPoliceReason = sim.policeManager.reason;
        const evalRes = evaluatePoliceTrigger(sim.policeManager, {
          controlMode: sim.controlMode,
          speedKmh: playerSpeedKmh,
          hitTrafficCount,
          hitCarCount,
          hitPoliceCount,
          hitFatalPedestrian: fatalHitThisTick,
          nearestPoliceDistM,
          dt,
        });
        sim.policeManager = evalRes.state;
        if (evalRes.caughtNow) {
          if (shouldPolicePardon(sim.sevapPoints, sim.policePardonUsed, prevPoliceReason)) {
            sim.policePardonUsed = true;
            sim.policeManager = {
              ...createInitialPoliceManagerState(),
              immunityTimer: 8.0,
            };
            for (let pi = 0; pi < sim.policeCars.length; pi++) {
              sim.policeCars[pi] = {
                ...sim.policeCars[pi],
                mode: 'patrol',
                sirenActive: false,
                speed: 8,
              };
            }
            sim.policePardonNoticeTimer = 6.0;
            sound.playCheckpoint();
            sound.updateSiren(false, totalElapsed, 999);
            syncHudImmediate();
          } else {
            sim.arrestTransferToPrison = !isCustomMap && prevPoliceReason === 'manslaughter';
            sim.wastedElapsed = 0;
            if (sim.controlMode === 'car') {
              const activeCar = sim.cars[sim.activeCarIdx] ?? sim.cars[0];
              const sinR = Math.sin(activeCar.rotation);
              const cosR = Math.cos(activeCar.rotation);
              const charX = activeCar.x - cosR * 2.1;
              const charZ = activeCar.z + sinR * 2.1;
              sim.character = {
                ...sim.character,
                x: charX,
                y: activeGroundFn(charX, charZ, activeCar.y),
                z: charZ,
                vy: 0,
                rotation: activeCar.rotation,
                isMoving: false,
                isGrounded: true,
                isPraying: false,
                isCuffed: true,
              };
              sim.doorAnimTimer = 0.55;
            } else {
              sim.character = {
                ...sim.character,
                isMoving: false,
                isPraying: false,
                isCuffed: true,
              };
            }
            sound.playHandcuff();
            sound.playCollision(6);
            sound.updateLoop(false, 'foot', 0, 0, false, 0);
            sound.updateSiren(false, totalElapsed, 999);
            input.clearHeldInputs();
            syncBodyState('wasted');
            syncHudImmediate();
          }
        } else {
          if (evalRes.triggeredNow) {
            syncHudImmediate();
          }
          sound.updateSiren(
            sim.policeManager.wantedLevel > 0,
            totalElapsed,
            nearestPoliceDistM,
          );
        }

        // Checkpoints (city gates or auto-detected custom 3D map street gates)
        const activeGates = isCustomMap ? sim.customCheckpoints : CHECKPOINT_GATES;
        const targetGate = activeGates[sim.checkpointIdx];
        if (
          targetGate &&
          Math.hypot(playerX - targetGate.x, playerZ - targetGate.z) <= targetGate.radius
        ) {
          sim.score += 500;
          sim.money += 300;
          sim.checkpointIdx += 1;
          sound.playCheckpoint();
          if (activeGates.length > 0 && sim.checkpointIdx >= activeGates.length) {
            syncBodyState('gameover');
            syncHudImmediate();
          }
        }

        sim.shakeTrauma = Math.max(0, sim.shakeTrauma - dt * 1.9);
      } else if (activePhase === 'wasted') {
        // Dramatic slow-motion simulation after police capture
        const prevElapsed = sim.wastedElapsed;
        sim.wastedElapsed += dt;
        if (prevElapsed < 1.35 && sim.wastedElapsed >= 1.35) {
          syncHudImmediate();
        }
        if (sim.arrestTransferToPrison && sim.wastedElapsed >= 2.2) {
          sim.arrestTransferToPrison = false;
          sim.isImprisoned = true;
          sim.prisonDigProgress = 0;
          sim.prisonWallBreached = false;
          sim.controlMode = 'foot';
          sim.character = {
            ...sim.character,
            x: PRISON_COMPOUND.spawnX,
            y: PRISON_COMPOUND.groundY,
            z: PRISON_COMPOUND.spawnZ,
            vy: 0,
            rotation: PRISON_COMPOUND.spawnYaw,
            isMoving: false,
            isGrounded: true,
            isPraying: false,
            isCuffed: false,
            holdingSpoon: true,
            interactAnimTimer: 0,
          };
          const getawayCar = sim.cars[sim.activeCarIdx] ?? sim.cars[0];
          getawayCar.x = PRISON_COMPOUND.getawayCarX;
          getawayCar.z = PRISON_COMPOUND.getawayCarZ;
          getawayCar.y = groundHeightAt(PRISON_COMPOUND.getawayCarX, PRISON_COMPOUND.getawayCarZ);
          getawayCar.vx = 0;
          getawayCar.vz = 0;
          getawayCar.speedKmh = 0;
          getawayCar.gear = 'N (BOŞ)';
          sim.policeManager = createInitialPoliceManagerState();
          sim.policeCars = INITIAL_POLICE_CARS.map((p) => ({ ...p }));
          sim.trafficNotice = 'HAPİSHANEYE ATILDIN! Kaşığınla batı duvarını [E] kazıp kaç!';
          sim.trafficNoticeTimer = 6.0;
          cityScene.setPrisonDigProgress(0);
          syncBodyState('playing');
          syncHudImmediate();
        }
        const isCustomMap = mapCustomRef.current.mapId === 'custom_3d';
        const activeBuildings = isCustomMap ? [] : CITY_BUILDINGS;
        const activeEnterables = isCustomMap ? [] : ENTERABLE_PLACES;
        const activeGroundFn = isCustomMap
          ? (gx: number, gz: number, refY?: number) =>
              cityScene.sampleGroundHeight(gx, gz, refY)
          : groundHeightAt;
        const activeWallCollisionFn = isCustomMap
          ? (
              wx: number,
              wz: number,
              wy: number,
              wvx: number,
              wvz: number,
              wr: number,
            ) => cityScene.resolveCustomWallCollision(wx, wz, wy, wvx, wvz, wr)
          : undefined;
        const slowDt = dt * 0.22;
        for (let ci = 0; ci < sim.cars.length; ci++) {
          const oc = sim.cars[ci];
          if (Math.hypot(oc.vx, oc.vz) > 0.05) {
            sim.cars[ci] = stepParkedCarCoast(
              oc,
              slowDt,
              activeBuildings,
              activeEnterables,
              activeGroundFn,
              isCustomMap,
              activeWallCollisionFn,
            );
          }
        }
        const activeCar = sim.cars[sim.activeCarIdx] ?? sim.cars[0];
        for (let pi = 0; pi < sim.policeCars.length; pi++) {
          sim.policeCars[pi] = stepPoliceCarAI(sim.policeCars[pi], {
            wantedLevel: 1,
            playerX: sim.controlMode === 'foot' ? sim.character.x : activeCar.x,
            playerZ: sim.controlMode === 'foot' ? sim.character.z : activeCar.z,
            playerVx: 0,
            playerVz: 0,
            dt: slowDt,
            buildings: activeBuildings,
            enterables: activeEnterables,
            groundFn: isCustomMap ? activeGroundFn : undefined,
            wallCollisionFn: activeWallCollisionFn,
            customWaypoints: isCustomMap ? sim.customPoliceWaypoints : undefined,
            worldBound: isCustomMap ? sim.customWorldBound : undefined,
          });
        }
        for (const tr of sim.traffic) {
          if (tr.axis === 'z') {
            tr.z += tr.dir * tr.speed * slowDt;
          } else {
            tr.x += tr.dir * tr.speed * slowDt;
          }
        }
        sim.shakeTrauma = Math.max(0, sim.shakeTrauma - slowDt * 1.5);
        sound.updateLoop(false, 'foot', 0, 0, false, 0);
        sound.updateSiren(false, totalElapsed, 999);
      } else {
        sound.updateLoop(false, 'foot', 0, 0, false, 0);
        sound.updateSiren(false, totalElapsed, 999);
      }

      const sceneDt = activePhase === 'wasted' ? dt * 0.22 : dt;
      const dn = resolveDayNightState(sim.cycleProgress);
      cityScene.updateScene({
        cars: sim.cars,
        activeCarIdx: sim.activeCarIdx,
        character: sim.character,
        boat: sim.boat,
        planes: sim.planes,
        activePlaneIdx: sim.activePlaneIdx,
        traffic: sim.traffic,
        policeCars: sim.policeCars,
        pedestrians: sim.pedestrians,
        remotePlayers: mpStateRef.current.remotePlayers,
        controlMode: sim.controlMode,
        cameraMode: CAMERA_SEQUENCE[sim.cameraIdx],
        activeCheckpointIdx: sim.checkpointIdx,
        isTitleMode: phaseRef.current === 'title',
        dayNight: dn,
        tvOn: sim.tvOn,
        tvChannel: sim.tvChannel,
        elapsed: totalElapsed,
        dt: sceneDt,
        shakeTrauma: sim.shakeTrauma,
        doorOpenAmount: sim.doorOpenAmount,
      });
      cityScene.renderFrame();

      mpSendAccum += dt;
      if (mpSendAccum >= 0.05 && phaseRef.current === 'playing') {
        mpSendAccum = 0;
        mpClient.sendPlayerUpdate(buildLocalMultiplayerPayload());
      }

      hudAccum += dt;
      if (hudAccum >= 0.1 && phaseRef.current === 'playing') {
        hudAccum = 0;
        syncHudImmediate();
      }

      if (cityScene.isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (cityScene.isSoftwareGl) {
      const sim = simRef.current;
      cityScene.updateScene({
        cars: sim.cars,
        activeCarIdx: sim.activeCarIdx,
        character: sim.character,
        boat: sim.boat,
        planes: sim.planes,
        activePlaneIdx: sim.activePlaneIdx,
        traffic: sim.traffic,
        policeCars: sim.policeCars,
        pedestrians: sim.pedestrians,
        controlMode: sim.controlMode,
        cameraMode: 'chase',
        activeCheckpointIdx: 0,
        isTitleMode: phaseRef.current === 'title',
        dayNight: resolveDayNightState(sim.cycleProgress),
        tvOn: false,
        tvChannel: 0,
        elapsed: 0,
        dt: 0.016,
        shakeTrauma: 0,
        doorOpenAmount: 0,
      });
      cityScene.renderFrame();
      afterDraw(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener('resize', onResize);
      mpClient.dispose();
      mpRef.current = null;
      cityScene.dispose();
      soundRef.current?.dispose();
    };
  }, [
    applyCustomMapAnalysis,
    buildLocalMultiplayerPayload,
    handleJumpToAirport,
    handleResetVehicle,
    handleSelectPlane,
    handleSkipTime,
    handleToggleMapMenu,
    handleToggleModMenu,
    handleToggleMultiplayerMenu,
    handleTogglePause,
    handleToggleVehicle,
    handleTriggerInteract,
    placePlayerAtSpot,
    publishMapToRoom,
    syncBodyState,
    syncHudImmediate,
  ]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090d16]">
      <div
        ref={mountRef}
        data-testid="game-canvas"
        className={`fixed inset-0 z-0 h-full w-full transition-[filter] duration-700 ${
          phase === 'wasted' ? 'grayscale contrast-125 brightness-75' : ''
        }`}
      />
      <GameHud
        phase={phase}
        hud={hud}
        onStart={handleStart}
        onResume={handleResume}
        onRestart={handleRestart}
        onReturnTitle={handleReturnTitle}
        onToggleInputMode={handleToggleInputMode}
        onCycleCamera={handleCycleCamera}
        onResetVehicle={handleResetVehicle}
        onToggleMute={handleToggleMute}
        onTogglePause={handleTogglePause}
        onToggleVehicle={handleToggleVehicle}
        onTriggerInteract={handleTriggerInteract}
        onToggleModMenu={handleToggleModMenu}
        onToggleMapMenu={handleToggleMapMenu}
        onToggleMultiplayerMenu={handleToggleMultiplayerMenu}
        onJoinMultiplayerRoom={handleJoinMultiplayerRoom}
        onSendMultiplayerChat={handleSendMultiplayerChat}
        onShareCurrentMapToRoom={handleShareCurrentMapToRoom}
        onToggleInventory={handleToggleInventory}
        onUseItem={handleUseItem}
        onUpdateCustomization={handleUpdateCustomization}
        onSelectCarModel={handleSelectCarModel}
        onLoadCustomModelFile={handleLoadCustomModelFile}
        onLoadCustomModelUrl={handleLoadCustomModelUrl}
        onSelectDefaultMap={handleSelectDefaultMap}
        onLoadCustomMapFile={handleLoadCustomMapFile}
        onLoadCustomMapUrl={handleLoadCustomMapUrl}
        onChangeMapScale={handleChangeMapScale}
        onRespawnAtMapCenter={handleRespawnAtMapCenter}
        onAdvanceDialogue={() => {
          const dlg = simRef.current.activeDialogue;
          if (dlg && dlg.idx < dlg.lines.length - 1) {
            simRef.current.activeDialogue = { ...dlg, idx: dlg.idx + 1 };
            syncHudImmediate();
          }
        }}
        onCloseDialogue={() => {
          simRef.current.activeDialogue = null;
          syncHudImmediate();
        }}
        onBuyItem={(item) => {
          if (simRef.current.money >= item.price) {
            simRef.current.money -= item.price;
            simRef.current.score += 50;
            simRef.current.inventory = addItemToInventory(
              simRef.current.inventory,
              item,
            );
            simRef.current.itemUseNotice = `${item.name} çantaya eklendi · [I] ile tek tek kullan!`;
            simRef.current.itemUseNoticeTimer = 3.0;
            soundRef.current?.playCheckpoint();
            syncHudImmediate();
          }
        }}
        onCloseShop={() => {
          simRef.current.activeShop = null;
          syncHudImmediate();
        }}
        onNextTvChannel={() => {
          simRef.current.tvChannel = (simRef.current.tvChannel + 1) % 4;
          syncHudImmediate();
        }}
        onCloseTv={() => {
          simRef.current.tvOn = false;
          simRef.current.tvOpen = false;
          syncHudImmediate();
        }}
        onSkipTime={handleSkipTime}
        onJumpToAirport={handleJumpToAirport}
        onSelectPlane={handleSelectPlane}
        onTouchButton={handleTouchButton}
        touchActive={touchActive}
      />
    </main>
  );
}
