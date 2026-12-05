import React, { useRef, useState } from 'react';
import {
  Briefcase,
  Camera,
  Car,
  Clock,
  Copy,
  Gamepad2,
  Map as MapIcon,
  MessageSquare,
  Moon,
  Paintbrush,
  Pause,
  Plane,
  Play,
  RotateCcw,
  Send,
  Share2,
  ShoppingBag,
  Siren,
  Smartphone,
  Sun,
  Tv,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  countTotalInventoryItems,
  getItemEffect,
} from '../game/inventory';
import { TouchButtonKey } from '../game/InputManager';
import { CAR_MODEL_PRESETS } from '../game/modelLoader';
import {
  CameraMode,
  CarModelId,
  GamePhase,
  HudSnapshot,
  RimStyle,
  VehicleCustomization,
} from '../game/types';

interface GameHudProps {
  phase: GamePhase;
  hud: HudSnapshot;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onToggleInputMode: () => void;
  onCycleCamera: () => void;
  onResetVehicle: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleVehicle: () => void;
  onTriggerInteract: () => void;
  onToggleModMenu: () => void;
  onToggleMapMenu: () => void;
  onToggleMultiplayerMenu: () => void;
  onJoinMultiplayerRoom: (roomId: string, playerName: string) => void;
  onSendMultiplayerChat: (text: string) => void;
  onShareCurrentMapToRoom: () => void;
  onToggleInventory: () => void;
  onUseItem: (itemName: string) => void;
  onUpdateCustomization: (next: VehicleCustomization) => void;
  onSelectCarModel: (modelId: Exclude<CarModelId, 'custom_3d'>) => void;
  onLoadCustomModelFile: (file: File) => void;
  onLoadCustomModelUrl: (url: string) => void;
  onSelectDefaultMap: () => void;
  onLoadCustomMapFile: (file: File) => void;
  onLoadCustomMapUrl: (url: string) => void;
  onChangeMapScale: (scale: number) => void;
  onRespawnAtMapCenter: () => void;
  onAdvanceDialogue: () => void;
  onCloseDialogue: () => void;
  onBuyItem: (item: { name: string; price: number; category: string }) => void;
  onCloseShop: () => void;
  onNextTvChannel: () => void;
  onCloseTv: () => void;
  onSkipTime: () => void;
  onJumpToAirport: () => void;
  onSelectPlane: (idx: number) => void;
  onTouchButton: (key: TouchButtonKey, pressed: boolean) => void;
  touchActive: Record<TouchButtonKey, boolean>;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Takip',
  cockpit: 'Kokpit',
  hood: 'Kaput',
  bumper: 'Tampon',
};

export const PAINT_COLORS = [
  { name: 'Yarış Kırmızısı', hex: '#c81422' },
  { name: 'Gece Mavisi', hex: '#1d4ed8' },
  { name: 'Zümrüt Yeşili', hex: '#059669' },
  { name: 'Amber Turuncu', hex: '#ea580c' },
  { name: 'İnci Beyazı', hex: '#f1f5f9' },
  { name: 'Mat Karbon', hex: '#1e293b' },
];

export const RIM_OPTIONS: { style: RimStyle; label: string }[] = [
  { style: 'sport5', label: '5-Kollu Spor' },
  { style: 'turbine', label: 'Türbin Yarış' },
  { style: 'mesh', label: 'Çok Kollu Mesh' },
  { style: 'star', label: 'Altıgen Çelik' },
];

