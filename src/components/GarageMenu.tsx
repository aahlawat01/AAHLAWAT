import { useState } from 'react';
import {
  Camera,
  Car,
  Check,
  Compass,
  Download,
  FolderOpen,
  Map as MapIcon,
  Navigation,
  Paintbrush,
  RotateCcw,
  Sliders,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { CLASSIC_LEVELS, LEVELS, type LevelDef } from '../game/levels';
import { PAINT_SWATCHES, VEHICLES } from '../game/vehicles';
import {
  ACCENT_SWATCHES,
  LIVERY_PRESETS,
  NUMBER_PLATE_OPTIONS,
  NUMBER_SWATCHES,
  SPONSOR_STICKERS,
  STRIPE_OPTIONS,
} from '../game/livery';
import type {
  CameraMode,
  GameSettings,
  GarageViewAngle,
  HudSnapshot,
  LightingPreset,
  LiveryStripe,
  MenuTab,
  ShadowQuality,
  SponsorStickerId,
  TouchControlsMode,
  VehicleId,
} from '../game/types';

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

function difficultyColor(d: LevelDef['difficulty']): string {
  if (d === 'Easy') return 'text-[#6bd08b]';
  if (d === 'Medium') return 'text-[#e59a28]';
  if (d === 'Hard') return 'text-[#f0764a]';
  return 'text-[#f05050]';
}

interface SliderRowProps {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

function SliderRow({ label, valueLabel, min, max, step, value, onChange }: SliderRowProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#d4dcd0] font-medium">{label}</span>
        <span className="font-mono text-[#e59a28] tabular-nums">{valueLabel}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 rounded-lg appearance-none bg-white/15 accent-[#e59a28] cursor-pointer"
      />
    </div>
  );
}

interface StatBarProps {
  label: string;
  value: number; // 1..10
}

function StatBar({ label, value }: StatBarProps) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className="w-12 text-[#b8c4b5]">{label}</span>
      <div className="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden">
        <div className="h-full bg-[#e59a28]" style={{ width: `${value * 10}%` }} />
      </div>
      <span className="w-5 text-right font-mono text-[#dce3d6] tabular-nums">{value}</span>
    </div>
  );
}

export interface GarageMenuProps {
  hud: HudSnapshot;
  onClose: () => void;
  onTab: (tab: MenuTab) => void;
  onSelectLevel: (id: number) => void;
  onSelectVehicle: (id: VehicleId) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onResetSettings: () => void;
  onSetCameraMode: (mode: CameraMode) => void;
  onToggleHeadlights: () => void;
  onToggleMute: () => void;
  onOpenGlbPicker: () => void;
  onLoadSavedMap: () => void;
  onUnloadCustomMap: () => void;
  onRemoveSavedMap: () => void;
  onExportGlb: () => void;
  onGarageViewAngle: (angle: GarageViewAngle) => void;
  onTeleportZone: (levelId: number) => void;
}

