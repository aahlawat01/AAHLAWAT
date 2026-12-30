import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Car,
  ChevronDown,
  ChevronUp,
  Compass,
  Lightbulb,
  LightbulbOff,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MudlineEngine } from './game/engine';
import { FREE_ROAM_LEVEL_ID } from './game/levels';
import { DEFAULT_SETTINGS, type DriveMode, type HudSnapshot, type SurfaceType } from './game/types';
import { GarageMenu } from './components/GarageMenu';

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function surfaceLabel(surface: SurfaceType, mudDepth: number): string {
  if (surface === 'mud') return mudDepth > 0.6 ? 'Deep Mud' : 'Wet Mud';
  if (surface === 'water') return 'Creek Ford';
  if (surface === 'bridge') return 'Log Bridge';
  if (surface === 'rock') return 'Rocky Shelf';
  if (surface === 'dirt') return 'Packed Dirt';
  return 'Forest Bank';
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  speedKmh: 0,
  rpm: 860,
  gear: 1,
  throttle: 0,
  brake: 0,
  handbrake: false,
  driveMode: '4WD',
  diffLock: false,
  headlights: true,
  cameraMode: 'chase',
  lightingPreset: 'golden',
  shadowQuality: 'fast',
  muted: false,
  levelId: 0,
  levelCode: '01',
  levelName: 'Alder Valley Run',
  levelRegion: 'Pacific Northwest',
  levelDifficulty: 'Easy',
  bestTimes: {},
  vehicleId: 'pickup',
  vehicleName: 'Trail Pickup',
  settings: { ...DEFAULT_SETTINGS },
  menuOpen: false,
  menuTab: 'levels',
  winchAvailable: false,
  winchAttached: false,
  winchReeling: false,
  winchDistance: 0,
  surface: 'dirt',
  mudDepth: 0,
  mudCoverage: 0.04,
  pitchDeg: 0,
  rollDeg: 0,
  stuckWarning: false,
  flippedWarning: false,
  passengerReaction: '',
  passengerSway: 0,
  wheels: [
    { name: 'FL', grounded: true, compression: 0.4, slip: 0, mudDepth: 0, sink: 0, surface: 'dirt' },
    { name: 'FR', grounded: true, compression: 0.4, slip: 0, mudDepth: 0, sink: 0, surface: 'dirt' },
    { name: 'RL', grounded: true, compression: 0.4, slip: 0, mudDepth: 0, sink: 0, surface: 'dirt' },
    { name: 'RR', grounded: true, compression: 0.4, slip: 0, mudDepth: 0, sink: 0, surface: 'dirt' },
  ],
  checkpointIndex: 0,
  totalCheckpoints: 8,
  nextGateDistance: 42,
  sectionName: 'Shallow Wash',
  elapsedSec: 0,
  bestTimeSec: null,
  winchUses: 0,
  mudTimeSec: 0,
  maxTiltDeg: 0,
  trailProgress: 0,
  isFreeRoam: false,
  freeRoamZoneName: 'Central Hub',
  freeRoamZonesVisited: [],
  freeRoamZonesTotal: 10,
  customMapName: null,
  savedMapName: null,
  customMapLoading: false,
  customMapError: null,
  elevationM: 0,
  webglError: null,
  controlsVisible: true,
  showTouchControls: false,
};