export const GameHud: React.FC<GameHudProps> = ({
  phase,
  hud,
  onStart,
  onResume,
  onRestart,
  onReturnTitle,
  onToggleInputMode,
  onCycleCamera,
  onResetVehicle,
  onToggleMute,
  onTogglePause,
  onToggleVehicle,
  onTriggerInteract,
  onToggleModMenu,
  onToggleMapMenu,
  onToggleMultiplayerMenu,
  onJoinMultiplayerRoom,
  onSendMultiplayerChat,
  onShareCurrentMapToRoom,
  onToggleInventory,
  onUseItem,
  onUpdateCustomization,
  onSelectCarModel,
  onLoadCustomModelFile,
  onLoadCustomModelUrl,
  onSelectDefaultMap,
  onLoadCustomMapFile,
  onLoadCustomMapUrl,
  onChangeMapScale,
  onRespawnAtMapCenter,
  onAdvanceDialogue,
  onCloseDialogue,
  onBuyItem,
  onCloseShop,
  onNextTvChannel,
  onCloseTv,
  onSkipTime,
  onJumpToAirport,
  onSelectPlane,
  onTouchButton,
  touchActive,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mapFileInputRef = useRef<HTMLInputElement | null>(null);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [customMapUrlInput, setCustomMapUrlInput] = useState('');
  const [mpRoomInput, setMpRoomInput] = useState(hud.multiplayer.roomId);
  const [mpNameInput, setMpNameInput] = useState(hud.multiplayer.playerName);
  const [mpChatInput, setMpChatInput] = useState('');
  const [inviteCopied, setInviteCopied] = useState(false);
  const totalBagItems = countTotalInventoryItems(hud.inventory);
  const makeTouchHandlers = (key: TouchButtonKey) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      onTouchButton(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onTouchButton(key, false);
    },
    onPointerCancel: () => onTouchButton(key, false),
    onLostPointerCapture: () => onTouchButton(key, false),
  });

  const blurBtn = (fn: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    fn();
  };

  const gearColor = hud.gear.startsWith('R')
    ? 'text-rose-400'
    : hud.gear.startsWith('P')
      ? 'text-amber-300'
      : hud.gear.startsWith('D')
        ? 'text-amber-400'
        : 'text-slate-300';

  const tvChannelNames = ['Şehir Haber', 'Motorspor TV', 'Doğa Belgeseli', 'Müzik Mix'];

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* TITLE SCREEN */}
      {phase === 'title' && (
        <div className="pointer-events-none flex h-full w-full flex-col justify-between p-6 sm:p-10">
          <div className="pointer-events-auto max-w-md rounded-xl border border-white/15 bg-[#090d16]/88 p-6 shadow-2xl">
            <svg
              viewBox="0 0 360 88"
              className="mb-3 h-16 w-auto"
              role="img"
              aria-label="STREET LIFE: ULTIMATE"
            >
              <defs>
                <linearGradient id="sl-accent" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#ff7b00" />
                  <stop offset="100%" stopColor="#ef233c" />
                </linearGradient>
              </defs>
              <path d="M6 12 L28 12 L18 46 L0 46 Z" fill="url(#sl-accent)" />
              <path d="M32 12 L42 12 L32 46 L22 46 Z" fill="#00ffcc" />
              <text
                x="52"
                y="40"
                fill="#f8fafc"
                fontFamily="'Chakra Petch', sans-serif"
                fontWeight="700"
                fontStyle="italic"
                fontSize="32"
                letterSpacing="1.5"
              >
                STREET LIFE
              </text>
              <rect x="52" y="50" width="210" height="3" fill="url(#sl-accent)" />
              <text
                x="52"
                y="74"
                fill="#fbbf24"
                fontFamily="'Chakra Petch', sans-serif"
                fontWeight="700"
                fontSize="16"
                letterSpacing="6"
              >
                ULTIMATE
              </text>
            </svg>

            <p className="mb-4 text-sm leading-relaxed text-slate-300">
              Tepeli açık şehirde araç sürün, FTH Köprüsü’nden Ada Havalimanı’na
              geçip 4 uçaktan birini uçurun, limandan hız teknesiyle açılın,
              dükkanları gezin, camide namaz kılın ve evinizde TV izleyin.
            </p>

            {hud.mapCustomization.mapId === 'custom_3d' && (
              <div
                data-testid="title-saved-map-badge"
                className="mb-3 rounded-lg border border-emerald-400/50 bg-[#07241a]/90 px-3 py-2 text-xs font-semibold text-emerald-200"
              >
                Kayıtlı Harita Algılandı:{' '}
                <strong className="text-white">
                  {hud.mapCustomization.customMapLabel || 'Özel 3D Harita'}
                </strong>{' '}
                ({hud.mapCustomization.customMapScale}x)
              </div>
            )}

            {hud.customization.modelId === 'custom_3d' && (
              <div
                data-testid="title-saved-car-badge"
                className="mb-4 rounded-lg border border-sky-400/50 bg-[#081f33]/90 px-3 py-2 text-xs font-semibold text-sky-200"
              >
                Kayıtlı Araç Algılandı:{' '}
                <strong className="text-white">
                  {hud.customization.customModelLabel || 'Özel 3D Araç'}
                </strong>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={blurBtn(onStart)}
                className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg bg-[#ef233c] px-6 py-3 font-display text-base font-bold tracking-wide text-white shadow-lg transition-transform hover:bg-[#dc1d34] active:scale-95"
              >
                <Play className="h-4 w-4 fill-current" />
                Sürüşe Başla
              </button>

              <button
                type="button"
                onClick={blurBtn(onToggleInputMode)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/20 bg-slate-900/90 px-4 py-3 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-400/60 hover:text-white"
              >
                {hud.inputMode === 'mobile' ? (
                  <>
                    <Smartphone className="h-4 w-4 text-teal-300" />
                    Mod: Mobil
                  </>
                ) : (
                  <>
                    <Gamepad2 className="h-4 w-4 text-amber-400" />
                    Mod: PC (WASD)
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex justify-center">
            <p className="text-center text-xs font-medium tracking-wide text-white [text-shadow:0_1px_5px_rgba(0,0,0,0.95)]">
              WASD: Sürüş/Yürüme · F: İn / Bin · E: Etkileşim (Sohbet, TV, Dükkan, Namaz) · G: Modifiye · C: Kamera · Enter: Başla
            </p>
          </div>
        </div>
      )}

      {/* PLAYING HUD */}
      {phase === 'playing' && (
        <>
          <div className="pointer-events-none flex w-full flex-col gap-1.5">
          {/* TOP BAR */}
          <header className="flex w-full flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
            {/* Left Telemetry Strip */}
            <div className="pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-lg border border-white/15 bg-[#090d16]/88 px-3.5 py-2 shadow-lg">
              <span className="font-display text-sm font-bold tracking-wider text-white">
                STREET LIFE
              </span>
              <span className="text-slate-600" aria-hidden="true">
                |
              </span>
              <span className="text-xs font-semibold text-sky-300" data-testid="zone-label">
                {hud.zoneName}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onSkipTime)}
                title="Saati İlerlet [T]"
                data-testid="btn-time-clock"
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-amber-200 tabular-nums hover:text-white"
              >
                {hud.isDaytime ? (
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-sky-300" />
                )}
                <span className="font-telemetry">{hud.clockLabel}</span>
              </button>
              <span className="hidden text-slate-600 sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden font-telemetry text-xs font-semibold text-emerald-300 sm:inline">
                {hud.money.toLocaleString('tr-TR')} ₺
              </span>
              <span className="hidden text-slate-600 md:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden text-xs font-semibold text-slate-300 tabular-nums md:inline">
                Kapı{' '}
                <strong className="font-telemetry text-teal-300" data-testid="checkpoint-counter">
                  {hud.checkpointsCleared}/{hud.totalCheckpoints}
                </strong>
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-xs font-semibold text-slate-300 tabular-nums">
                Sevap{' '}
                <strong
                  className={`font-telemetry ${
                    hud.sevapPoints > 200 ? 'text-emerald-300' : 'text-amber-300'
                  }`}
                  data-testid="sevap-counter"
                >
                  {hud.sevapPoints}
                </strong>
              </span>
            </div>

            {/* Right Utility Controls */}
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onJumpToAirport)}
                data-testid="btn-airport-jump"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/60 bg-[#081c2e]/90 px-2.5 py-2 text-xs font-bold text-sky-200 whitespace-nowrap hover:border-sky-300"
              >
                <Plane className="h-3.5 w-3.5" />
                HAVALİMANI [H]
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onToggleModMenu)}
                data-testid="btn-mod-menu"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/60 bg-[#230b12]/90 px-2.5 py-2 text-xs font-bold text-rose-200 whitespace-nowrap hover:border-rose-400"
              >
                <Paintbrush className="h-3.5 w-3.5" />
                MODİFİYE [G]
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onToggleMapMenu)}
                data-testid="btn-map-menu"
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold whitespace-nowrap ${
                  hud.mapCustomization.mapId === 'custom_3d'
                    ? 'border-emerald-400/75 bg-[#06231a]/90 text-emerald-200 hover:border-emerald-300'
                    : 'border-indigo-400/60 bg-[#12162d]/90 text-indigo-200 hover:border-indigo-300'
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" />
                HARİTA [N]
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onToggleMultiplayerMenu)}
                data-testid="btn-multiplayer-menu"
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold whitespace-nowrap ${
                  hud.multiplayer.connected
                    ? 'border-cyan-400/75 bg-[#07212b]/90 text-cyan-200 hover:border-cyan-300'
                    : 'border-slate-500/60 bg-[#101622]/90 text-slate-300 hover:border-slate-400'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                ONLINE [O] ({hud.multiplayer.remotePlayers.length + 1})
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onToggleInventory)}
                data-testid="btn-inventory"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/60 bg-[#221706]/90 px-2.5 py-2 text-xs font-bold text-amber-200 whitespace-nowrap hover:border-amber-300"
              >
                <Briefcase className="h-3.5 w-3.5" />
                ÇANTA [I]{totalBagItems > 0 ? ` (${totalBagItems})` : ''}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onToggleVehicle)}
                data-testid="btn-enter-exit"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/60 bg-[#08221a]/90 px-2.5 py-2 text-xs font-bold text-emerald-200 whitespace-nowrap hover:border-emerald-400"
              >
                <Car className="h-3.5 w-3.5" />
                {hud.controlMode === 'foot' ? 'BİN [F]' : 'İN [F]'}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onToggleInputMode)}
                data-testid="btn-toggle-input"
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold whitespace-nowrap ${
                  hud.inputMode === 'mobile'
                    ? 'border-teal-400/70 bg-[#0b1b24]/90 text-teal-200'
                    : 'border-amber-500/70 bg-[#1f120b]/90 text-amber-200'
                }`}
              >
                {hud.inputMode === 'mobile' ? (
                  <>
                    <Smartphone className="h-3.5 w-3.5" />
                    MOD: MOBİL
                  </>
                ) : (
                  <>
                    <Gamepad2 className="h-3.5 w-3.5" />
                    MOD: PC
                  </>
                )}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onCycleCamera)}
                data-testid="btn-camera"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-[#090d16]/88 px-2.5 py-2 text-xs font-bold text-white whitespace-nowrap"
              >
                <Camera className="h-3.5 w-3.5 text-sky-300" />
                {CAMERA_LABELS[hud.cameraMode].toUpperCase()} [C]
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={blurBtn(onResetVehicle)}
                data-testid="btn-reset"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/20 bg-[#090d16]/88 px-2.5 py-2 text-xs font-bold text-white whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
                [R]
              </button>

              <button
                type="button"
                tabIndex={-1}
                aria-label={hud.muted ? 'Sesi Aç' : 'Sesi Kapat'}
                onClick={blurBtn(onToggleMute)}
                className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-[#090d16]/88 p-2 text-white"
              >
                {hud.muted ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-teal-300" />
                )}
              </button>

              <button
                type="button"
                tabIndex={-1}
                aria-label="Duraklat"
                onClick={blurBtn(onTogglePause)}
                data-testid="btn-pause"
                className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-white/20 bg-[#090d16]/88 p-2 text-white"
              >
                <Pause className="h-4 w-4 text-slate-200" />
              </button>
            </div>
          </header>

          {/* 4-Plane Runway Selector Strip (compact top sub-bar at Ada Havalimanı) */}
          {hud.zoneName === 'Ada Havalimanı' &&
            (hud.controlMode === 'foot' ||
              (hud.controlMode === 'plane' && hud.altitudeM < 1.5 && hud.speedKmh < 20)) && (
              <div className="pointer-events-none flex justify-center px-3">
                <div
                  data-testid="airport-plane-bar"
                  className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-sky-400/35 bg-[#090d16]/90 px-3 py-1.5 shadow-xl"
                >
                  <span className="mr-1 text-[11px] font-bold tracking-wider text-sky-300">
                    PİST 36 · UÇAK SEÇ:
                  </span>
                  {[
                    { idx: 0, label: '[1] F-16 Şahin' },
                    { idx: 1, label: '[2] CRJ-900 CityJet' },
                    { idx: 2, label: '[3] Cessna Akrobasi' },
                    { idx: 3, label: '[4] Kartal Özel Jet' },
                  ].map((pl) => {
                    const isActive = hud.controlMode === 'plane' && hud.activePlaneIdx === pl.idx;
                    return (
                      <button
                        key={pl.idx}
                        type="button"
                        tabIndex={-1}
                        onClick={blurBtn(() => onSelectPlane(pl.idx))}
                        className={`cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          isActive
                            ? 'border-sky-400 bg-sky-600/80 text-white'
                            : 'border-white/15 bg-slate-900/85 text-slate-200 hover:border-sky-400/60 hover:text-white'
                        }`}
                      >
                        {pl.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* EZAN / PRAYER / POLICE PURSUIT / CRASH BANNERS */}
          <div className="pointer-events-none flex flex-col items-center gap-2 px-4">
            {hud.wantedLevel > 0 && (
              <div className="flex items-center gap-2">
                <div
                  data-testid="police-pursuit-banner"
                  aria-label="Polis Takibi Aktif"
                  className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-rose-500/90 bg-[#090d16]/95 shadow-[0_0_20px_rgba(244,63,94,0.55),0_0_24px_rgba(56,189,248,0.4)]"
                >
                  <Siren className="h-6 w-6 text-rose-400" />
                </div>
                {hud.deadlyPursuit && (
                  <div
                    data-testid="deadly-pursuit-banner"
                    className="rounded-lg border-2 border-rose-500 bg-[#3a0710]/95 px-3 py-1.5 font-display text-xs font-extrabold tracking-wider text-rose-100 shadow-xl"
                  >
                    ÖLÜMÜNE TAKİP · YAYA CİNAYETİ ({hud.policeDistanceM} m)
                  </div>
                )}
              </div>
            )}
            {hud.isImprisoned && (
              <div
                data-testid="prison-escape-banner"
                className="w-80 rounded-xl border-2 border-amber-400/80 bg-[#14110b]/95 px-4 py-2.5 text-center shadow-2xl"
              >
                <div className="text-[11px] font-extrabold tracking-widest text-amber-300">
                  HAPİSHANE KAÇIŞI · ELDE KAŞIK VAR
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-100">
                  {hud.prisonWallBreached
                    ? 'Duvar delindi! Açılan delikten batıya koş!'
                    : 'Batı duvarına yaklaş ve [E] ile kaşıkla kaz!'}
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-all duration-200 ${
                      hud.prisonWallBreached ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${Math.round(hud.prisonDigProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}
            {hud.policeTicketNotice && (
              <div
                data-testid="police-ticket-banner"
                className="rounded-lg border border-amber-400/75 bg-[#291704]/95 px-4 py-1.5 font-display text-xs font-bold tracking-wider text-amber-200 shadow-xl"
              >
                {hud.policeTicketNotice}
              </div>
            )}
            {hud.policePardonNotice && (
              <div
                data-testid="police-pardon-banner"
                className="max-w-lg rounded-xl border-2 border-sky-400/85 bg-[#081c30]/96 px-5 py-3 text-center shadow-2xl"
              >
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold tracking-wider text-sky-300">
                  <Siren className="h-3.5 w-3.5 text-sky-400" />
                  POLİS MEMURU · BU SEFERLİK AF
                </div>
                <div className="mt-1 font-display text-sm font-extrabold tracking-wide text-white">
                  “{hud.policePardonNotice}”
                </div>
              </div>
            )}
            {hud.activePrayer && (
              <div className="rounded-lg border border-emerald-400/50 bg-[#06241b]/92 px-4 py-1.5 text-xs font-bold text-emerald-200 shadow-lg">
                <Clock className="mr-1.5 inline h-3.5 w-3.5 text-emerald-400" />
                {hud.activePrayer} Vakti · Ezan Okunuyor (Merkez Camii açık)
              </div>
            )}
            {hud.prayerProgress > 0 && (
              <div className="w-64 rounded-lg border border-emerald-400/50 bg-[#06241b]/95 p-2.5 text-center shadow-xl">
                <div className="text-xs font-bold text-emerald-200">
                  Namaz Kılınıyor...
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-950">
                  <div
                    className="h-full bg-emerald-400"
                    style={{ width: `${Math.round(hud.prayerProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}
            {(hud.isCrashing || hud.planeCrashNotice) && (
              <div
                data-testid="plane-crash-banner"
                className="rounded-lg border-2 border-rose-500 bg-[#3a090e]/95 px-5 py-2.5 text-center shadow-2xl"
              >
                <div className="font-display text-base font-black tracking-wide text-white">
                  {hud.planeCrashNotice ?? 'Daha uçak süremiyon mal!'}
                </div>
                {hud.isCrashing && (
                  <div className="mt-0.5 text-[11px] font-bold tracking-wider text-rose-200">
                    UÇAK ALEV ALDI! DÜŞÜŞ BAŞLADI...
                  </div>
                )}
              </div>
            )}
            {hud.trafficNotice && (
              <div
                data-testid="traffic-reaction-banner"
                className="rounded-lg border border-amber-400/75 bg-[#2a1905]/95 px-4 py-1.5 text-center text-xs font-bold tracking-wide text-amber-200 shadow-xl"
              >
                <Volume2 className="mr-1.5 inline h-3.5 w-3.5 text-amber-400" />
                {hud.trafficNotice}
              </div>
            )}
            {hud.itemUseNotice && (
              <div
                data-testid="item-use-banner"
                className="rounded-lg border border-emerald-400/70 bg-[#06241b]/95 px-4 py-1.5 text-xs font-bold tracking-wide text-emerald-200 shadow-xl"
              >
                {hud.itemUseNotice}
              </div>
            )}
            {hud.itemBoostTimer > 0 && (
              <div
                data-testid="item-boost-banner"
                className="rounded-md border border-amber-400/60 bg-[#261905]/92 px-3 py-1 font-telemetry text-[11px] font-bold text-amber-300 shadow-lg"
              >
                AKTİF ETKİ · {Math.ceil(hud.itemBoostTimer)} sn
              </div>
            )}
          </div>

          {/* CENTER MODALS: MOD MENU, DIALOGUE, SHOP, TV BAR */}
          {hud.modOpen && (
            <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Araç Modifikasyon Menüsü"
                data-testid="garage-modal"
                className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-xl border border-white/15 bg-[#0a0f1c] p-4 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-white">
                    Araç Modifikasyon &amp; Model Garajı
                  </h2>
                  <button
                    type="button"
                    aria-label="Modifikasyonu Kapat"
                    onClick={blurBtn(onToggleModMenu)}
                    className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* CAR MODEL PRESET OPTIONS */}
                <div className="mt-3">
                  <div className="text-xs font-bold tracking-wider text-slate-400">
                    ARABA MODELİ SEÇENEKLERİ
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {CAR_MODEL_PRESETS.map((preset) => {
                      const active = hud.customization.modelId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`car-model-${preset.id}`}
                          onClick={blurBtn(() => onSelectCarModel(preset.id))}
                          className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left ${
                            active
                              ? 'border-amber-400 bg-slate-800 text-white'
                              : 'border-white/10 bg-slate-900/80 text-slate-300 hover:border-white/30'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
                            style={{ backgroundColor: preset.defaultColorHex }}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-white">
                              {preset.name}
                            </div>
                            <div className="truncate text-[10px] text-slate-400">
                              {preset.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* CUSTOM .GLB / .FBX 3D MODEL IMPORTER */}
                <div className="mt-3 rounded-lg border border-sky-400/25 bg-slate-900/70 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wider text-sky-300">
                      ÖZEL 3D MODEL YÜKLE (.GLB / .FBX)
                    </span>
                    <button
                      type="button"
                      onClick={blurBtn(() => fileInputRef.current?.click())}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sky-400/40 bg-sky-950/70 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-900"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Dosya Seç
                    </button>
                    <input
                      ref={fileInputRef}
                      data-testid="custom-car-file-input"
                      type="file"
                      accept=".glb,.gltf,.fbx,.zip"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onLoadCustomModelFile(file);
                        e.target.value = '';
                      }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-snug text-slate-300">
                    Yüklediğiniz özel 3D araç modeli ve garaj seçimleri tarayıcıda
                    otomatik kaydedilir; her girişte aracınızla oynarsınız.
                  </p>
                  <div className="mt-2 flex gap-1.5">
                    <input
                      type="url"
                      value={customUrlInput}
                      onChange={(e) => setCustomUrlInput(e.target.value)}
                      placeholder="Güncel .glb veya .fbx URL yapıştır..."
                      className="min-w-0 flex-1 rounded-md border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={blurBtn(() => onLoadCustomModelUrl(customUrlInput))}
                      className="cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-500"
                    >
                      Yükle
                    </button>
                  </div>
                  {hud.customization.customModelStatus && (
                    <div
                      data-testid="custom-car-status"
                      className="mt-1.5 text-[11px] leading-snug text-amber-300"
                    >
                      {hud.customization.customModelStatus}
                    </div>
                  )}
                </div>

                <div className="mt-3">
                  <div className="text-xs font-bold tracking-wider text-slate-400">
                    ARAÇ RENGİ
                  </div>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {PAINT_COLORS.map((c) => {
                      const active = hud.customization.colorHex === c.hex;
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={blurBtn(() =>
                            onUpdateCustomization({
                              ...hud.customization,
                              colorHex: c.hex,
                              colorName: c.name,
                            }),
                          )}
                          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                            active
                              ? 'border-amber-400 bg-slate-800 text-white'
                              : 'border-white/10 bg-slate-900/80 text-slate-300 hover:border-white/30'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
                            style={{ backgroundColor: c.hex }}
                          />
                          <span className="whitespace-nowrap">{c.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-3">
                  <div className="text-xs font-bold tracking-wider text-slate-400">
                    JANT TİPİ
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {RIM_OPTIONS.map((r) => {
                      const active = hud.customization.rimStyle === r.style;
                      return (
                        <button
                          key={r.style}
                          type="button"
                          onClick={blurBtn(() =>
                            onUpdateCustomization({
                              ...hud.customization,
                              rimStyle: r.style,
                            }),
                          )}
                          className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                            active
                              ? 'border-teal-400 bg-slate-800 text-teal-200'
                              : 'border-white/10 bg-slate-900/80 text-slate-300 hover:border-white/30'
                          }`}
                        >
                          {r.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={blurBtn(onToggleModMenu)}
                  className="mt-3.5 w-full cursor-pointer rounded-lg bg-[#ef233c] py-2 font-display text-sm font-bold text-white hover:bg-[#dc1d34]"
                >
                  Tamam ve Sürüşe Dön
                </button>
              </div>
            </div>
          )}

          {hud.mapOpen && (
            <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label="3D Harita Seçici"
                data-testid="map-modal"
                className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-xl border border-white/15 bg-[#0a0f1c] p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapIcon className="h-5 w-5 text-indigo-300" />
                    <h2 className="font-display text-lg font-bold text-white">
                      3D Harita Seçici &amp; Özel Harita Yükle
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Harita Menüsünü Kapat"
                    onClick={blurBtn(onToggleMapMenu)}
                    className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4">
                  <div className="text-xs font-bold tracking-wider text-slate-400">
                    AKTİF HARİTA MODU
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="map-preset-default"
                      onClick={blurBtn(onSelectDefaultMap)}
                      className={`cursor-pointer rounded-lg border px-3 py-2.5 text-left ${
                        hud.mapCustomization.mapId === 'default_city'
                          ? 'border-amber-400 bg-slate-800 text-white'
                          : 'border-white/10 bg-slate-900/80 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">
                        Varsayılan Şehir Haritası
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        Köprü, Havalimanı, Benzinlikler, Cami
                      </div>
                    </button>

                    <div
                      data-testid="map-preset-custom"
                      className={`rounded-lg border px-3 py-2.5 text-left ${
                        hud.mapCustomization.mapId === 'custom_3d'
                          ? 'border-emerald-400 bg-[#07241a] text-white'
                          : 'border-white/10 bg-slate-900/60 text-slate-400'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">
                        Özel 3D Harita (.GLB / .FBX)
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-emerald-300">
                        {hud.mapCustomization.mapId === 'custom_3d'
                          ? hud.mapCustomization.customMapLabel || 'Aktif Özel Harita'
                          : 'Aşağıdan dosya veya URL yükleyin'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* CUSTOM .GLB / .FBX 3D MAP IMPORTER */}
                <div className="mt-4 rounded-lg border border-indigo-400/30 bg-slate-900/75 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold tracking-wider text-indigo-300">
                      ÖZEL 3D HARİTA YÜKLE (.GLB / .GLTF / .FBX)
                    </span>
                    <button
                      type="button"
                      data-testid="btn-custom-map-file"
                      onClick={blurBtn(() => mapFileInputRef.current?.click())}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-indigo-400/50 bg-indigo-950/80 px-2.5 py-1 text-[11px] font-bold text-indigo-200 hover:bg-indigo-900"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Dosya Seç
                    </button>
                    <input
                      ref={mapFileInputRef}
                      data-testid="custom-map-file-input"
                      type="file"
                      accept=".glb,.gltf,.fbx,.zip"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onLoadCustomMapFile(file);
                        e.target.value = '';
                      }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                    Yüklediğiniz .glb / .fbx harita otomatik kaydedilir ve analiz edilir; oyuna her girdiğinizde sokaklar, binalar, kapılar ve polis devriyesi doğrudan bu harita üzerinde çalışır.
                  </p>
                  <div className="mt-2.5 flex gap-1.5">
                    <input
                      type="url"
                      data-testid="custom-map-url-input"
                      value={customMapUrlInput}
                      onChange={(e) => setCustomMapUrlInput(e.target.value)}
                      placeholder="Güncel .glb veya .fbx harita URL yapıştır..."
                      className="min-w-0 flex-1 rounded-md border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-indigo-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      data-testid="custom-map-url-submit"
                      onClick={blurBtn(() => onLoadCustomMapUrl(customMapUrlInput))}
                      className="cursor-pointer rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-500"
                    >
                      Yükle
                    </button>
                  </div>
                  {hud.mapCustomization.customMapStatus && (
                    <div
                      data-testid="custom-map-status"
                      className="mt-2 text-[11px] leading-snug text-amber-300"
                    >
                      {hud.mapCustomization.customMapStatus}
                    </div>
                  )}
                </div>

                {/* MAP SCALE & SPAWN */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/60 p-3">
                  <div>
                    <div className="text-[11px] font-bold tracking-wider text-slate-400">
                      HARİTA ÖLÇEĞİ
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {[0.5, 1, 2, 4, 6].map((sc) => {
                        const active = Math.abs(hud.mapCustomization.customMapScale - sc) < 0.05;
                        return (
                          <button
                            key={sc}
                            type="button"
                            data-testid={`map-scale-${sc}`}
                            disabled={hud.mapCustomization.mapId !== 'custom_3d'}
                            onClick={blurBtn(() => onChangeMapScale(sc))}
                            className={`cursor-pointer rounded-md border px-2.5 py-1 font-telemetry text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40 ${
                              active
                                ? 'border-emerald-400 bg-emerald-950 text-emerald-200'
                                : 'border-white/15 bg-slate-950 text-slate-300 hover:border-white/35'
                            }`}
                          >
                            {sc}x
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="btn-map-respawn"
                    onClick={blurBtn(onRespawnAtMapCenter)}
                    className="cursor-pointer rounded-lg border border-sky-400/40 bg-sky-950/70 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-900"
                  >
                    Merkeze Işınlan
                  </button>
                </div>

                <button
                  type="button"
                  onClick={blurBtn(onToggleMapMenu)}
                  className="mt-5 w-full cursor-pointer rounded-lg bg-[#ef233c] py-2.5 font-display text-sm font-bold text-white hover:bg-[#dc1d34]"
                >
                  Tamam ve Sürüşe Dön
                </button>
              </div>
            </div>
          )}

          {hud.multiplayerOpen && (
            <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Çok Oyunculu Oda ve Sohbet"
                data-testid="multiplayer-modal"
                className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-xl border border-cyan-400/35 bg-[#0a0f1c] p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-400">
                      <Users className="h-3.5 w-3.5" />
                      ÇOK OYUNCULU · GERÇEK ZAMANLI SUNUCU
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">
                      Oda: {hud.multiplayer.roomId} ({hud.multiplayer.remotePlayers.length + 1} Oyuncu)
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Çok Oyunculuyu Kapat"
                    onClick={blurBtn(onToggleMultiplayerMenu)}
                    className="cursor-pointer rounded-md p-1 text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Connection & Invite Bar */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/75 px-3 py-2 text-xs">
                  <span
                    data-testid="mp-connection-status"
                    className={`font-semibold ${
                      hud.multiplayer.connected ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {hud.multiplayer.connected ? 'Bağlı' : 'Bağlanılıyor...'} ·{' '}
                    {hud.multiplayer.statusNotice || hud.multiplayer.roomId}
                  </span>
                  <button
                    type="button"
                    data-testid="mp-copy-invite"
                    onClick={() => {
                      const url = new URL(window.location.href);
                      url.searchParams.set('room', hud.multiplayer.roomId);
                      void navigator.clipboard?.writeText(url.toString());
                      setInviteCopied(true);
                      window.setTimeout(() => setInviteCopied(false), 2000);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-cyan-400/50 bg-cyan-950/75 px-2.5 py-1 text-[11px] font-bold text-cyan-200 hover:bg-cyan-900"
                  >
                    <Copy className="h-3 w-3" />
                    {inviteCopied ? 'Link Kopyalandı!' : 'Davet Linki Kopyala'}
                  </button>
                </div>

                {/* Player Nickname & Room Join */}
                <form
                  className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onJoinMultiplayerRoom(mpRoomInput, mpNameInput);
                  }}
                >
                  <input
                    type="text"
                    data-testid="mp-name-input"
                    value={mpNameInput}
                    onChange={(e) => setMpNameInput(e.target.value)}
                    placeholder="Takma Ad"
                    maxLength={18}
                    className="rounded-md border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    data-testid="mp-room-input"
                    value={mpRoomInput}
                    onChange={(e) => setMpRoomInput(e.target.value.toUpperCase())}
                    placeholder="Oda Kodu (GENEL)"
                    maxLength={16}
                    className="rounded-md border border-white/15 bg-slate-950 px-2.5 py-1.5 font-telemetry text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="mp-join-btn"
                    className="cursor-pointer rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-500"
                  >
                    Odaya Gir / Güncelle
                  </button>
                </form>

                {/* Shared Map Sync */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-400/25 bg-[#10152a]/80 p-3">
                  <div className="min-w-0 text-xs">
                    <div className="font-bold text-indigo-300">
                      Odadaki Aktif Harita
                    </div>
                    <div className="truncate text-slate-200">
                      {hud.multiplayer.roomMap.mapId === 'custom_3d'
                        ? `${hud.multiplayer.roomMap.customMapLabel || 'Özel 3D Harita'} (${hud.multiplayer.roomMap.customMapScale}x)`
                        : 'Varsayılan Şehir + Ada Havalimanı'}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="mp-share-map-btn"
                    onClick={blurBtn(onShareCurrentMapToRoom)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-emerald-400/60 bg-emerald-900/60 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-800/75"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Haritamı Odayla Paylaş
                  </button>
                </div>

                {/* Connected Players List */}
                <div className="mt-3">
                  <div className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-400">
                    ODADAKİ OYUNCULAR ({hud.multiplayer.remotePlayers.length + 1})
                  </div>
                  <div className="flex max-h-32 flex-col gap-1 overflow-y-auto rounded-lg border border-white/10 bg-slate-950/75 p-2">
                    <div className="flex items-center justify-between rounded bg-cyan-950/50 px-2.5 py-1.5 text-xs">
                      <span className="font-bold text-cyan-200">
                        {hud.multiplayer.playerName} (Sen)
                      </span>
                      <span className="font-telemetry text-[11px] text-slate-300">
                        {hud.customization.modelId === 'custom_3d'
                          ? hud.customization.customModelLabel || 'Özel 3D Araç'
                          : hud.customization.modelId} · {Math.round(hud.speedKmh)} km/h
                      </span>
                    </div>
                    {hud.multiplayer.remotePlayers.map((rp) => (
                      <div
                        key={rp.id}
                        data-testid={`mp-player-${rp.id}`}
                        className="flex items-center justify-between rounded bg-slate-900/90 px-2.5 py-1.5 text-xs"
                      >
                        <span className="flex items-center gap-1.5 font-semibold text-white">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full border border-white/30"
                            style={{ backgroundColor: rp.colorHex }}
                          />
                          {rp.name}
                        </span>
                        <span className="font-telemetry text-[11px] text-slate-400">
                          {rp.modelId === 'custom_3d'
                            ? rp.customModelLabel || 'Özel Araç'
                            : rp.controlMode.toUpperCase()}{' '}
                          · {Math.round(rp.speedKmh)} km/h
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Room Chat */}
                <div className="mt-3">
                  <div className="mb-1.5 text-[11px] font-bold tracking-wider text-slate-400">
                    ODA SOHBETİ
                  </div>
                  <div
                    data-testid="mp-chat-list"
                    className="flex h-28 flex-col gap-1 overflow-y-auto rounded-lg border border-white/10 bg-slate-950/75 p-2 text-xs"
                  >
                    {hud.multiplayer.chatMessages.length === 0 ? (
                      <div className="my-auto text-center text-[11px] text-slate-500">
                        Henüz mesaj yok. Diğer oyuncularla sohbet başlatın!
                      </div>
                    ) : (
                      hud.multiplayer.chatMessages.map((m) => (
                        <div key={m.id} className="leading-snug">
                          <span className="font-bold text-cyan-300">{m.senderName}: </span>
                          <span className="text-slate-200">{m.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                  <form
                    className="mt-2 flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!mpChatInput.trim()) return;
                      onSendMultiplayerChat(mpChatInput);
                      setMpChatInput('');
                    }}
                  >
                    <input
                      type="text"
                      data-testid="mp-chat-input"
                      value={mpChatInput}
                      onChange={(e) => setMpChatInput(e.target.value)}
                      placeholder="Mesaj yaz..."
                      maxLength={180}
                      className="min-w-0 flex-1 rounded-md border border-white/15 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      data-testid="mp-chat-send"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-500"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Gönder
                    </button>
                  </form>
                </div>

                <button
                  type="button"
                  onClick={blurBtn(onToggleMultiplayerMenu)}
                  className="mt-4 w-full cursor-pointer rounded-lg bg-[#ef233c] py-2 font-display text-sm font-bold text-white hover:bg-[#dc1d34]"
                >
                  Sürüşe Dön
                </button>
              </div>
            </div>
          )}

          {hud.activeDialogue && (
            <div className="pointer-events-auto fixed inset-x-0 bottom-32 mx-auto w-[92vw] max-w-lg rounded-xl border border-sky-400/35 bg-[#090d16]/95 p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-sky-400" />
                  <span className="font-display text-sm font-bold text-white">
                    {hud.activeDialogue.speaker}
                  </span>
                  <span className="text-xs text-slate-400">
                    · {hud.activeDialogue.role}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Sohbeti Kapat"
                  onClick={blurBtn(onCloseDialogue)}
                  className="cursor-pointer text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-200">
                “{hud.activeDialogue.lines[hud.activeDialogue.idx]}”
              </p>
              <div className="mt-3 flex justify-end gap-2">
                {hud.activeDialogue.idx < hud.activeDialogue.lines.length - 1 ? (
                  <button
                    type="button"
                    onClick={blurBtn(onAdvanceDialogue)}
                    className="cursor-pointer rounded-md bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-500"
                  >
                    Devam Et
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={blurBtn(onCloseDialogue)}
                    className="cursor-pointer rounded-md bg-slate-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-600"
                  >
                    Görüşürüz
                  </button>
                )}
              </div>
            </div>
          )}

          {hud.activeShop && (
            <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <div
                role="dialog"
                aria-modal="true"
                data-testid="shop-modal"
                className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0a0f1c] p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                      <ShoppingBag className="h-3.5 w-3.5" />
                      {hud.activeShop.category}
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">
                      {hud.activeShop.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Dükkanı Kapat"
                    onClick={blurBtn(onCloseShop)}
                    className="cursor-pointer rounded-md p-1 text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 text-xs text-slate-400">
                  Cüzdan:{' '}
                  <strong className="font-telemetry text-emerald-300">
                    {hud.money.toLocaleString('tr-TR')} ₺
                  </strong>
                </div>

                <div className="mt-3 flex flex-col gap-2">
                  {hud.activeShop.items.map((item) => {
                    const ownedQty =
                      hud.inventory.find((entry) => entry.name === item.name)
                        ?.quantity ?? 0;
                    const eff = getItemEffect(item.name);
                    return (
                      <div
                        key={item.name}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/80 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                            <span className="truncate">{item.name}</span>
                            {ownedQty > 0 && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-telemetry text-[10px] font-bold text-amber-300">
                                x{ownedQty}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {eff.effectLabel}
                          </div>
                          <div className="font-telemetry text-[11px] text-amber-300">
                            {item.price} ₺
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={hud.money < item.price}
                          onClick={blurBtn(() =>
                            onBuyItem({
                              name: item.name,
                              price: item.price,
                              category: hud.activeShop!.category,
                            }),
                          )}
                          className="shrink-0 cursor-pointer rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Satın Al
                        </button>
                      </div>
                    );
                  })}
                </div>

                {totalBagItems > 0 && (
                  <button
                    type="button"
                    data-testid="btn-shop-open-bag"
                    onClick={blurBtn(onToggleInventory)}
                    className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-amber-400/60 bg-amber-500/15 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Briefcase className="h-3.5 w-3.5" />
                    Çantamı Aç ve Tek Tek Kullan ({totalBagItems})
                  </button>
                )}
              </div>
            </div>
          )}

          {hud.inventoryOpen && (
            <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Çanta ve Satın Alınanlar"
                data-testid="inventory-modal"
                className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-xl border border-white/15 bg-[#0a0f1c] p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-400">
                      <Briefcase className="h-3.5 w-3.5" />
                      ENVANTER · TEK TEK KULLANIM
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">
                      Satın Aldıklarım ({totalBagItems})
                    </h3>
                  </div>
                  <button
                    type="button"
                    aria-label="Çantayı Kapat"
                    onClick={blurBtn(onToggleInventory)}
                    className="cursor-pointer rounded-md p-1 text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {hud.inventory.length === 0 ? (
                  <div className="mt-4 rounded-lg border border-white/10 bg-slate-900/75 p-4 text-center text-xs leading-relaxed text-slate-300">
                    Çantanız henüz boş. Şehirdeki dükkanlardan (Market, Kafe,
                    Fırın, Teknoloji, Butik, Oto Aksesuar) eşya satın alıp
                    buradan tek tek kullanabilirsiniz.
                  </div>
                ) : (
                  <div className="mt-4 flex flex-col gap-2">
                    {hud.inventory.map((entry, idx) => {
                      const eff = getItemEffect(entry.name);
                      return (
                        <div
                          key={entry.name}
                          data-testid={`inventory-item-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/85 px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-xs font-bold text-white">
                                {entry.name}
                              </span>
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-telemetry text-[11px] font-bold text-amber-300">
                                x{entry.quantity}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-400">
                              {entry.category} · {eff.effectLabel}
                            </div>
                          </div>
                          <button
                            type="button"
                            data-testid={`btn-use-item-${idx}`}
                            onClick={blurBtn(() => onUseItem(entry.name))}
                            className="shrink-0 cursor-pointer rounded-md bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-500"
                          >
                            1 Kullan
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  onClick={blurBtn(onToggleInventory)}
                  className="mt-4 w-full cursor-pointer rounded-lg border border-white/15 bg-slate-900 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800"
                >
                  Kapat
                </button>
              </div>
            </div>
          )}

          {hud.tvOpen && (
            <div className="pointer-events-auto fixed inset-x-0 bottom-32 mx-auto flex w-fit items-center gap-3 rounded-xl border border-amber-400/40 bg-[#090d16]/92 px-4 py-2.5 shadow-2xl">
              <Tv className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-bold text-white">
                TV: {tvChannelNames[hud.tvChannel % 4]}
              </span>
              <button
                type="button"
                onClick={blurBtn(onNextTvChannel)}
                className="cursor-pointer rounded-md bg-amber-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-amber-500"
              >
                Kanal Değiştir
              </button>
              <button
                type="button"
                onClick={blurBtn(onCloseTv)}
                className="cursor-pointer rounded-md bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Kapat
              </button>
            </div>
          )}

          {/* BOTTOM TELEMETRY, INTERACTION PROMPT & CONTROLS */}
          <div className="relative w-full">
            {/* Interaction Prompt */}
            {hud.interaction && (
              <div className="pointer-events-auto mb-2 flex justify-center">
                <button
                  type="button"
                  onClick={blurBtn(
                    hud.interaction.keyHint === 'F'
                      ? onToggleVehicle
                      : onTriggerInteract,
                  )}
                  data-testid="interaction-prompt"
                  className="cursor-pointer rounded-lg border border-teal-400/70 bg-[#071f24]/92 px-4 py-1.5 text-xs font-bold text-teal-200 shadow-lg hover:bg-[#0b2e35]"
                >
                  [{hud.interaction.keyHint}] {hud.interaction.label}
                </button>
              </div>
            )}

            {/* PC Keyboard Guide (Bottom-Left) */}
            {hud.inputMode === 'pc' && (
              <div className="pointer-events-none absolute bottom-5 left-5 hidden rounded-lg border border-white/10 bg-[#090d16]/82 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-300 shadow-lg md:block">
                <div className="mb-1 font-display font-bold tracking-wider text-amber-400">
                  {hud.controlMode === 'plane'
                    ? 'UÇAK KONTROLLERİ'
                    : hud.controlMode === 'boat'
                      ? 'TEKNE KONTROLLERİ'
                      : hud.controlMode === 'foot'
                        ? 'YÜRÜME KONTROLLERİ'
                        : 'SÜRÜŞ KONTROLLERİ'}
                </div>
                {hud.controlMode === 'plane' ? (
                  <>
                    <div>[W / S] Gaz · [A / D] Yön / Yatış</div>
                    <div>[Q / ↑] Burun Yukarı · [Z / ↓] Burun Aşağı</div>
                    <div>[F] İnişte Uçaktan İn · [R] Piste Sıfırla</div>
                  </>
                ) : hud.controlMode === 'foot' ? (
                  <>
                    <div>[W A S D] Yürü · [Shift] Koş · [Boşluk] Zıpla</div>
                    <div>[F] Araca / Tekneye / Uçağa Bin</div>
                    <div>[E] Sohbet · Dükkan · TV · Camii Namaz</div>
                  </>
                ) : (
                  <>
                    <div>[W / ↑] Gaz · [S / ↓] Fren / Geri · [A / D] Direksiyon</div>
                    <div>[Boşluk] El Freni · [F] İn / Bin · [G] Modifiye</div>
                    <div>[C] Kamera · [T] Saati İlerlet · [R] Sıfırla</div>
                  </>
                )}
              </div>
            )}

            {/* Right Analog Speedometer / Altimeter Dashboard (compact same-size card) */}
            {(() => {
              const isDriftGlow = hud.isDrifting && hud.controlMode === 'car';
              const maxDialSpeed = hud.controlMode === 'plane' ? 480 : 240;
              const clampedSpeed = Math.max(0, Math.min(maxDialSpeed, hud.speedKmh));
              const speedRatio = clampedSpeed / maxDialSpeed;
              const startDeg = -205;
              const sweepDeg = 230;
              const endDeg = startDeg + sweepDeg;
              const curDeg = startDeg + speedRatio * sweepDeg;
              const redlineStartDeg = startDeg + 0.78 * sweepDeg;
              const cx = 70;
              const cy = 58;
              const r = 46;

              const polar = (radius: number, deg: number) => {
                const rad = (deg * Math.PI) / 180;
                return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
              };
              const arcPath = (radius: number, a0: number, a1: number) => {
                if (a1 - a0 <= 0.5) return '';
                const p0 = polar(radius, a0);
                const p1 = polar(radius, a1);
                const large = a1 - a0 > 180 ? 1 : 0;
                return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
              };

              const needleColor = isDriftGlow
                ? '#ff7b00'
                : hud.rpmRatio > 0.85
                  ? '#ef233c'
                  : '#00ffcc';
              const majorSteps = 6;

              return (
                <div
                  data-testid="speedometer-panel"
                  className={`pointer-events-none fixed flex w-fit min-w-[178px] flex-col items-center rounded-xl border bg-[#090d16]/92 px-4 py-2 shadow-2xl transition-colors duration-150 ${
                    isDriftGlow ? 'border-orange-500/75' : 'border-white/15'
                  } ${
                    hud.inputMode === 'mobile'
                      ? 'right-4 bottom-32 sm:right-6 sm:bottom-36'
                      : 'right-5 bottom-5'
                  }`}
                >
                  {hud.controlMode === 'plane' && (
                    <div className="mb-0.5 text-[10px] font-bold tracking-wider text-sky-300">
                      {hud.planeName} · İRTİFA {Math.round(hud.altitudeM)}m
                    </div>
                  )}

                  <div className="relative flex flex-col items-center">
                    <svg
                      viewBox="0 0 140 94"
                      className="h-[88px] w-[138px] overflow-visible"
                      role="img"
                      aria-label={`Analog hız göstergesi: ${Math.round(hud.speedKmh)} km/h`}
                    >
                      <defs>
                        <filter
                          id="drift-needle-glow"
                          x="-60%"
                          y="-60%"
                          width="220%"
                          height="220%"
                        >
                          <feGaussianBlur stdDeviation="2.8" result="blur" />
                          <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                          </feMerge>
                        </filter>
                        <filter
                          id="normal-needle-glow"
                          x="-40%"
                          y="-40%"
                          width="180%"
                          height="180%"
                        >
                          <feGaussianBlur stdDeviation="1.2" result="blur" />
                          <feMerge>
                            <feMergeNode in="blur" />
                            <feMergeNode in="SourceGraphic" />
                          </feMerge>
                        </filter>
                      </defs>

                      {/* Dial Face Backdrop */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={r + 4}
                        fill="#050811"
                        stroke={isDriftGlow ? 'rgba(249,115,22,0.45)' : 'rgba(255,255,255,0.08)'}
                        strokeWidth="1.2"
                      />

                      {/* Base Arc Track */}
                      <path
                        d={arcPath(r, startDeg, endDeg)}
                        fill="none"
                        stroke="#1e293b"
                        strokeWidth="4.5"
                        strokeLinecap="round"
                      />

                      {/* Redline Zone Arc */}
                      <path
                        d={arcPath(r, redlineStartDeg, endDeg)}
                        fill="none"
                        stroke="rgba(239,35,60,0.45)"
                        strokeWidth="4.5"
                        strokeLinecap="round"
                      />

                      {/* Active Speed Sweep Arc */}
                      {speedRatio > 0.005 && (
                        <path
                          d={arcPath(r, startDeg, curDeg)}
                          fill="none"
                          stroke={isDriftGlow ? '#fb923c' : needleColor}
                          strokeWidth="4.5"
                          strokeLinecap="round"
                        />
                      )}

                      {/* Scale Ticks & Labels */}
                      {Array.from({ length: majorSteps * 2 + 1 }).map((_, idx) => {
                        const t = idx / (majorSteps * 2);
                        const deg = startDeg + t * sweepDeg;
                        const isMajor = idx % 2 === 0;
                        const outer = polar(r - 1.5, deg);
                        const inner = polar(isMajor ? r - 7.5 : r - 5, deg);
                        const labelPt = polar(r - 14.5, deg);
                        const tickVal = Math.round(t * maxDialSpeed);
                        const inRed = t >= 0.78;
                        return (
                          <g key={idx}>
                            <line
                              x1={inner.x}
                              y1={inner.y}
                              x2={outer.x}
                              y2={outer.y}
                              stroke={
                                inRed
                                  ? '#ef233c'
                                  : isMajor
                                    ? '#cbd5e1'
                                    : '#475569'
                              }
                              strokeWidth={isMajor ? 1.5 : 1}
                              strokeLinecap="round"
                            />
                            {isMajor && (
                              <text
                                x={labelPt.x}
                                y={labelPt.y + 2.5}
                                textAnchor="middle"
                                fontSize="7"
                                fontWeight="700"
                                fontFamily="'JetBrains Mono', monospace"
                                fill={inRed ? '#fda4af' : '#94a3b8'}
                              >
                                {tickVal}
                              </text>
                            )}
                          </g>
                        );
                      })}

                      {/* Drift Indicator Badge Inside Upper Dial */}
                      {isDriftGlow && (
                        <text
                          x={cx}
                          y={cy - 14}
                          textAnchor="middle"
                          fontSize="8.5"
                          fontWeight="800"
                          letterSpacing="1.6"
                          fontFamily="'Chakra Petch', sans-serif"
                          fill="#fb923c"
                        >
                          DRİFT
                        </text>
                      )}

                      {/* Analog Speedometer Needle (glows bright orange during drift) */}
                      <g
                        transform={`translate(${cx}, ${cy}) rotate(${curDeg + 90})`}
                        filter={
                          isDriftGlow
                            ? 'url(#drift-needle-glow)'
                            : 'url(#normal-needle-glow)'
                        }
                      >
                        {isDriftGlow && (
                          <line
                            x1="0"
                            y1="6"
                            x2="0"
                            y2={-(r - 7)}
                            stroke="#ff7b00"
                            strokeWidth="5.2"
                            strokeLinecap="round"
                            opacity="0.55"
                          />
                        )}
                        <line
                          data-testid="speedometer-needle"
                          data-drifting={isDriftGlow ? 'true' : 'false'}
                          x1="0"
                          y1="7"
                          x2="0"
                          y2={-(r - 7)}
                          stroke={needleColor}
                          strokeWidth={isDriftGlow ? '2.8' : '2.4'}
                          strokeLinecap="round"
                        />
                        {isDriftGlow && (
                          <line
                            x1="0"
                            y1="5"
                            x2="0"
                            y2={-(r - 8)}
                            stroke="#fff7ed"
                            strokeWidth="1"
                            strokeLinecap="round"
                          />
                        )}
                      </g>

                      {/* Center Needle Pivot Cap */}
                      <circle
                        cx={cx}
                        cy={cy}
                        r="5.2"
                        fill="#0f172a"
                        stroke={needleColor}
                        strokeWidth={isDriftGlow ? '2.2' : '1.6'}
                      />
                      <circle cx={cx} cy={cy} r="2" fill={needleColor} />

                      {/* Compact Readout & Unit at Bottom of Dial */}
                      <text
                        data-testid="speedometer-value"
                        x={cx}
                        y={cy + 19}
                        textAnchor="middle"
                        fontSize="14"
                        fontWeight="800"
                        fontFamily="'JetBrains Mono', monospace"
                        fill={isDriftGlow ? '#fb923c' : '#00ffcc'}
                      >
                        {Math.round(hud.speedKmh)}
                      </text>
                      <text
                        x={cx}
                        y={cy + 27.5}
                        textAnchor="middle"
                        fontSize="6.5"
                        fontWeight="700"
                        letterSpacing="1.8"
                        fill="#94a3b8"
                      >
                        KM/H
                      </text>
                    </svg>
                  </div>

                  {/* RPM Bar */}
                  <div className="mt-0.5 h-1.5 w-32 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full transition-[width] duration-75"
                      style={{
                        width: `${Math.round(hud.rpmRatio * 100)}%`,
                        backgroundColor: isDriftGlow
                          ? '#ff7b00'
                          : hud.rpmRatio > 0.85
                            ? '#ef233c'
                            : hud.rpmRatio > 0.65
                              ? '#f59e0b'
                              : '#00ffcc',
                      }}
                    />
                  </div>
                  <div
                    data-testid="gear-indicator"
                    className={`mt-1 font-display text-xs font-bold tracking-wider ${gearColor}`}
                  >
                    {hud.gear}
                  </div>
                </div>
              );
            })()}

            {/* MOBILE TOUCH CONTROLS */}
            {hud.inputMode === 'mobile' && (
              <div
                data-testid="mobile-controls"
                className="pointer-events-none fixed inset-x-0 bottom-0 flex items-end justify-between p-3 sm:p-7"
              >
                <div className="pointer-events-auto flex gap-2 sm:gap-3.5">
                  <button
                    type="button"
                    aria-label="Sola Dön"
                    data-testid="btn-touch-left"
                    style={{ touchAction: 'none' }}
                    {...makeTouchHandlers('left')}
                    className={`flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border-2 text-xl font-black text-white shadow-xl sm:h-[74px] sm:w-[74px] sm:text-2xl ${
                      touchActive.left
                        ? 'scale-92 border-white bg-amber-500/85'
                        : 'border-white/25 bg-[#141824]/85'
                    }`}
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    aria-label="Sağa Dön"
                    data-testid="btn-touch-right"
                    style={{ touchAction: 'none' }}
                    {...makeTouchHandlers('right')}
                    className={`flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border-2 text-xl font-black text-white shadow-xl sm:h-[74px] sm:w-[74px] sm:text-2xl ${
                      touchActive.right
                        ? 'scale-92 border-white bg-amber-500/85'
                        : 'border-white/25 bg-[#141824]/85'
                    }`}
                  >
                    ▶
                  </button>
                </div>

                <div className="pointer-events-auto flex items-end gap-2 sm:gap-3">
                  {hud.controlMode === 'plane' ? (
                    <>
                      <button
                        type="button"
                        aria-label="Burun Aşağı"
                        style={{ touchAction: 'none' }}
                        {...makeTouchHandlers('pitchDown')}
                        className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border-2 border-sky-400/70 bg-sky-950/80 text-[10px] font-bold text-white"
                      >
                        İN ▼
                      </button>
                      <button
                        type="button"
                        aria-label="Burun Yukarı"
                        style={{ touchAction: 'none' }}
                        {...makeTouchHandlers('pitchUp')}
                        className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-xl border-2 border-sky-400/70 bg-sky-950/80 text-[10px] font-bold text-white"
                      >
                        ÇIK ▲
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      aria-label="El Freni"
                      data-testid="btn-touch-handbrake"
                      style={{ touchAction: 'none' }}
                      {...makeTouchHandlers('handbrake')}
                      className={`flex h-12 w-12 cursor-pointer flex-col items-center justify-center rounded-xl border-2 text-[10px] leading-tight font-bold text-white shadow-xl sm:h-[62px] sm:w-[64px] ${
                        touchActive.handbrake
                          ? 'scale-92 border-white bg-amber-500/90'
                          : 'border-amber-400/70 bg-amber-950/75'
                      }`}
                    >
                      <span>{hud.controlMode === 'foot' ? 'ZIPLA' : 'EL'}</span>
                      {hud.controlMode !== 'foot' && <span>FRENİ</span>}
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label="Fren ve Geri"
                    data-testid="btn-touch-brake"
                    style={{ touchAction: 'none' }}
                    {...makeTouchHandlers('brake')}
                    className={`flex h-[88px] w-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-extrabold text-white shadow-xl sm:h-[106px] sm:w-[70px] ${
                      touchActive.brake
                        ? 'scale-92 border-white bg-rose-500/90'
                        : 'border-rose-500/60 bg-rose-950/75'
                    }`}
                  >
                    <span>{hud.controlMode === 'foot' ? 'GERİ' : 'FREN'}</span>
                    <span>▼</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Gaz"
                    data-testid="btn-touch-gas"
                    style={{ touchAction: 'none' }}
                    {...makeTouchHandlers('gas')}
                    className={`flex h-[88px] w-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 text-[11px] font-extrabold text-white shadow-xl sm:h-[106px] sm:w-[70px] ${
                      touchActive.gas
                        ? 'scale-92 border-white bg-emerald-500/90'
                        : 'border-emerald-400/60 bg-emerald-950/75'
                    }`}
                  >
                    <span>{hud.controlMode === 'foot' ? 'İLERİ' : 'GAZ'}</span>
                    <span>▲</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* PAUSED MODAL */}
      {phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pause-title"
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#0a0f1c] p-6 shadow-2xl"
          >
            <h2
              id="pause-title"
              className="font-display text-2xl font-bold tracking-wide text-white"
            >
              Oyun Duraklatıldı
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              STREET LIFE: ULTIMATE · {hud.zoneName} · {hud.clockLabel}
            </p>

            <div className="my-5 grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-white/10 bg-slate-900/80 p-3">
                <div className="text-[11px] font-semibold text-slate-400">KAPI</div>
                <div className="mt-0.5 font-telemetry text-lg font-bold text-teal-300">
                  {hud.checkpointsCleared}/{hud.totalCheckpoints}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/80 p-3">
                <div className="text-[11px] font-semibold text-slate-400">PUAN</div>
                <div className="mt-0.5 font-telemetry text-lg font-bold text-amber-300">
                  {Math.round(hud.score)}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/80 p-3">
                <div className="text-[11px] font-semibold text-slate-400">CÜZDAN</div>
                <div className="mt-0.5 font-telemetry text-lg font-bold text-emerald-300">
                  {hud.money} ₺
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={blurBtn(onResume)}
                className="flex-1 cursor-pointer rounded-lg bg-[#ef233c] px-4 py-2.5 font-display text-sm font-bold text-white hover:bg-[#dc1d34]"
              >
                Devam Et
              </button>
              <button
                type="button"
                onClick={blurBtn(onRestart)}
                className="flex-1 cursor-pointer rounded-lg border border-white/20 bg-slate-900 px-4 py-2.5 font-display text-sm font-bold text-slate-200 hover:border-white/40"
              >
                Yeniden Başlat
              </button>
              <button
                type="button"
                onClick={blurBtn(onReturnTitle)}
                className="cursor-pointer rounded-lg border border-white/15 bg-slate-950 px-4 py-2.5 font-display text-sm font-bold text-slate-400 hover:text-white"
              >
                Ana Menü
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY MODAL */}
      {phase === 'gameover' && (
        <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-black/65 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="finish-title"
            className="w-full max-w-md rounded-xl border border-amber-400/35 bg-[#0a0f1c] p-6 shadow-2xl"
          >
            <div className="text-xs font-bold tracking-widest text-amber-400">
              ŞEHİR & KÖPRÜ ETABI TAMAMLANDI
            </div>
            <h2
              id="finish-title"
              className="mt-1 font-display text-2xl font-bold text-white"
            >
              Ada Havalimanı’na Ulaştınız!
            </h2>

            <div className="my-5 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-white/10 bg-slate-900/80 p-3">
                <div className="text-[11px] font-semibold text-slate-400">TOPLAM PUAN</div>
                <div className="mt-0.5 font-telemetry text-xl font-bold text-amber-300">
                  {Math.round(hud.score)}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-slate-900/80 p-3">
                <div className="text-[11px] font-semibold text-slate-400">KONTROL KAPILARI</div>
                <div className="mt-0.5 font-telemetry text-xl font-bold text-teal-300">
                  {hud.checkpointsCleared} / {hud.totalCheckpoints}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                data-start="true"
                onClick={blurBtn(onResume)}
                className="flex-1 cursor-pointer rounded-lg bg-[#ef233c] px-4 py-2.5 font-display text-sm font-bold text-white hover:bg-[#dc1d34]"
              >
                Serbest Keşfe Devam Et
              </button>
              <button
                type="button"
                onClick={blurBtn(onRestart)}
                className="cursor-pointer rounded-lg border border-white/20 bg-slate-900 px-4 py-2.5 font-display text-sm font-bold text-slate-300 hover:text-white"
              >
                Sıfırla
              </button>
            </div>
          </div>
        </div>
      )}
      {/* WASTED (HANDCUFFING -> SHAKING WASTED) SLOW-MO OVERLAY */}
      {phase === 'wasted' && (
        <div
          data-testid="wasted-overlay"
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/30"
        >
          {hud.wastedStage === 'handcuffing' ? (
            <div
              data-testid="handcuff-animation"
              className="flex flex-col items-center justify-center px-6 py-8 text-center"
            >
              <svg
                viewBox="0 0 220 110"
                className="h-32 w-60 drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
                aria-hidden="true"
              >
                <g className="animate-cuff-left">
                  <circle
                    cx="68"
                    cy="56"
                    r="28"
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="10"
                  />
                  <circle
                    cx="68"
                    cy="56"
                    r="28"
                    fill="none"
                    stroke="#475569"
                    strokeWidth="3"
                    strokeDasharray="8 6"
                  />
                  <rect x="92" y="50" width="16" height="12" rx="3" fill="#cbd5e1" />
                </g>
                <g className="animate-cuff-right">
                  <circle
                    cx="152"
                    cy="56"
                    r="28"
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="10"
                  />
                  <circle
                    cx="152"
                    cy="56"
                    r="28"
                    fill="none"
                    stroke="#475569"
                    strokeWidth="3"
                    strokeDasharray="8 6"
                  />
                  <rect x="112" y="50" width="16" height="12" rx="3" fill="#cbd5e1" />
                </g>
              </svg>
              <span className="mt-2 rounded-md border border-white/25 bg-[#070a10]/90 px-4 py-1.5 font-display text-sm font-extrabold tracking-[0.26em] text-slate-100 shadow-xl">
                {hud.arrestToPrison ? 'KELEPÇELENİYOR · HAPİSHANEYE SEVK' : 'KELEPÇELENİYOR...'}
              </span>
            </div>
          ) : (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="wasted-title"
              className="flex w-full flex-col items-center border-y-2 border-rose-500/70 bg-[#070a10]/88 px-6 py-8 text-center shadow-2xl"
            >
              <h2
                id="wasted-title"
                data-testid="wasted-heading"
                className="animate-wasted-shake font-display text-6xl font-black tracking-[0.22em] text-[#ef233c] sm:text-8xl"
                style={{
                  textShadow:
                    '-3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000, 3px 3px 0 #000, 0 10px 28px rgba(239, 35, 60, 0.78)',
                }}
              >
                {hud.arrestToPrison ? 'TUTUKLANDIN' : 'WASTED'}
              </h2>
              <p className="mt-3 text-sm font-semibold tracking-wide text-slate-200">
                {hud.arrestToPrison
                  ? 'Polis yakaladı — Hapishaneye atılıyorsun...'
                  : 'Polis tarafından yakalandınız'}
              </p>
              <div className="mt-3 flex items-center gap-4 text-xs text-slate-400">
                <span>
                  Puan:{' '}
                  <strong className="font-telemetry text-amber-300">
                    {Math.round(hud.score)}
                  </strong>
                </span>
                <span>·</span>
                <span>
                  Kapı:{' '}
                  <strong className="font-telemetry text-teal-300">
                    {hud.checkpointsCleared}/{hud.totalCheckpoints}
                  </strong>
                </span>
              </div>
              {!hud.arrestToPrison && (
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    data-testid="btn-wasted-restart"
                    onClick={blurBtn(onRestart)}
                    className="cursor-pointer rounded-lg bg-[#ef233c] px-6 py-2.5 font-display text-sm font-bold text-white hover:bg-[#dc1d34]"
                  >
                    Yeniden Başlat
                  </button>
                  <button
                    type="button"
                    onClick={blurBtn(onReturnTitle)}
                    className="cursor-pointer rounded-lg border border-white/20 bg-slate-900 px-5 py-2.5 font-display text-sm font-bold text-slate-300 hover:text-white"
                  >
                    Ana Menü
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