export function GarageMenu({
  hud,
  onClose,
  onTab,
  onSelectLevel,
  onSelectVehicle,
  onUpdateSettings,
  onResetSettings,
  onSetCameraMode,
  onToggleHeadlights,
  onToggleMute,
  onOpenGlbPicker,
  onLoadSavedMap,
  onUnloadCustomMap,
  onRemoveSavedMap,
  onExportGlb,
  onGarageViewAngle,
  onTeleportZone,
}: GarageMenuProps) {
  const [garageSubTab, setGarageSubTab] = useState<'vehicles' | 'livery'>('vehicles');
  const [viewAngle, setViewAngle] = useState<GarageViewAngle>('auto');
  const s = hud.settings;

  const selectViewAngle = (angle: GarageViewAngle) => {
    setViewAngle(angle);
    onGarageViewAngle(angle);
  };

  const toggleSticker = (id: SponsorStickerId) => {
    const exists = s.sponsorStickers.includes(id);
    const next = exists
      ? s.sponsorStickers.filter((item) => item !== id)
      : [...s.sponsorStickers, id];
    onUpdateSettings({ sponsorStickers: next });
  };

  const activeDecalCount =
    (s.liveryStripe !== 'none' ? 1 : 0) +
    (s.numberPlateStyle !== 'none' ? 1 : 0) +
    s.sponsorStickers.length;

  const tabs: Array<{ id: MenuTab; label: string; Icon: typeof MapIcon }> = [
    { id: 'levels', label: `Maps (${LEVELS.length})`, Icon: MapIcon },
    { id: 'garage', label: `Cars (${VEHICLES.length})`, Icon: Car },
    { id: 'tuning', label: 'Tuning', Icon: Wrench },
    { id: 'world', label: 'World', Icon: Sun },
    { id: 'settings', label: 'Settings', Icon: Sliders },
  ];

  // When browsing the Cars tab, anchor the panel to the right so the player can admire their live 3D rig spinning on the left!
  const isGaragePreview = hud.menuTab === 'garage';

  return (
    <div
      className={`fixed inset-0 z-40 flex p-3 md:p-6 ${
        isGaragePreview ? 'justify-end items-stretch bg-black/20 pointer-events-none' : 'items-center justify-center bg-black/60'
      }`}
    >
      <div
        className={`hud-panel pointer-events-auto rounded-lg flex flex-col overflow-hidden border border-white/15 ${
          isGaragePreview ? 'w-full max-w-md h-full max-h-[92vh] my-auto' : 'w-full max-w-3xl max-h-[88vh]'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
          <div>
            <h2 className="font-display font-bold text-2xl tracking-wide text-[#f4f7f0] leading-none">
              Garage &amp; Setup
            </h2>
            <p className="mt-1 text-[11px] font-mono text-[#aeb8ab]">
              {hud.customMapName ? `Custom: ${hud.customMapName}` : `Trail ${hud.levelCode}: ${hud.levelName}`} · {hud.vehicleName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Menu"
            className="hud-btn w-9 h-9 rounded-md flex items-center justify-center text-[#e9efe4] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-3 py-2 border-b border-white/10 overflow-x-auto shrink-0">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onTab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                hud.menuTab === id
                  ? 'bg-[#e59a28] text-[#161914] font-semibold'
                  : 'bg-white/5 text-[#d4dcd0] hover:bg-white/12'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* -------- TAB 1: MAPS & FREE ROAM -------- */}
          {hud.menuTab === 'levels' && (
            <div className="space-y-3">
              {/* Instant Fast Travel when exploring Free Roam */}
              {hud.isFreeRoam && (
                <div className="rounded-md p-3 bg-black/30 border border-[#e59a28]/40 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#e59a28] flex items-center gap-1.5">
                      <Navigation className="w-3.5 h-3.5" />
                      Fast Travel — Jump to Biome
                    </span>
                    <span className="font-mono text-[10px] text-[#cfd7c9] tabular-nums">
                      {hud.freeRoamZonesVisited.length}/{hud.freeRoamZonesTotal} Discovered
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onTeleportZone(-1)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                        hud.freeRoamZoneName === 'Central Hub'
                          ? 'bg-[#e59a28] text-[#161914] font-semibold'
                          : 'bg-white/10 text-[#eef2ea] hover:bg-white/15'
                      }`}
                    >
                      Central Hub
                    </button>
                    {CLASSIC_LEVELS.map((z) => {
                      const visited = hud.freeRoamZonesVisited.includes(z.id);
                      const activeZone = hud.freeRoamZoneName === z.name;
                      return (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => onTeleportZone(z.id)}
                          className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                            activeZone
                              ? 'bg-[#e59a28] text-[#161914] font-semibold'
                              : 'bg-white/10 text-[#dce3d6] hover:bg-white/15'
                          }`}
                        >
                          <span className="font-mono text-[10px] opacity-80">{z.code}</span>
                          <span className="truncate max-w-[115px]">{z.name.split(' ')[0]}</span>
                          {visited && <Check className="w-3 h-3 text-[#6bd08b] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[...LEVELS]
                  .sort((a, b) => (b.isFreeRoam ? 1 : 0) - (a.isFreeRoam ? 1 : 0))
                  .map((lvl) => {
                    const isActive = !hud.customMapName && hud.levelId === lvl.id;
                    const best = hud.bestTimes[lvl.id];

                    if (lvl.isFreeRoam) {
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => onSelectLevel(lvl.id)}
                          className={`sm:col-span-2 text-left rounded-md p-3.5 transition-colors cursor-pointer border ${
                            isActive
                              ? 'bg-[#e59a28]/20 border-[#e59a28]'
                              : 'bg-white/7 border-[#e59a28]/40 hover:bg-[#e59a28]/12'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Compass className="w-4 h-4 text-[#e59a28] shrink-0" />
                              <span className="font-mono text-xs font-bold text-[#e59a28]">{lvl.code}</span>
                              <span className="font-display font-bold text-xl text-[#f2f5ee] truncate leading-none">
                                {lvl.name}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-[#e59a28]/25 text-[#e59a28] shrink-0">
                              Open World · 1.1 km
                            </span>
                          </div>
                          <p className="mt-1.5 text-[11px] text-[#d4dcd0] leading-snug">
                            {lvl.description}
                          </p>
                          <div className="mt-2.5 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-0.5 flex-wrap">
                              {CLASSIC_LEVELS.map((z) => (
                                <span
                                  key={z.id}
                                  title={z.name}
                                  className="w-4 h-2.5 rounded-[2px] border border-black/35"
                                  style={{ backgroundColor: z.palette.grass }}
                                />
                              ))}
                            </div>
                            <span className="font-mono text-[10px] text-[#e59a28] tabular-nums whitespace-nowrap">
                              {isActive
                                ? `${hud.freeRoamZonesVisited.length}/${hud.freeRoamZonesTotal} Zones Visited`
                                : '10 Biomes + Hub'}
                            </span>
                          </div>
                        </button>
                      );
                    }

                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => onSelectLevel(lvl.id)}
                        className={`text-left rounded-md p-3 transition-colors cursor-pointer border ${
                          isActive
                            ? 'bg-[#e59a28]/18 border-[#e59a28]'
                            : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-xs font-bold text-[#e59a28]">{lvl.code}</span>
                            <span className="font-display font-bold text-lg text-[#f2f5ee] truncate leading-none">
                              {lvl.name}
                            </span>
                          </div>
                          <span className={`text-[10px] font-mono font-semibold uppercase shrink-0 ${difficultyColor(lvl.difficulty)}`}>
                            {lvl.difficulty}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-[#b8c4b5]">
                          <span>{lvl.region}</span>
                          <span>·</span>
                          <span className="capitalize">{lvl.lighting}</span>
                        </div>
                        <p className="mt-1.5 text-[11px] text-[#cfd7c9] leading-snug line-clamp-2">
                          {lvl.description}
                        </p>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          {/* Biome Color Strip */}
                          <div className="flex items-center gap-0.5">
                            {[lvl.palette.grass, lvl.palette.dirt, lvl.palette.mud, lvl.palette.rock, lvl.palette.waterColor].map((hex, i) => (
                              <span
                                key={i}
                                className="w-3.5 h-2 rounded-[2px] border border-black/30"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <span className="font-mono text-[10px] text-[#c5cfc0] tabular-nums">
                            {best !== undefined ? `Best ${formatTime(best)}` : `Par ${formatTime(lvl.parTimeSec)}`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          {/* -------- TAB 2: VEHICLES + LIVERY & DECALS SUB-MENU -------- */}
          {hud.menuTab === 'garage' && (
            <div className="space-y-4">
              {/* Sub-Menu Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-md bg-black/30 border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setGarageSubTab('vehicles');
                    selectViewAngle('auto');
                  }}
                  className={`py-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    garageSubTab === 'vehicles'
                      ? 'bg-[#e59a28] text-[#161914]'
                      : 'text-[#d4dcd0] hover:bg-white/10'
                  }`}
                >
                  <Car className="w-3.5 h-3.5" />
                  Vehicles &amp; Build
                </button>
                <button
                  type="button"
                  onClick={() => setGarageSubTab('livery')}
                  className={`py-1.5 px-2 rounded text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    garageSubTab === 'livery'
                      ? 'bg-[#e59a28] text-[#161914]'
                      : 'text-[#d4dcd0] hover:bg-white/10'
                  }`}
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  Livery &amp; Decals
                  {activeDecalCount > 0 && (
                    <span
                      className={`ml-0.5 px-1.5 rounded-full text-[10px] font-mono tabular-nums ${
                        garageSubTab === 'livery'
                          ? 'bg-black/20 text-[#161914]'
                          : 'bg-[#e59a28]/25 text-[#e59a28]'
                      }`}
                    >
                      {activeDecalCount}
                    </span>
                  )}
                </button>
              </div>

              {garageSubTab === 'vehicles' ? (
                <>
                  <div className="space-y-2">
                    {VEHICLES.map((v) => {
                      const active = hud.vehicleId === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => onSelectVehicle(v.id)}
                          className={`w-full text-left rounded-md p-3 transition-colors cursor-pointer border ${
                            active ? 'bg-[#e59a28]/18 border-[#e59a28]' : 'bg-white/5 border-white/10 hover:bg-white/10'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-display font-bold text-lg text-[#f2f5ee] leading-none">{v.name}</span>
                            <span className="text-[10px] font-mono text-[#e59a28]">{v.category}</span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#c5cfc0] leading-snug">{v.tagline}</p>
                          <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                            <StatBar label="Power" value={v.stats.power} />
                            <StatBar label="Grip" value={v.stats.grip} />
                            <StatBar label="Flex" value={v.stats.flex} />
                            <StatBar label="Speed" value={v.stats.speed} />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Paint Color Swatches */}
                  <div className="pt-3 border-t border-white/10 space-y-2">
                    <div className="text-xs font-medium text-[#d4dcd0]">Paint Color</div>
                    <div className="flex flex-wrap gap-2">
                      {PAINT_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.name}
                          onClick={() => onUpdateSettings({ paintColor: sw.hex })}
                          className={`w-7 h-7 rounded-md cursor-pointer border-2 transition-transform ${
                            s.paintColor.toLowerCase() === sw.hex.toLowerCase()
                              ? 'border-[#e59a28] scale-110'
                              : 'border-white/25 hover:scale-105'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                      <label className="w-7 h-7 rounded-md overflow-hidden cursor-pointer border border-white/25 relative" title="Custom color">
                        <input
                          type="color"
                          value={s.paintColor}
                          onChange={(e) => onUpdateSettings({ paintColor: e.target.value })}
                          className="absolute inset-0 w-10 h-10 -left-1 -top-1 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Quick Build Sliders */}
                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <SliderRow
                      label="Tire Size"
                      valueLabel={`${Math.round(s.tireScale * 100)}%`}
                      min={0.85}
                      max={1.35}
                      step={0.05}
                      value={s.tireScale}
                      onChange={(v) => onUpdateSettings({ tireScale: v })}
                    />
                    <SliderRow
                      label="Suspension Lift"
                      valueLabel={`${s.liftOffset >= 0 ? '+' : ''}${Math.round(s.liftOffset * 100)} cm`}
                      min={-0.1}
                      max={0.28}
                      step={0.02}
                      value={s.liftOffset}
                      onChange={(v) => onUpdateSettings({ liftOffset: v })}
                    />
                  </div>
                </>
              ) : (
                /* -------- LIVERY & DECALS SUB-MENU -------- */
                <div className="space-y-4">
                  {/* Inspect Camera Angle */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#b8c4b5] flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-[#e59a28]" /> View
                    </span>
                    <div className="flex gap-1">
                      {(['auto', 'side', 'hood', 'rear'] as GarageViewAngle[]).map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => selectViewAngle(a)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                            viewAngle === a
                              ? 'bg-[#e59a28] text-[#161914] font-semibold'
                              : 'bg-white/10 text-[#d4dcd0] hover:bg-white/15'
                          }`}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Motorsport Livery Presets */}
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <div className="text-xs font-medium text-[#d4dcd0]">Quick Presets</div>
                    <div className="flex flex-wrap gap-1.5">
                      {LIVERY_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onUpdateSettings({ ...preset.config })}
                          className="hud-btn px-2.5 py-1.5 rounded text-[11px] font-medium text-[#eef2ea] cursor-pointer hover:text-[#e59a28]"
                        >
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Racing Stripes */}
                  <div className="pt-3 border-t border-white/10 space-y-2">
                    <div className="text-xs font-medium text-[#d4dcd0]">Racing Stripes</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {STRIPE_OPTIONS.map((opt) => {
                        const active = s.liveryStripe === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onUpdateSettings({ liveryStripe: opt.id })}
                            className={`text-left rounded-md p-2 border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#e59a28]/18 border-[#e59a28]'
                                : 'bg-white/5 border-white/10 hover:bg-white/10'
                            }`}
                          >
                            <StripePreview id={opt.id} paint={s.paintColor} accent={s.stripeColor} />
                            <div className="mt-1.5 text-xs font-semibold text-[#f2f5ee] leading-tight">
                              {opt.label}
                            </div>
                            <div className="text-[10px] text-[#aeb8ab] leading-tight">{opt.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Stripe Accent & Base Paint Swatches */}
                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-[#d4dcd0]">Stripe / Accent Color</div>
                      <div className="flex flex-wrap gap-1.5">
                        {ACCENT_SWATCHES.map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            title={sw.name}
                            onClick={() => onUpdateSettings({ stripeColor: sw.hex })}
                            className={`w-6 h-6 rounded cursor-pointer border-2 transition-transform ${
                              s.stripeColor.toLowerCase() === sw.hex.toLowerCase()
                                ? 'border-[#e59a28] scale-110'
                                : 'border-white/25 hover:scale-105'
                            }`}
                            style={{ backgroundColor: sw.hex }}
                          />
                        ))}
                        <label
                          className="w-6 h-6 rounded overflow-hidden cursor-pointer border border-white/25 relative"
                          title="Custom stripe color"
                        >
                          <input
                            type="color"
                            value={s.stripeColor}
                            onChange={(e) => onUpdateSettings({ stripeColor: e.target.value })}
                            className="absolute inset-0 w-9 h-9 -left-1 -top-1 cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-[#d4dcd0]">Base Body Paint</div>
                      <div className="flex flex-wrap gap-1.5">
                        {PAINT_SWATCHES.map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            title={sw.name}
                            onClick={() => onUpdateSettings({ paintColor: sw.hex })}
                            className={`w-6 h-6 rounded cursor-pointer border-2 transition-transform ${
                              s.paintColor.toLowerCase() === sw.hex.toLowerCase()
                                ? 'border-[#e59a28] scale-110'
                                : 'border-white/25 hover:scale-105'
                            }`}
                            style={{ backgroundColor: sw.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Race Number & Plate */}
                  <div className="pt-3 border-t border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#d4dcd0]">Race Number</span>
                      <input
                        type="text"
                        maxLength={3}
                        value={s.raceNumber}
                        placeholder="47"
                        onChange={(e) => {
                          const cleaned = e.target.value.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(0, 3);
                          onUpdateSettings({
                            raceNumber: cleaned,
                            ...(s.numberPlateStyle === 'none' && cleaned.length > 0
                              ? { numberPlateStyle: 'circle' }
                              : {}),
                          });
                        }}
                        className="w-16 px-2 py-1 rounded bg-black/40 border border-white/20 text-center font-mono font-bold text-sm text-[#e59a28] focus:outline-none focus:border-[#e59a28]"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {NUMBER_PLATE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ numberPlateStyle: opt.id })}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                            s.numberPlateStyle === opt.id
                              ? 'bg-[#e59a28] text-[#161914] font-semibold'
                              : 'bg-white/10 text-[#dce3d6] hover:bg-white/15'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-[#aeb8ab] mr-1">Ink:</span>
                      {NUMBER_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.name}
                          onClick={() => onUpdateSettings({ numberColor: sw.hex })}
                          className={`w-5 h-5 rounded-sm cursor-pointer border-2 ${
                            s.numberColor.toLowerCase() === sw.hex.toLowerCase()
                              ? 'border-[#e59a28] scale-110'
                              : 'border-white/25'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Sponsor Stickers */}
                  <div className="pt-3 border-t border-white/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#d4dcd0]">Sponsor Stickers</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({ sponsorStickers: SPONSOR_STICKERS.map((st) => st.id) })
                          }
                          className="text-[10px] font-mono text-[#e59a28] hover:underline cursor-pointer"
                        >
                          All On
                        </button>
                        <span className="text-white/20">·</span>
                        <button
                          type="button"
                          onClick={() => onUpdateSettings({ sponsorStickers: [] })}
                          className="text-[10px] font-mono text-[#aeb8ab] hover:text-[#eef2ea] cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SPONSOR_STICKERS.map((st) => {
                        const enabled = s.sponsorStickers.includes(st.id);
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => toggleSticker(st.id)}
                            className={`text-left rounded-md p-2 border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                              enabled
                                ? 'bg-[#e59a28]/16 border-[#e59a28]'
                                : 'bg-white/5 border-white/10 hover:bg-white/10'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-xs shrink-0 border border-black/30"
                                  style={{ backgroundColor: st.accent }}
                                />
                                <span className="font-display font-bold text-sm tracking-wide text-[#f2f5ee] truncate leading-none">
                                  {st.name}
                                </span>
                              </div>
                              <div className="mt-1 text-[10px] text-[#aeb8ab] truncate">{st.slot}</div>
                            </div>
                            <span
                              className={`w-4 h-4 rounded-sm flex items-center justify-center shrink-0 border ${
                                enabled
                                  ? 'bg-[#e59a28] border-[#e59a28] text-[#161914]'
                                  : 'border-white/25 bg-black/25'
                              }`}
                            >
                              {enabled && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* -------- TAB 3: PHYSICS & TUNING -------- */}
          {hud.menuTab === 'tuning' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: 'Stock',
                    patch: { enginePower: 1.0, suspensionStiffness: 1.0, mudGrip: 1.0, mudDepthScale: 1.0, gravityScale: 1.0, tireScale: 1.0, liftOffset: 0 },
                  },
                  {
                    label: 'Mud Beast',
                    patch: { enginePower: 1.45, suspensionStiffness: 0.9, mudGrip: 1.4, mudDepthScale: 1.25, tireScale: 1.25, liftOffset: 0.18 },
                  },
                  {
                    label: 'Baja Ripper',
                    patch: { enginePower: 1.6, suspensionStiffness: 0.85, mudGrip: 1.1, gravityScale: 1.0, tireScale: 1.05, liftOffset: 0.08 },
                  },
                  {
                    label: 'Moon Gravity',
                    patch: { gravityScale: 0.62, suspensionStiffness: 0.8, enginePower: 1.2 },
                  },
                  {
                    label: 'Hardcore Bog',
                    patch: { enginePower: 0.85, mudGrip: 0.72, mudDepthScale: 1.45, gravityScale: 1.08 },
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdateSettings(preset.patch)}
                    className="hud-btn px-2.5 py-1.5 rounded text-xs font-medium text-[#eef2ea] cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                <SliderRow
                  label="Engine Power"
                  valueLabel={`${Math.round(s.enginePower * 100)}%`}
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  value={s.enginePower}
                  onChange={(v) => onUpdateSettings({ enginePower: v })}
                />
                <SliderRow
                  label="Mud & Tire Grip"
                  valueLabel={`${Math.round(s.mudGrip * 100)}%`}
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  value={s.mudGrip}
                  onChange={(v) => onUpdateSettings({ mudGrip: v })}
                />
                <SliderRow
                  label="Suspension Stiffness"
                  valueLabel={`${Math.round(s.suspensionStiffness * 100)}%`}
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  value={s.suspensionStiffness}
                  onChange={(v) => onUpdateSettings({ suspensionStiffness: v })}
                />
                <SliderRow
                  label="Bog Mud Depth"
                  valueLabel={`${Math.round(s.mudDepthScale * 100)}%`}
                  min={0.4}
                  max={1.5}
                  step={0.05}
                  value={s.mudDepthScale}
                  onChange={(v) => onUpdateSettings({ mudDepthScale: v })}
                />
                <SliderRow
                  label="Gravity"
                  valueLabel={`${Math.round(s.gravityScale * 100)}%`}
                  min={0.55}
                  max={1.45}
                  step={0.05}
                  value={s.gravityScale}
                  onChange={(v) => onUpdateSettings({ gravityScale: v })}
                />
              </div>
            </div>
          )}

          {/* -------- TAB 4: WORLD, LIGHTING & CUSTOM MAPS -------- */}
          {hud.menuTab === 'world' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#d4dcd0]">Time &amp; Weather Preset</div>
                <div className="flex flex-wrap gap-1.5">
                  {(['golden', 'noon', 'overcast', 'foggy', 'dusk'] as LightingPreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onUpdateSettings({ lightingPreset: p })}
                      className={`px-3 py-1.5 rounded text-xs font-medium capitalize cursor-pointer transition-colors ${
                        s.lightingPreset === p
                          ? 'bg-[#e59a28] text-[#171b16] font-semibold'
                          : 'bg-white/10 text-[#dce3d6] hover:bg-white/15'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                <SliderRow
                  label="Sun Direction"
                  valueLabel={`${s.sunAzimuthDeg}°`}
                  min={-180}
                  max={180}
                  step={5}
                  value={s.sunAzimuthDeg}
                  onChange={(v) => onUpdateSettings({ sunAzimuthDeg: v })}
                />
                <SliderRow
                  label="Fog Density"
                  valueLabel={`${Math.round(s.fogDensityScale * 100)}%`}
                  min={0}
                  max={2.0}
                  step={0.05}
                  value={s.fogDensityScale}
                  onChange={(v) => onUpdateSettings({ fogDensityScale: v })}
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                <span className="text-[#d4dcd0]">Headlights &amp; LED Lightbar</span>
                <button
                  type="button"
                  onClick={onToggleHeadlights}
                  className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                    hud.headlights ? 'bg-[#e59a28] text-[#171b16]' : 'bg-white/10 text-[#dce3d6]'
                  }`}
                >
                  {hud.headlights ? 'On' : 'Off'}
                </button>
              </div>

              {/* Custom GLB Maps & Blender Export */}
              <div className="pt-3 border-t border-white/10 space-y-2">
                <div className="text-xs font-medium text-[#d4dcd0]">Custom Blender Map (.glb)</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onOpenGlbPicker}
                    disabled={hud.customMapLoading}
                    className="hud-btn px-3 py-2 rounded-md text-xs font-medium text-[#eef2ea] flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#e59a28]" />
                    {hud.customMapLoading ? 'Loading...' : 'Load & Save Map (.glb)'}
                  </button>
                  {hud.savedMapName && !hud.customMapName && (
                    <button
                      type="button"
                      onClick={onLoadSavedMap}
                      className="hud-btn px-3 py-2 rounded-md text-xs font-medium text-[#e59a28] cursor-pointer"
                    >
                      Open Saved: {hud.savedMapName}
                    </button>
                  )}
                  {hud.customMapName && (
                    <button
                      type="button"
                      onClick={onUnloadCustomMap}
                      className="hud-btn px-3 py-2 rounded-md text-xs font-medium text-[#e59a28] cursor-pointer"
                    >
                      Back to Trail {hud.levelCode}
                    </button>
                  )}
                  {hud.savedMapName && (
                    <button
                      type="button"
                      onClick={onRemoveSavedMap}
                      className="hud-btn px-3 py-2 rounded-md text-xs font-medium text-[#d8cfc2] hover:text-[#f59e0b] cursor-pointer"
                    >
                      Remove Saved Map
                    </button>
                  )}
                </div>
                {hud.customMapError && <p className="text-[11px] text-[#f59e0b]">{hud.customMapError}</p>}

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onExportGlb}
                    className="hud-btn px-3 py-2 rounded-md text-xs font-medium text-[#eef2ea] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#e59a28]" />
                    Export {hud.vehicleName} for Blender (.glb)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* -------- TAB 5: GRAPHICS, CAMERA & CONTROLS -------- */}
          {hud.menuTab === 'settings' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#d4dcd0]">Shadow Map Quality</span>
                <div className="flex gap-1">
                  {([
                    ['off', 'Off'],
                    ['fast', 'Fast 1K'],
                    ['sharp', 'Sharp 2K'],
                    ['ultra', 'Ultra 4K'],
                  ] as Array<[ShadowQuality, string]>).map(([q, label]) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onUpdateSettings({ shadowQuality: q })}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                        s.shadowQuality === q ? 'bg-[#e59a28] text-[#171b16] font-semibold' : 'bg-white/10 text-[#dce3d6]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#d4dcd0]">Mud / Water / Dust Particles</span>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ particlesEnabled: !s.particlesEnabled })}
                  className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer ${
                    s.particlesEnabled ? 'bg-[#e59a28] text-[#171b16]' : 'bg-white/10 text-[#dce3d6]'
                  }`}
                >
                  {s.particlesEnabled ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#d4dcd0] flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-[#e59a28]" /> Camera View
                </span>
                <div className="flex gap-1">
                  {(['chase', 'cockpit', 'orbit'] as CameraMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onSetCameraMode(m)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${
                        hud.cameraMode === m ? 'bg-[#e59a28] text-[#171b16] font-semibold' : 'bg-white/10 text-[#dce3d6]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                <SliderRow
                  label="Render Resolution Scale"
                  valueLabel={`${Math.round(s.renderScale * 100)}%`}
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  value={s.renderScale}
                  onChange={(v) => onUpdateSettings({ renderScale: v })}
                />
                <SliderRow
                  label="Camera FOV"
                  valueLabel={`${Math.round(s.cameraFov)}°`}
                  min={45}
                  max={80}
                  step={1}
                  value={s.cameraFov}
                  onChange={(v) => onUpdateSettings({ cameraFov: v })}
                />
                <SliderRow
                  label="Chase Camera Distance"
                  valueLabel={`${s.chaseDistance.toFixed(1)}m`}
                  min={5.5}
                  max={12.5}
                  step={0.5}
                  value={s.chaseDistance}
                  onChange={(v) => onUpdateSettings({ chaseDistance: v })}
                />
                <SliderRow
                  label="Audio Volume"
                  valueLabel={hud.muted ? 'Muted' : `${Math.round(s.volume * 100)}%`}
                  min={0}
                  max={1}
                  step={0.05}
                  value={hud.muted ? 0 : s.volume}
                  onChange={(v) => {
                    if (hud.muted && v > 0) onToggleMute();
                    onUpdateSettings({ volume: v });
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
                <span className="text-[#d4dcd0]">Touch Controls</span>
                <div className="flex gap-1">
                  {(['auto', 'on', 'off'] as TouchControlsMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateSettings({ touchControlsMode: m })}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize cursor-pointer ${
                        s.touchControlsMode === m ? 'bg-[#e59a28] text-[#171b16] font-semibold' : 'bg-white/10 text-[#dce3d6]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex justify-end">
                <button
                  type="button"
                  onClick={onResetSettings}
                  className="hud-btn px-3 py-1.5 rounded text-xs font-medium text-[#e59a28] flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset All Defaults
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StripePreview({ id, paint, accent }: { id: LiveryStripe; paint: string; accent: string }) {
  return (
    <svg viewBox="0 0 96 26" className="w-full h-6 rounded-sm overflow-hidden border border-black/35">
      <rect width="96" height="26" fill={paint} />
      {id === 'racing_twin' && (
        <>
          <rect x="0" y="14" width="96" height="3" fill={accent} />
          <rect x="0" y="19" width="96" height="1.5" fill={accent} />
          <polygon points="14,0 18,0 12,26 8,26" fill={accent} />
          <polygon points="22,0 26,0 20,26 16,26" fill={accent} />
        </>
      )}
      {id === 'center_band' && (
        <>
          <rect x="0" y="11" width="96" height="7" fill={accent} />
          <rect x="0" y="8" width="96" height="1.5" fill={accent} opacity="0.7" />
          <rect x="76" y="11" width="4" height="3.5" fill="#111827" opacity="0.55" />
          <rect x="80" y="14.5" width="4" height="3.5" fill="#111827" opacity="0.55" />
          <rect x="84" y="11" width="4" height="3.5" fill="#111827" opacity="0.55" />
        </>
      )}
      {id === 'side_slash' && (
        <>
          <polygon points="18,22 52,4 96,2 96,10 56,12 30,22" fill={accent} />
          <polygon points="34,22 60,13 96,11 96,16 62,17 44,22" fill={accent} opacity="0.7" />
        </>
      )}
      {id === 'rally_stripe' && (
        <>
          <polygon points="0,7 58,7 78,1 96,1 96,5 80,5 60,11 0,11" fill={accent} />
          <polygon points="0,12 58,12 78,6 96,6 96,10 80,10 60,16 0,16" fill={accent} opacity="0.78" />
          <polygon points="0,17 58,17 78,11 96,11 96,15 80,15 60,21 0,21" fill={accent.toLowerCase() === '#f59e0b' ? '#ef4444' : '#f59e0b'} />
        </>
      )}
      {id === 'two_tone' && (
        <>
          <rect x="0" y="13" width="96" height="13" fill={accent} />
          <rect x="0" y="11" width="96" height="1.2" fill="#f8fafc" opacity="0.55" />
        </>
      )}
    </svg>
  );
}