function WheelSchematic({ wheels, diffLock, driveMode }: Pick<HudSnapshot, 'wheels' | 'diffLock' | 'driveMode'>) {
  const wheelColor = (w: HudSnapshot['wheels'][number]) => {
    if (!w.grounded) return '#6b7280';
    if (w.slip > 0.55) return '#e59a28';
    if (w.surface === 'mud') return '#9c6640';
    if (w.surface === 'water') return '#6ba3b2';
    return '#b8c7b4';
  };
  const is4wd = driveMode !== '2WD';

  return (
    <svg width="58" height="66" viewBox="0 0 58 66" className="shrink-0" aria-label="Drivetrain wheel slip diagram">
      <line x1="12" y1="18" x2="46" y2="18" stroke={is4wd ? (diffLock ? '#f59e0b' : '#94a398') : '#4b554e'} strokeWidth={diffLock ? '3' : '2'} />
      <line x1="12" y1="48" x2="46" y2="48" stroke={is4wd ? (diffLock ? '#f59e0b' : '#94a398') : '#4b554e'} strokeWidth={diffLock ? '3' : '2'} />
      <line x1="29" y1="18" x2="29" y2="48" stroke={is4wd ? '#cbd5cc' : '#555e58'} strokeWidth="2" />
      {diffLock && (
        <>
          <circle cx="29" cy="18" r="3.6" fill="#f59e0b" />
          <circle cx="29" cy="48" r="3.6" fill="#f59e0b" />
        </>
      )}
      {[
        { w: wheels[0], x: 5, y: 8 },
        { w: wheels[1], x: 43, y: 8 },
        { w: wheels[2], x: 5, y: 38 },
        { w: wheels[3], x: 43, y: 38 },
      ].map(({ w, x, y }) => (
        <g key={w.name}>
          <rect x={x} y={y} width="10" height="20" rx="2" fill={wheelColor(w)} stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
          <rect
            x={x + 2}
            y={y + 18 - Math.round(w.compression * 14)}
            width="6"
            height={Math.max(2, Math.round(w.compression * 14))}
            rx="1"
            fill="rgba(16,20,16,0.55)"
          />
        </g>
      ))}
    </svg>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MudlineEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [dockOpen, setDockOpen] = useState(true);
  const [draggingGlb, setDraggingGlb] = useState(false);

  const openGlbPicker = () => fileInputRef.current?.click();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void engineRef.current?.loadCustomMapFile(file);
    e.target.value = '';
  };

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new MudlineEngine(el, (snap) => setHud(snap));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const rpmPct = Math.min(100, Math.max(0, ((hud.rpm - 800) / 5700) * 100));
  const driveModes: DriveMode[] = ['2WD', '4WD', '4L'];

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#171d18] text-[#eef2ea]"
      onDragOver={(e) => {
        e.preventDefault();
        if (!draggingGlb) setDraggingGlb(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDraggingGlb(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingGlb(false);
        const file = e.dataTransfer.files?.[0];
        if (file && /\.(glb|gltf)$/i.test(file.name)) {
          void engineRef.current?.loadCustomMapFile(file);
        }
      }}
    >
      <input ref={fileInputRef} type="file" accept=".glb,.gltf" className="hidden" onChange={handleFileChange} />
      <div ref={mountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* Drag-and-Drop GLB Map Overlay */}
      {draggingGlb && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 pointer-events-none">
          <div className="hud-panel rounded-lg px-8 py-6 text-center border-2 border-dashed border-[#e59a28]">
            <div className="font-display text-3xl font-bold text-[#e59a28] tracking-wide">
              Drop .glb Map to Drive
            </div>
            <div className="mt-1 text-xs text-[#dce3d6]">
              Saves permanently in browser storage · raycasts the Terrain mesh
            </div>
          </div>
        </div>
      )}

      {hud.webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#171d18] p-6">
          <div className="hud-panel max-w-md rounded-lg p-6 text-center">
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#f59e0b]">Graphics Unavailable</h2>
            <p className="mt-2 text-sm text-[#cfd6ca]">{hud.webglError}</p>
          </div>
        </div>
      )}

      {/* ---------------- TITLE SCREEN OVERLAY ---------------- */}
      {hud.phase === 'title' && !hud.menuOpen && !hud.webglError && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-12">
          <div
            className="fixed inset-y-0 left-0 w-full md:w-[46%] pointer-events-none -z-10"
            style={{
              background:
                'linear-gradient(90deg, rgba(16,20,16,0.72) 0%, rgba(16,20,16,0.34) 58%, rgba(16,20,16,0) 100%)',
            }}
          />

          <div className="max-w-lg mt-4 md:mt-10 pointer-events-auto">
            <svg viewBox="0 0 380 86" className="w-[290px] md:w-[370px] h-auto drop-shadow-sm" aria-label="Mudline">
              <g fill="#e59a28">
                <polygon points="0,18 16,18 24,34 8,34" />
                <polygon points="0,42 16,42 24,58 8,58" />
                <polygon points="10,64 26,64 20,76 4,76" opacity="0.72" />
              </g>
              <text x="38" y="62" fill="#f2f4ee" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize="68" letterSpacing="3">
                MUDLINE
              </text>
              <rect x="38" y="72" width="222" height="3" fill="#e59a28" />
            </svg>

            <p className="mt-3 text-base md:text-lg text-[#e0e6db] font-medium max-w-sm leading-snug">
              10 backcountry trails, 5 custom 4x4 rigs, deep mud physics, and full live tuning.
            </p>
            <div className="mt-2 text-xs font-mono text-[#e59a28]">
              Trail {hud.levelCode}: {hud.levelName} · {hud.vehicleName}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="px-7 py-3 rounded-md bg-[#e59a28] hover:bg-[#f0a838] active:scale-[0.98] text-[#171b16] font-display font-bold text-xl tracking-wider transition-colors cursor-pointer whitespace-nowrap"
              >
                Start Trail
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.selectLevel(FREE_ROAM_LEVEL_ID, true)}
                className="hud-btn px-4 py-3 rounded-md text-sm font-semibold text-[#e59a28] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Compass className="w-4 h-4 text-[#e59a28]" />
                Free Roam
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.openMenu('levels')}
                className="hud-btn px-4 py-3 rounded-md text-sm font-medium text-[#eef2ea] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <MapIcon className="w-4 h-4 text-[#e59a28]" />
                Maps (11)
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.openMenu('garage')}
                className="hud-btn px-4 py-3 rounded-md text-sm font-medium text-[#eef2ea] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Car className="w-4 h-4 text-[#e59a28]" />
                Garage (5)
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.openMenu('settings')}
                className="hud-btn px-3.5 py-3 rounded-md text-sm font-medium text-[#eef2ea] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sliders className="w-4 h-4 text-[#e59a28]" />
                Menu
              </button>
            </div>
            {hud.bestTimeSec !== null && (
              <div className="mt-3 text-xs text-[#d6ddd0] font-mono tabular-nums">
                Trail {hud.levelCode} Best: {formatTime(hud.bestTimeSec)}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-4 text-xs md:text-sm text-[#e3e9de]/90">
            <span className="font-mono tracking-tight">
              WASD Drive · Space Brake · G 4WD/4L · L Diff Lock · E/F Winch · C Camera · Tab Garage &amp; Settings
            </span>
          </div>
        </div>
      )}

      {/* ---------------- ACTIVE PLAYING HUD ---------------- */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && !hud.menuOpen && (
        <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
          {/* TOP BAR */}
          <div className="flex items-start justify-between gap-4">
            <div className="hud-panel rounded-md px-3.5 py-2.5 min-w-[215px]">
              {hud.customMapName ? (
                <>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-display font-bold text-lg tracking-wide text-[#f3f6ef] truncate max-w-[160px] leading-none">
                      {hud.customMapName}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#e59a28] tabular-nums leading-none">
                      {hud.elevationM}m
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-[#cfd7c9] whitespace-nowrap">
                    <span className="font-medium text-[#eef2ea]">{hud.vehicleName}</span>
                    <span>·</span>
                    <span className={hud.surface === 'mud' ? 'text-[#e59a28]' : 'text-[#cfd7c9]'}>
                      {surfaceLabel(hud.surface, hud.mudDepth)}
                    </span>
                  </div>
                </>
              ) : hud.isFreeRoam ? (
                <>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-display font-bold text-xl tracking-wide text-[#f3f6ef] leading-none flex items-center gap-1.5">
                      <span className="text-[#e59a28]">FR</span>
                      FREE ROAM
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#e59a28] tabular-nums leading-none">
                      {hud.elevationM}m
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-[#cfd7c9] whitespace-nowrap">
                    <span className="font-medium text-[#eef2ea] truncate max-w-[140px]">
                      {hud.freeRoamZoneName}
                    </span>
                    <span>·</span>
                    <span className={hud.surface === 'mud' ? 'text-[#e59a28]' : 'text-[#cfd7c9]'}>
                      {surfaceLabel(hud.surface, hud.mudDepth)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1 flex-1 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#e59a28] transition-transform duration-200 origin-left"
                        style={{
                          transform: `scaleX(${Math.max(0.04, hud.freeRoamZonesVisited.length / Math.max(1, hud.freeRoamZonesTotal))})`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-[#e59a28] tabular-nums whitespace-nowrap">
                      {hud.freeRoamZonesVisited.length}/{hud.freeRoamZonesTotal} Zones
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-display font-bold text-xl tracking-wide text-[#f3f6ef] tabular-nums leading-none">
                      <span className="text-[#e59a28] mr-1.5">{hud.levelCode}</span>
                      {String(hud.checkpointIndex + 1).padStart(2, '0')}/{String(hud.totalCheckpoints).padStart(2, '0')}
                    </span>
                    <span className="font-mono text-sm font-semibold text-[#e59a28] tabular-nums leading-none">
                      {formatTime(hud.elapsedSec)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-[#cfd7c9] whitespace-nowrap">
                    <span className="font-medium text-[#eef2ea]">{hud.sectionName}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{hud.nextGateDistance}m</span>
                    <span>·</span>
                    <span className={hud.surface === 'mud' ? 'text-[#e59a28]' : 'text-[#cfd7c9]'}>
                      {surfaceLabel(hud.surface, hud.mudDepth)}
                    </span>
                  </div>
                  <div className="mt-2 h-1 w-full bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#e59a28] transition-transform duration-150 origin-left"
                      style={{ transform: `scaleX(${Math.max(0.02, hud.trailProgress)})` }}
                    />
                  </div>
                </>
              )}
            </div>

            <div className="hidden md:flex flex-col items-center gap-1 pt-1">
              {(hud.flippedWarning || hud.passengerReaction) && (
                <div className="hud-panel rounded-md px-3.5 py-1.5 text-sm font-medium text-[#f5ecd9] whitespace-nowrap">
                  {hud.flippedWarning ? 'Rig tipped over — press R to recover' : hud.passengerReaction}
                </div>
              )}
            </div>

            {/* Top-Right: Menu & Utility Actions */}
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => engineRef.current?.openMenu('garage')}
                title="Garage & Settings (Tab)"
                className="hud-btn h-9 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-semibold text-[#e59a28] cursor-pointer whitespace-nowrap"
              >
                <Sliders className="w-4 h-4" />
                <span className="hidden sm:inline">Menu</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.cycleLightingPreset()}
                title="Cycle Lighting"
                className="hud-btn h-9 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium text-[#e7ede2] cursor-pointer whitespace-nowrap"
              >
                <Sun className="w-4 h-4 text-[#e59a28]" />
                <span className="hidden lg:inline capitalize">{hud.lightingPreset}</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleHeadlights()}
                title="Headlights (H)"
                className="hud-btn w-9 h-9 rounded-md flex items-center justify-center text-[#e7ede2] cursor-pointer"
              >
                {hud.headlights ? <Lightbulb className="w-4 h-4 text-[#e59a28]" /> : <LightbulbOff className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.cycleCamera()}
                title="Camera View (C)"
                className="hud-btn h-9 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium text-[#e7ede2] cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                <span className="hidden lg:inline capitalize">{hud.cameraMode}</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.resetToCheckpoint()}
                title="Reset to Checkpoint (R)"
                className="hud-btn w-9 h-9 rounded-md flex items-center justify-center text-[#e7ede2] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                title="Mute Audio (M)"
                className="hud-btn w-9 h-9 rounded-md flex items-center justify-center text-[#e7ede2] cursor-pointer"
              >
                {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                title="Pause (Esc)"
                className="hud-btn w-9 h-9 rounded-md flex items-center justify-center text-[#e7ede2] cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* BOTTOM CLUSTER */}
          <div className="flex flex-col items-end gap-2">
            <div className="w-full flex items-end justify-between gap-3">
              <div className="pointer-events-auto flex flex-col items-start gap-1.5">
                <button
                  type="button"
                  onClick={() => setDockOpen((v) => !v)}
                  className="hud-btn rounded px-2 py-0.5 text-[11px] font-medium text-[#cfd7c9] flex items-center gap-1 cursor-pointer"
                >
                  {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                  {dockOpen ? 'Hide Drivetrain' : 'Drivetrain'}
                </button>
                {dockOpen && (
                  <div className="hud-panel rounded-md p-2.5 flex items-center gap-3">
                    <WheelSchematic wheels={hud.wheels} diffLock={hud.diffLock} driveMode={hud.driveMode} />
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-1">
                        {driveModes.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => engineRef.current?.setDriveMode(m)}
                            className={`px-2.5 py-1 rounded text-xs font-mono font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                              hud.driveMode === m ? 'bg-[#e59a28] text-[#171b16]' : 'bg-white/10 text-[#dce3d6] hover:bg-white/15'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => engineRef.current?.toggleDiffLock()}
                          className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                            hud.diffLock ? 'bg-[#d97706] text-[#161914] font-semibold' : 'bg-white/10 text-[#dce3d6] hover:bg-white/15'
                          }`}
                        >
                          Diff Lock {hud.diffLock ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() => engineRef.current?.toggleWinch()}
                          disabled={!hud.winchAvailable && !hud.winchAttached}
                          className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                            hud.winchAttached
                              ? 'bg-[#47a86a] text-[#111712] font-semibold cursor-pointer'
                              : hud.winchAvailable
                              ? 'bg-[#e59a28]/85 text-[#151914] font-semibold cursor-pointer hover:bg-[#e59a28]'
                              : 'bg-white/5 text-[#8c968b] cursor-not-allowed'
                          }`}
                        >
                          {hud.winchAttached
                            ? `Release (${Math.round(hud.winchDistance)}m)`
                            : hud.winchAvailable
                            ? `Winch E (${Math.round(hud.winchDistance)}m)`
                            : 'No Anchor'}
                        </button>
                        {hud.winchAttached && (
                          <button
                            type="button"
                            onPointerDown={() => engineRef.current?.setTouchInput({ reelWinch: true })}
                            onPointerUp={() => engineRef.current?.setTouchInput({ reelWinch: false })}
                            onPointerLeave={() => engineRef.current?.setTouchInput({ reelWinch: false })}
                            className="px-2.5 py-1 rounded text-xs font-semibold bg-[#e59a28] text-[#161914] cursor-pointer whitespace-nowrap"
                          >
                            Reel F
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="hud-panel rounded-md px-3.5 py-2.5 min-w-[168px]">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <div className="font-display font-bold text-4xl leading-none tabular-nums text-[#f4f7f0]">
                      {hud.speedKmh}
                    </div>
                    <div className="text-[10px] font-mono text-[#b8c2b3] mt-0.5 tracking-wider">KM/H</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-lg font-semibold leading-none text-[#e59a28] tabular-nums">
                      {hud.gear === -1 ? 'R' : hud.gear}
                    </div>
                    <div className="text-[10px] font-mono text-[#b8c2b3] mt-1 tabular-nums">{hud.rpm} RPM</div>
                  </div>
                </div>
                <div className="mt-2 h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full transition-transform duration-75 origin-left"
                    style={{
                      transform: `scaleX(${rpmPct / 100})`,
                      backgroundColor: rpmPct > 84 ? '#dc2626' : '#e59a28',
                    }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-[#c5cfc0] tabular-nums">
                  <span>Pitch {hud.pitchDeg > 0 ? `+${hud.pitchDeg}` : hud.pitchDeg}°</span>
                  <span>Roll {hud.rollDeg > 0 ? `+${hud.rollDeg}` : hud.rollDeg}°</span>
                </div>
              </div>
            </div>

            {hud.showTouchControls && (
              <div className="w-full flex items-center justify-between pt-1 pointer-events-auto">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onPointerDown={() => engineRef.current?.setTouchInput({ left: true })}
                    onPointerUp={() => engineRef.current?.setTouchInput({ left: false })}
                    onPointerLeave={() => engineRef.current?.setTouchInput({ left: false })}
                    className="hud-btn w-14 h-12 rounded-md font-display font-bold text-lg cursor-pointer"
                  >
                    L
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => engineRef.current?.setTouchInput({ right: true })}
                    onPointerUp={() => engineRef.current?.setTouchInput({ right: false })}
                    onPointerLeave={() => engineRef.current?.setTouchInput({ right: false })}
                    className="hud-btn w-14 h-12 rounded-md font-display font-bold text-lg cursor-pointer"
                  >
                    R
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onPointerDown={() => engineRef.current?.setTouchInput({ backward: true })}
                    onPointerUp={() => engineRef.current?.setTouchInput({ backward: false })}
                    onPointerLeave={() => engineRef.current?.setTouchInput({ backward: false })}
                    className="hud-btn px-4 h-12 rounded-md font-medium text-sm cursor-pointer"
                  >
                    Brake
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => engineRef.current?.setTouchInput({ forward: true })}
                    onPointerUp={() => engineRef.current?.setTouchInput({ forward: false })}
                    onPointerLeave={() => engineRef.current?.setTouchInput({ forward: false })}
                    className="px-5 h-12 rounded-md bg-[#e59a28] text-[#171b16] font-display font-bold text-lg cursor-pointer"
                  >
                    Gas
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- PAUSE MODAL ---------------- */}
      {hud.phase === 'paused' && !hud.menuOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-6">
          <div className="hud-panel rounded-lg w-full max-w-sm p-6">
            <h2 className="font-display font-bold text-3xl tracking-wide text-[#f2f5ee]">Paused</h2>
            <p className="mt-1 text-xs font-mono text-[#c5cfc0]">
              Trail {hud.levelCode}: {hud.levelName} · {hud.vehicleName}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="w-full py-2.5 rounded-md bg-[#e59a28] hover:bg-[#f0a838] text-[#171b16] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                Resume
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.openMenu('levels')}
                className="hud-btn w-full py-2.5 rounded-md text-sm font-medium text-[#e59a28] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sliders className="w-4 h-4" />
                Garage, Levels &amp; Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  engineRef.current?.resetToCheckpoint();
                  engineRef.current?.togglePause();
                }}
                className="hud-btn w-full py-2.5 rounded-md text-sm font-medium text-[#e9efe4] cursor-pointer"
              >
                Reset to Checkpoint
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.restartTrail()}
                className="hud-btn w-full py-2.5 rounded-md text-sm font-medium text-[#e9efe4] cursor-pointer"
              >
                Restart Trail
              </button>
            </div>
            <div className="mt-4 pt-3 border-t border-white/10 text-[11px] font-mono text-[#c2ccc0] leading-relaxed">
              WASD Drive · Space Brake · G 2WD/4WD/4L · L Diff Lock · E/F Winch · C Camera · H Lights · Tab Menu · Drag to look
            </div>
          </div>
        </div>
      )}

      {/* ---------------- SUMMIT VICTORY MODAL ---------------- */}
      {hud.phase === 'finished' && !hud.menuOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-6">
          <div className="hud-panel rounded-lg w-full max-w-md p-6">
            <div className="text-xs font-mono text-[#e59a28] uppercase tracking-wider">
              Trail {hud.levelCode} Complete
            </div>
            <h2 className="font-display font-bold text-4xl tracking-wide text-[#f2f5ee]">
              {hud.levelName}
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3 text-sm font-mono tabular-nums border-y border-white/10 py-4">
              <div>
                <div className="text-[11px] text-[#aeb8ab]">Total Time</div>
                <div className="text-xl font-semibold text-[#f3f6ef]">{formatTime(hud.elapsedSec)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#aeb8ab]">Best Time</div>
                <div className="text-xl font-semibold text-[#e59a28]">
                  {hud.bestTimeSec !== null ? formatTime(hud.bestTimeSec) : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#aeb8ab]">Time in Mud</div>
                <div className="text-base font-medium text-[#eef2ea]">{Math.round(hud.mudTimeSec)}s</div>
              </div>
              <div>
                <div className="text-[11px] text-[#aeb8ab]">Winch Pulls</div>
                <div className="text-base font-medium text-[#eef2ea]">{hud.winchUses}</div>
              </div>
            </div>
            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.nextLevel()}
                className="flex-1 py-2.5 rounded-md bg-[#e59a28] hover:bg-[#f0a838] text-[#171b16] font-display font-bold text-lg tracking-wider cursor-pointer"
              >
                Next Trail
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.restartTrail()}
                className="hud-btn px-4 py-2.5 rounded-md text-sm font-medium text-[#eef2ea] cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.openMenu('levels')}
                className="hud-btn px-4 py-2.5 rounded-md text-sm font-medium text-[#e59a28] cursor-pointer"
              >
                Levels
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------- UNIFIED GARAGE & SETTINGS MENU ---------------- */}
      {hud.menuOpen && (
        <GarageMenu
          hud={hud}
          onClose={() => engineRef.current?.closeMenu()}
          onTab={(tab) => engineRef.current?.setMenuTab(tab)}
          onSelectLevel={(id) => engineRef.current?.selectLevel(id, true)}
          onSelectVehicle={(id) => engineRef.current?.selectVehicle(id)}
          onUpdateSettings={(partial) => engineRef.current?.updateSettings(partial)}
          onResetSettings={() => engineRef.current?.resetSettings()}
          onSetCameraMode={(mode) => engineRef.current?.setCameraMode(mode)}
          onToggleHeadlights={() => engineRef.current?.toggleHeadlights()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onOpenGlbPicker={openGlbPicker}
          onLoadSavedMap={() => void engineRef.current?.loadSavedMap()}
          onUnloadCustomMap={() => engineRef.current?.unloadCustomMap()}
          onRemoveSavedMap={() => void engineRef.current?.removeSavedMap()}
          onExportGlb={() => engineRef.current?.exportVehicleGlb()}
          onGarageViewAngle={(angle) => engineRef.current?.setGarageViewAngle(angle)}
          onTeleportZone={(zoneId) => engineRef.current?.teleportToZone(zoneId)}
        />
      )}
    </div>
  );
}
