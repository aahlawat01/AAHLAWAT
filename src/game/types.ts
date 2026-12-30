export type GamePhase = 'title' | 'playing' | 'paused' | 'finished';

export type DriveMode = '2WD' | '4WD' | '4L';

export type CameraMode = 'chase' | 'cockpit' | 'orbit';

export type LightingPreset = 'golden' | 'noon' | 'overcast' | 'dusk' | 'foggy';

export type ShadowQuality = 'off' | 'fast' | 'sharp' | 'ultra';

export type SurfaceType = 'grass' | 'dirt' | 'mud' | 'water' | 'rock' | 'bridge';

export type VehicleId = 'pickup' | 'crawler' | 'bogger' | 'trophy' | 'expedition' | 'thar' | 'scorpio' | 'jeep';

export type MenuTab = 'levels' | 'garage' | 'tuning' | 'world' | 'settings';

export type TouchControlsMode = 'auto' | 'on' | 'off';

export type LiveryStripe =
  | 'none'
  | 'racing_twin'
  | 'center_band'
  | 'side_slash'
  | 'rally_stripe'
  | 'two_tone';

export type NumberPlateStyle = 'none' | 'circle' | 'shield' | 'square' | 'outline';

export type SponsorStickerId = 'apex' | 'mudco' | 'terragrip' | 'ironwinch' | 'summit' | 'baja';

export interface LiveryConfig {
  liveryStripe: LiveryStripe;
  stripeColor: string;
  raceNumber: string;
  numberPlateStyle: NumberPlateStyle;
  numberColor: string;
  sponsorStickers: SponsorStickerId[];
}

export type GarageViewAngle = 'auto' | 'side' | 'hood' | 'rear';

export interface GameSettings {
  levelId: number;
  vehicleId: VehicleId;
  paintColor: string;
  liveryStripe: LiveryStripe;
  stripeColor: string;
  raceNumber: string;
  numberPlateStyle: NumberPlateStyle;
  numberColor: string;
  sponsorStickers: SponsorStickerId[];
  tireScale: number; // 0.85..1.35
  liftOffset: number; // -0.10..0.28
  suspensionStiffness: number; // 0.6..1.6
  enginePower: number; // 0.6..1.8
  mudGrip: number; // 0.6..1.6
  mudDepthScale: number; // 0.4..1.5
  gravityScale: number; // 0.55..1.45
  lightingPreset: LightingPreset;
  sunAzimuthDeg: number; // -180..180
  fogDensityScale: number; // 0..2.0
  particlesEnabled: boolean;
  shadowQuality: ShadowQuality;
  renderScale: number; // 0.75..1.5
  cameraFov: number; // 45..80
  chaseDistance: number; // 5.5..12.5
  volume: number; // 0..1
  touchControlsMode: TouchControlsMode;
}

export const DEFAULT_SETTINGS: GameSettings = {
  levelId: 0,
  vehicleId: 'pickup',
  paintColor: '#d96b27',
  liveryStripe: 'none',
  stripeColor: '#f8fafc',
  raceNumber: '47',
  numberPlateStyle: 'none',
  numberColor: '#111827',
  sponsorStickers: [],
  tireScale: 1.0,
  liftOffset: 0.0,
  suspensionStiffness: 1.0,
  enginePower: 1.0,
  mudGrip: 1.0,
  mudDepthScale: 1.0,
  gravityScale: 1.0,
  lightingPreset: 'golden',
  sunAzimuthDeg: 28,
  fogDensityScale: 1.0,
  particlesEnabled: true,
  shadowQuality: 'fast',
  renderScale: 1.0,
  cameraFov: 58,
  chaseDistance: 7.8,
  volume: 0.85,
  touchControlsMode: 'auto',
};

export interface WheelHudState {
  name: 'FL' | 'FR' | 'RL' | 'RR';
  grounded: boolean;
  compression: number; // 0..1
  slip: number; // 0..1
  mudDepth: number; // 0..1
  sink: number; // meters
  surface: SurfaceType;
}

export interface HudSnapshot {
  phase: GamePhase;
  speedKmh: number;
  rpm: number; // 800..6500
  gear: number; // -1 = R, 0 = N, 1..5
  throttle: number;
  brake: number;
  handbrake: boolean;
  driveMode: DriveMode;
  diffLock: boolean;
  headlights: boolean;
  cameraMode: CameraMode;
  lightingPreset: LightingPreset;
  shadowQuality: ShadowQuality;
  muted: boolean;

  // Active level & vehicle metadata
  levelId: number;
  levelCode: string;
  levelName: string;
  levelRegion: string;
  levelDifficulty: 'Easy' | 'Medium' | 'Hard' | 'Extreme';
  bestTimes: Record<number, number>;
  vehicleId: VehicleId;
  vehicleName: string;
  settings: GameSettings;
  menuOpen: boolean;
  menuTab: MenuTab;

  // Winch
  winchAvailable: boolean;
  winchAttached: boolean;
  winchReeling: boolean;
  winchDistance: number;

  // Terrain & Vehicle Attitude
  surface: SurfaceType;
  mudDepth: number;
  mudCoverage: number; // 0..1 visual mud buildup on truck
  pitchDeg: number;
  rollDeg: number;
  stuckWarning: boolean;
  flippedWarning: boolean;
  passengerReaction: string; // brief flat callout on heavy jolts/bogs
  passengerSway: number; // 0..1 intensity

  // Wheels
  wheels: WheelHudState[];

  // Trail progress
  checkpointIndex: number; // 0..totalCheckpoints-1
  totalCheckpoints: number;
  nextGateDistance: number;
  sectionName: string;
  elapsedSec: number;
  bestTimeSec: number | null;
  winchUses: number;
  mudTimeSec: number;
  maxTiltDeg: number;
  trailProgress: number; // 0..1

  // Free Roam mega-map state
  isFreeRoam: boolean;
  freeRoamZoneName: string;
  freeRoamZonesVisited: number[];
  freeRoamZonesTotal: number;

  // Custom GLB Map state
  customMapName: string | null;
  savedMapName: string | null;
  customMapLoading: boolean;
  customMapError: string | null;
  elevationM: number;

  // WebGL health
  webglError: string | null;
  controlsVisible: boolean;
  showTouchControls: boolean;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  reelWinch: boolean;
}

export interface CheckpointDef {
  id: number;
  name: string;
  s: number; // normalized progress 0..1 along trail spline
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  width: number;
}

export interface WinchAnchor {
  id: number;
  x: number;
  y: number;
  z: number;
  kind: 'tree' | 'post';
}

export interface ColliderObstacle {
  x: number;
  z: number;
  radius: number;
  topY: number;
  kind: 'rock' | 'tree' | 'post';
}
