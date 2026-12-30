import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  DEFAULT_SETTINGS,
  type CameraMode,
  type GamePhase,
  type GameSettings,
  type GarageViewAngle,
  type HudSnapshot,
  type InputState,
  type LightingPreset,
  type LiveryConfig,
  type MenuTab,
  type ShadowQuality,
  type VehicleId,
} from './types';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { OffroadTerrain } from './terrain';
import { createVehicleRig, updateSuspensionVisuals, type VehicleRig } from './vehicle';
import { OffroadPhysics } from './physics';
import { buildWorld, type WorldHandles } from './world';
import { OffroadAudio } from './audio';
import { loadCustomGlbFromBuffer, type LoadedCustomMap } from './customMap';
import { OffroadParticleSystem } from './particles';
import {
  deleteSavedCustomMap,
  getPreferredMapMode,
  loadSavedCustomMap,
  saveCustomMapPermanently,
  setPreferredMapMode,
} from './mapStorage';
import { CLASSIC_LEVELS, FREE_ROAM_LEVEL_ID, getLevelById } from './levels';
import { getVehicleSpec } from './vehicles';

const BEST_TIMES_KEY = 'mudline_best_times_v2';
const SETTINGS_KEY = 'mudline_settings_v2';

// Module-scope scratch math objects (zero GC in render loop)
const _camGoal = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _camLookSmooth = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _invQ = new THREE.Quaternion();
const _fairleadWorld = new THREE.Vector3();
const _exhaustWorld = new THREE.Vector3();
const _shadowN = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      sponsorStickers: Array.isArray(parsed.sponsorStickers)
        ? parsed.sponsorStickers
        : [...DEFAULT_SETTINGS.sponsorStickers],
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function loadBestTimes(): Record<number, number> {
  try {
    const raw = localStorage.getItem(BEST_TIMES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    const out: Record<number, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const id = Number(k);
      if (Number.isFinite(id) && Number.isFinite(v) && v > 4) out[id] = v;
    }
    return out;
  } catch {
    return {};
  }
}

export class MudlineEngine {
  private readonly mount: HTMLElement;
  private readonly onHud: (snap: HudSnapshot) => void;
  private readonly isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private textures: ProceduralTextureSet;
  private terrain: OffroadTerrain;
  private world: WorldHandles;
  private particles: OffroadParticleSystem;
  private rig: VehicleRig;
  private physics: OffroadPhysics;
  private audio: OffroadAudio;

  private settings: GameSettings;
  private bestTimes: Record<number, number>;

  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private menuOpen = false;
  private menuTab: MenuTab = 'levels';
  private garageViewAngle: GarageViewAngle = 'auto';
  private shadowFrustumHalf = 22;
  private baseFogDensity = 0.0074;
  private sunElevation = 22;
  private sunDist = 42;
  private sunOffset = new THREE.Vector3(34, 22, 20);
  private headlightsOn = true;
  private checkpointIndex = 0;
  private elapsedSec = 0;
  private controlsVisible = true;
  private isNarrowViewport = false;
  private webglError: string | null = null;
  private savedMapName: string | null = null;
  private customMapLoading = false;
  private customMapError: string | null = null;
  private visitedFreeRoamZones = new Set<number>();

  private readonly input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    reelWinch: false,
  };
  private touchOverride: Partial<InputState> = {};

  private pointerDown = false;
  private pointerLastX = 0;
  private pointerLastY = 0;
  private camYawOffset = 0;
  private camPitchOffset = 0.0;
  private exhaustTimer = 0;

  private frameId = 0;
  private lastTimeMs = 0;
  private hudTimer = 0;
  private disposed = false;
  private totalTime = 0;

  constructor(mount: HTMLElement, onHud: (snap: HudSnapshot) => void) {
    this.mount = mount;
    this.onHud = onHud;
    this.isSoftwareGl = detectSoftwareGl();

    this.settings = loadSettings();
    this.bestTimes = loadBestTimes();
    this.isNarrowViewport = typeof window !== 'undefined' && window.innerWidth < 768;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.applyRenderScale();
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.shadowQuality !== 'off';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);

    mount.innerHTML = '';
    mount.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.scene = new THREE.Scene();
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.scene.background = this.textures.skyEquirect;
    this.scene.fog = new THREE.FogExp2('#9aa79f', 0.0076);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.scene.environment = pmrem.fromEquirectangular(this.textures.skyEquirect).texture;
    pmrem.dispose();

    const aspect = (mount.clientWidth || window.innerWidth) / Math.max(1, mount.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.settings.cameraFov, aspect, 0.15, 420);

    this.hemiLight = new THREE.HemisphereLight('#a8c4d1', '#4d3e2c', 1.05);
    this.hemiLight.position.set(0, 60, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#ffdca6', 2.85);
    this.keyLight.castShadow = !this.isSoftwareGl && this.settings.shadowQuality !== 'off';
    this.keyLight.shadow.camera.near = 6;
    this.keyLight.shadow.camera.far = 115;
    this.keyLight.shadow.bias = -0.00035;
    this.keyLight.shadow.normalBias = 0.018;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight('#7ea4bd', 0.78);
    this.rimLight.position.set(-40, 26, -35);
    this.scene.add(this.rimLight);

    // Level terrain & world
    const level = getLevelById(this.settings.levelId);
    this.terrain = new OffroadTerrain(level);
    this.terrain.mudDepthScale = this.settings.mudDepthScale;
    this.camera.far = this.terrain.isFreeRoam ? 780 : 420;
    this.camera.updateProjectionMatrix();
    this.world = buildWorld(this.terrain, this.textures);
    this.scene.add(this.world.group);

    // GPU Particle System
    this.particles = new OffroadParticleSystem(this.textures.mudParticle);
    this.particles.group.visible = this.settings.particlesEnabled;
    this.scene.add(this.particles.group);

    // Vehicle Rig & Physics
    const spec = getVehicleSpec(this.settings.vehicleId);
    this.rig = createVehicleRig(
      this.textures,
      spec,
      this.settings.paintColor,
      this.settings.tireScale,
      this.settings.liftOffset
    );
    this.rig.setLivery(this.getLiveryConfig());
    this.scene.add(this.rig.root);
    this.scene.add(this.rig.contactShadow);
    this.scene.add(this.rig.winchLine);

    this.audio = new OffroadAudio();
    this.audio.setVolume(this.settings.volume);
    this.physics = new OffroadPhysics();
    this.syncPhysicsConfig();
    this.physics.onImpact = (str) => this.audio.playImpact(str);
    this.physics.onWinchEvent = (attached) => this.audio.playWinchLatch(attached);
    this.physics.onWheelSplash = (x, y, z, vx, vy, vz, kind, intensity) => {
      if (this.settings.particlesEnabled) {
        this.particles.spawnWheelEffect(x, y, z, vx, vy, vz, kind, intensity);
      }
    };

    this.applyShadowQuality(this.settings.shadowQuality);
    this.applyLightingPreset(this.settings.lightingPreset);

    const spawn = this.terrain.getSpawnTransform();
    this.physics.resetAt(spawn.x, spawn.y, spawn.z, spawn.yaw, false);
    this.syncVehicleMesh(0);

    this.camera.position.set(spawn.x + 5.6, spawn.y + 2.1, spawn.z + 5.6);
    _camLookSmooth.set(spawn.x, spawn.y + 0.35, spawn.z);
    this.camera.lookAt(_camLookSmooth);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);

    this.pushHud();
    void this.restoreSavedMap();
    this.lastTimeMs = performance.now();
    this.tick();
  }

  private persistSettings(): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage errors
    }
  }

  private syncPhysicsConfig(): void {
    const spec = getVehicleSpec(this.settings.vehicleId);
    this.physics.applyVehicleConfig(spec, {
      tireScale: this.settings.tireScale,
      liftOffset: this.settings.liftOffset,
      suspensionStiffness: this.settings.suspensionStiffness,
      enginePower: this.settings.enginePower,
      mudGrip: this.settings.mudGrip,
      gravityScale: this.settings.gravityScale,
    });
    this.terrain.mudDepthScale = this.settings.mudDepthScale;
  }

  private applyRenderScale(): void {
    const dpr = window.devicePixelRatio || 1;
    const ratio = this.isSoftwareGl ? 1 : Math.min(2, Math.max(0.65, this.settings.renderScale * Math.min(dpr, 1.5)));
    this.renderer.setPixelRatio(ratio);
  }

  private rebuildVehicleRig(keepPose: boolean): void {
    const prevPos = this.physics.pos.clone();
    const prevVel = this.physics.vel.clone();
    const prevQuat = this.physics.quat.clone();
    const prevMud = this.physics.mudCoverage;

    this.scene.remove(this.rig.root);
    this.scene.remove(this.rig.contactShadow);
    this.scene.remove(this.rig.winchLine);
    this.rig.dispose();

    const spec = getVehicleSpec(this.settings.vehicleId);
    this.rig = createVehicleRig(
      this.textures,
      spec,
      this.settings.paintColor,
      this.settings.tireScale,
      this.settings.liftOffset
    );
    this.rig.setLivery(this.getLiveryConfig());
    this.scene.add(this.rig.root);
    this.scene.add(this.rig.contactShadow);
    this.scene.add(this.rig.winchLine);

    this.syncPhysicsConfig();
    if (keepPose) {
      this.physics.pos.copy(prevPos);
      this.physics.pos.y += 0.25;
      this.physics.vel.copy(prevVel);
      this.physics.quat.copy(prevQuat);
      this.physics.mudCoverage = prevMud;
    } else {
      const spawn = this.terrain.getSpawnTransform();
      this.physics.resetAt(spawn.x, spawn.y, spawn.z, spawn.yaw, false);
    }
    this.syncVehicleMesh(0);
  }

  // ---- Public API for React UI ----
  public openMenu(tab?: MenuTab): void {
    if (tab) this.menuTab = tab;
    this.menuOpen = true;
    this.clearInput();
    this.pushHud();
  }

  private getLiveryConfig(): LiveryConfig {
    return {
      liveryStripe: this.settings.liveryStripe,
      stripeColor: this.settings.stripeColor,
      raceNumber: this.settings.raceNumber,
      numberPlateStyle: this.settings.numberPlateStyle,
      numberColor: this.settings.numberColor,
      sponsorStickers: this.settings.sponsorStickers,
    };
  }

  public setGarageViewAngle(angle: GarageViewAngle): void {
    this.garageViewAngle = angle;
  }

  public setMenuTab(tab: MenuTab): void {
    this.menuTab = tab;
    if (tab !== 'garage') this.garageViewAngle = 'auto';
    this.pushHud();
  }

  public closeMenu(): void {
    this.menuOpen = false;
    this.pushHud();
  }

  public toggleMenu(tab?: MenuTab): void {
    if (this.menuOpen && (!tab || this.menuTab === tab)) {
      this.menuOpen = false;
    } else {
      if (tab) this.menuTab = tab;
      this.menuOpen = true;
      this.clearInput();
    }
    this.pushHud();
  }

  public startGame(): void {
    this.audio.unlock();
    this.menuOpen = false;
    if (this.phase === 'title' || this.phase === 'finished') {
      this.restartTrail();
    }
    this.phase = 'playing';
    this.pushHud();
  }

  public selectLevel(levelId: number, startPlaying = true): void {
    this.audio.unlock();
    const level = getLevelById(levelId);
    this.settings.levelId = level.id;
    this.settings.lightingPreset = level.lighting;
    this.persistSettings();

    // Unload custom GLB when picking a built-in level
    if (this.terrain.customMap) {
      this.scene.remove(this.terrain.customMap.scene);
      this.terrain.customMap.dispose();
      this.terrain.customMap = null;
      setPreferredMapMode('default');
    }

    // Dispose old world & terrain rut texture cleanly
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.terrain.rutTexture.dispose();

    this.terrain = new OffroadTerrain(level);
    this.terrain.mudDepthScale = this.settings.mudDepthScale;
    this.world = buildWorld(this.terrain, this.textures);
    this.scene.add(this.world.group);

    this.camera.far = this.terrain.isFreeRoam ? 780 : 420;
    this.camera.updateProjectionMatrix();
    this.applyLightingPreset(level.lighting);

    const spawn = this.terrain.getSpawnTransform();
    this.physics.resetAt(spawn.x, spawn.y, spawn.z, spawn.yaw, false);
    this.checkpointIndex = 0;
    this.visitedFreeRoamZones.clear();
    this.elapsedSec = 0;
    this.camYawOffset = 0;
    this.camPitchOffset = 0;
    if (startPlaying) {
      this.phase = 'playing';
      this.menuOpen = false;
    }
    this.syncVehicleMesh(0);
    this.pushHud();
  }

  public nextLevel(): void {
    const nextId = (this.settings.levelId + 1) % CLASSIC_LEVELS.length;
    this.selectLevel(nextId, true);
  }

  public teleportToZone(levelId: number): void {
    this.audio.unlock();
    if (!this.terrain.isFreeRoam || this.terrain.customMap) {
      this.selectLevel(FREE_ROAM_LEVEL_ID, true);
    }
    const spawn = this.terrain.getZoneSpawn(levelId);
    this.physics.resetAt(spawn.x, spawn.y, spawn.z, spawn.yaw, false);
    if (levelId >= 0) {
      this.visitedFreeRoamZones.add(levelId);
      this.audio.playCheckpoint(false);
    }
    this.camYawOffset = 0;
    this.camPitchOffset = 0;
    this.menuOpen = false;
    this.phase = 'playing';
    this.syncVehicleMesh(0);
    this.pushHud();
  }

  public selectVehicle(vehicleId: VehicleId): void {
    this.audio.unlock();
    const spec = getVehicleSpec(vehicleId);
    this.settings.vehicleId = vehicleId;
    this.settings.paintColor = spec.defaultColor;
    this.persistSettings();
    this.rebuildVehicleRig(true);
    this.pushHud();
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    const prevTire = this.settings.tireScale;
    const prevLift = this.settings.liftOffset;
    const prevVehicle = this.settings.vehicleId;
    const prevRender = this.settings.renderScale;
    const prevShadow = this.settings.shadowQuality;
    const prevLighting = this.settings.lightingPreset;
    const prevAzimuth = this.settings.sunAzimuthDeg;
    const prevFog = this.settings.fogDensityScale;

    this.settings = { ...this.settings, ...partial };
    this.persistSettings();

    if (partial.vehicleId && partial.vehicleId !== prevVehicle) {
      const spec = getVehicleSpec(partial.vehicleId);
      if (!partial.paintColor) this.settings.paintColor = spec.defaultColor;
      this.rebuildVehicleRig(true);
    } else if (
      (partial.tireScale !== undefined && Math.abs(partial.tireScale - prevTire) > 0.005) ||
      (partial.liftOffset !== undefined && Math.abs(partial.liftOffset - prevLift) > 0.005)
    ) {
      this.rebuildVehicleRig(true);
    } else if (partial.paintColor) {
      this.rig.setPaintColor(partial.paintColor);
    }

    if (
      partial.liveryStripe !== undefined ||
      partial.stripeColor !== undefined ||
      partial.raceNumber !== undefined ||
      partial.numberPlateStyle !== undefined ||
      partial.numberColor !== undefined ||
      partial.sponsorStickers !== undefined
    ) {
      this.rig.setLivery(this.getLiveryConfig());
    }

    this.syncPhysicsConfig();

    if (partial.lightingPreset && partial.lightingPreset !== prevLighting) {
      this.applyLightingPreset(partial.lightingPreset);
    } else if (
      (partial.sunAzimuthDeg !== undefined && partial.sunAzimuthDeg !== prevAzimuth) ||
      (partial.fogDensityScale !== undefined && partial.fogDensityScale !== prevFog)
    ) {
      this.updateSunAndFog();
    }

    if (partial.shadowQuality && partial.shadowQuality !== prevShadow) {
      this.applyShadowQuality(partial.shadowQuality);
    }
    if (partial.renderScale !== undefined && partial.renderScale !== prevRender) {
      this.applyRenderScale();
    }
    if (partial.particlesEnabled !== undefined) {
      this.particles.group.visible = partial.particlesEnabled;
    }
    if (partial.volume !== undefined) {
      this.audio.setVolume(partial.volume);
    }
    this.pushHud();
  }

  public resetSettings(): void {
    const keepLevel = this.settings.levelId;
    this.settings = { ...DEFAULT_SETTINGS, levelId: keepLevel };
    this.persistSettings();
    this.rebuildVehicleRig(true);
    this.applyRenderScale();
    this.applyShadowQuality(this.settings.shadowQuality);
    this.applyLightingPreset(this.settings.lightingPreset);
    this.particles.group.visible = true;
    this.audio.setVolume(this.settings.volume);
    this.pushHud();
  }

  public restartTrail(): void {
    this.audio.unlock();
    this.terrain.clearRuts();
    const spawn = this.terrain.getSpawnTransform();
    this.physics.resetAt(spawn.x, spawn.y, spawn.z, spawn.yaw, false);
    this.checkpointIndex = 0;
    this.visitedFreeRoamZones.clear();
    this.elapsedSec = 0;
    this.camYawOffset = 0;
    this.camPitchOffset = 0;
    this.menuOpen = false;
    this.phase = 'playing';
    this.syncVehicleMesh(0);
    this.pushHud();
  }

  public togglePause(): void {
    if (this.menuOpen) {
      this.menuOpen = false;
      this.pushHud();
      return;
    }
    if (this.phase === 'playing') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'playing';
    this.clearInput();
    this.pushHud();
  }

  public resetToCheckpoint(): void {
    this.audio.unlock();
    if (this.terrain.customMap) {
      const spawn = this.terrain.getSpawnTransform();
      this.physics.resetAt(spawn.x, spawn.y, spawn.z, spawn.yaw, true);
    } else if (this.terrain.isFreeRoam) {
      const x = this.physics.pos.x;
      const z = this.physics.pos.z;
      const h = this.terrain.getSurfaceInfo(x, z).height;
      _fwd.set(0, 0, -1).applyQuaternion(this.physics.quat);
      const yaw = Math.atan2(-_fwd.x, -_fwd.z);
      this.physics.resetAt(x, h + 1.35, z, yaw, true);
    } else if (this.checkpointIndex === 0) {
      const spawn = this.terrain.getSpawnTransform();
      this.physics.resetAt(spawn.x, spawn.y, spawn.z, spawn.yaw, true);
    } else {
      const cp = this.terrain.checkpoints[Math.max(0, this.checkpointIndex - 1)];
      const h = this.terrain.getSurfaceInfo(cp.x, cp.z).height;
      const yaw = Math.atan2(-cp.dirX, -cp.dirZ);
      this.physics.resetAt(cp.x, h + 1.25, cp.z, yaw, true);
    }
    this.pushHud();
  }

  private activateCustomMap(loaded: LoadedCustomMap, startPlaying: boolean): void {
    if (this.terrain.customMap) {
      this.scene.remove(this.terrain.customMap.scene);
      this.terrain.customMap.dispose();
    }

    this.terrain.customMap = loaded;
    this.scene.add(loaded.scene);
    this.world.setSceneryVisible(false);

    this.camera.far = Math.max(420, loaded.boundsHalf * 5);
    this.camera.updateProjectionMatrix();
    this.baseFogDensity = Math.min(0.0074, 2.2 / Math.max(260, loaded.boundsHalf));
    this.updateSunAndFog();

    const spawn = loaded.getSpawn();
    this.physics.resetAt(spawn.x, spawn.y, spawn.z, spawn.yaw, false);
    this.checkpointIndex = 0;
    this.elapsedSec = 0;
    if (startPlaying) {
      this.phase = 'playing';
      this.menuOpen = false;
    }
    this.syncVehicleMesh(0);
  }

  private async restoreSavedMap(): Promise<void> {
    const rec = await loadSavedCustomMap();
    if (this.disposed || !rec) return;
    this.savedMapName = rec.name;
    if (getPreferredMapMode() !== 'custom') {
      this.pushHud();
      return;
    }

    this.customMapLoading = true;
    this.customMapError = null;
    this.pushHud();
    try {
      const loaded = await loadCustomGlbFromBuffer(
        rec.buffer.slice(0),
        rec.name,
        this.renderer.capabilities.getMaxAnisotropy()
      );
      if (this.disposed) {
        loaded.dispose();
        return;
      }
      this.activateCustomMap(loaded, false);
    } catch {
      this.customMapError = 'Saved map could not be parsed. Please load it again.';
      setPreferredMapMode('default');
    } finally {
      this.customMapLoading = false;
      this.pushHud();
    }
  }

  public async loadSavedMap(): Promise<void> {
    this.audio.unlock();
    this.customMapLoading = true;
    this.customMapError = null;
    this.pushHud();
    try {
      const rec = await loadSavedCustomMap();
      if (!rec) {
        this.savedMapName = null;
        return;
      }
      this.savedMapName = rec.name;
      const loaded = await loadCustomGlbFromBuffer(
        rec.buffer.slice(0),
        rec.name,
        this.renderer.capabilities.getMaxAnisotropy()
      );
      if (this.disposed) {
        loaded.dispose();
        return;
      }
      setPreferredMapMode('custom');
      this.activateCustomMap(loaded, true);
    } catch {
      this.customMapError = 'Could not restore the saved map. Try loading the .glb file again.';
    } finally {
      this.customMapLoading = false;
      this.pushHud();
    }
  }

  public async loadCustomMapFile(file: File): Promise<void> {
    this.audio.unlock();
    this.customMapLoading = true;
    this.customMapError = null;
    this.pushHud();

    try {
      const record = await saveCustomMapPermanently(file);
      const loaded = await loadCustomGlbFromBuffer(
        record.buffer.slice(0),
        record.name,
        this.renderer.capabilities.getMaxAnisotropy()
      );
      if (this.disposed) {
        loaded.dispose();
        return;
      }
      this.savedMapName = record.name;
      setPreferredMapMode('custom');
      this.activateCustomMap(loaded, true);
    } catch {
      this.customMapError = 'Could not load that .glb/.gltf file. Verify it is a valid GLB containing a mesh.';
    } finally {
      this.customMapLoading = false;
      this.pushHud();
    }
  }

  public unloadCustomMap(): void {
    this.audio.unlock();
    setPreferredMapMode('default');
    if (!this.terrain.customMap) {
      this.pushHud();
      return;
    }
    this.scene.remove(this.terrain.customMap.scene);
    this.terrain.customMap.dispose();
    this.terrain.customMap = null;
    this.world.setSceneryVisible(true);
    this.camera.far = this.terrain.isFreeRoam ? 780 : 420;
    this.camera.updateProjectionMatrix();
    this.applyLightingPreset(this.settings.lightingPreset);
    this.restartTrail();
  }

  public async removeSavedMap(): Promise<void> {
    this.audio.unlock();
    await deleteSavedCustomMap();
    this.savedMapName = null;
    if (this.terrain.customMap) {
      this.unloadCustomMap();
    } else {
      this.pushHud();
    }
  }

  public setDriveMode(mode: '2WD' | '4WD' | '4L'): void {
    this.audio.unlock();
    this.physics.driveMode = mode;
    this.pushHud();
  }

  public cycleDriveMode(): void {
    this.audio.unlock();
    this.physics.cycleDriveMode();
    this.pushHud();
  }

  public toggleDiffLock(): void {
    this.audio.unlock();
    this.physics.toggleDiffLock();
    this.pushHud();
  }

  public toggleWinch(): void {
    this.audio.unlock();
    this.physics.toggleWinch();
    this.pushHud();
  }

  public toggleHeadlights(): void {
    this.headlightsOn = !this.headlightsOn;
    this.pushHud();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.camYawOffset = 0;
    this.camPitchOffset = 0;
    this.pushHud();
  }

  public cycleCamera(): void {
    const next: CameraMode =
      this.cameraMode === 'chase' ? 'cockpit' : this.cameraMode === 'cockpit' ? 'orbit' : 'chase';
    this.setCameraMode(next);
  }

  public setLightingPreset(preset: LightingPreset): void {
    this.settings.lightingPreset = preset;
    this.persistSettings();
    this.applyLightingPreset(preset);
    this.pushHud();
  }

  public cycleLightingPreset(): void {
    const order: LightingPreset[] = ['golden', 'noon', 'overcast', 'dusk', 'foggy'];
    const idx = order.indexOf(this.settings.lightingPreset);
    this.setLightingPreset(order[(idx + 1) % order.length]);
  }

  private updateSunAndFog(): void {
    const az = THREE.MathUtils.degToRad(this.settings.sunAzimuthDeg);
    this.sunOffset.set(Math.sin(az) * this.sunDist, this.sunElevation, Math.cos(az) * this.sunDist);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.density = this.baseFogDensity * this.settings.fogDensityScale;
  }

  private applyLightingPreset(preset: LightingPreset): void {
    const fog = this.scene.fog as THREE.FogExp2;
    const lvlFog = this.terrain?.level.fogDensity ?? 0.0074;
    if (preset === 'golden') {
      this.sunElevation = 22;
      this.sunDist = 42;
      this.keyLight.color.set('#ffd89c');
      this.keyLight.intensity = 2.95;
      this.hemiLight.color.set('#a8c4d1');
      this.hemiLight.groundColor.set('#4c3d29');
      this.hemiLight.intensity = 0.98;
      this.rimLight.color.set('#7fa3bd');
      this.rimLight.intensity = 0.82;
      fog.color.set('#a6a89b');
      this.baseFogDensity = lvlFog;
      this.renderer.toneMappingExposure = 1.08;
    } else if (preset === 'noon') {
      this.sunElevation = 52;
      this.sunDist = 26;
      this.keyLight.color.set('#fff6e5');
      this.keyLight.intensity = 3.1;
      this.hemiLight.color.set('#bfd8e8');
      this.hemiLight.groundColor.set('#5a4f3f');
      this.hemiLight.intensity = 1.15;
      this.rimLight.color.set('#9ab4c7');
      this.rimLight.intensity = 0.65;
      fog.color.set('#b8c6cc');
      this.baseFogDensity = Math.min(0.0056, lvlFog * 0.78);
      this.renderer.toneMappingExposure = 1.04;
    } else if (preset === 'overcast') {
      this.sunElevation = 46;
      this.sunDist = 32;
      this.keyLight.color.set('#eef4f7');
      this.keyLight.intensity = 1.95;
      this.hemiLight.color.set('#c4d3db');
      this.hemiLight.groundColor.set('#4a4a3f');
      this.hemiLight.intensity = 1.35;
      this.rimLight.color.set('#9ab4c2');
      this.rimLight.intensity = 0.65;
      fog.color.set('#aeb8b6');
      this.baseFogDensity = Math.max(0.0085, lvlFog);
      this.renderer.toneMappingExposure = 1.02;
    } else if (preset === 'foggy') {
      this.sunElevation = 34;
      this.sunDist = 38;
      this.keyLight.color.set('#d8e0e2');
      this.keyLight.intensity = 1.45;
      this.hemiLight.color.set('#c2cccf');
      this.hemiLight.groundColor.set('#42443e');
      this.hemiLight.intensity = 1.25;
      this.rimLight.color.set('#98a6aa');
      this.rimLight.intensity = 0.55;
      fog.color.set('#a8b3b0');
      this.baseFogDensity = 0.0135;
      this.renderer.toneMappingExposure = 1.0;
    } else {
      this.sunElevation = 12;
      this.sunDist = 44;
      this.keyLight.color.set('#f0a26a');
      this.keyLight.intensity = 1.35;
      this.hemiLight.color.set('#556b88');
      this.hemiLight.groundColor.set('#27231e');
      this.hemiLight.intensity = 0.85;
      this.rimLight.color.set('#6482a6');
      this.rimLight.intensity = 0.92;
      fog.color.set('#3d4752');
      this.baseFogDensity = Math.max(0.009, lvlFog);
      this.renderer.toneMappingExposure = 1.14;
      this.headlightsOn = true;
    }
    this.updateSunAndFog();
  }

  private applyShadowQuality(quality: ShadowQuality): void {
    const enabled = !this.isSoftwareGl && quality !== 'off';
    this.renderer.shadowMap.enabled = enabled;
    this.keyLight.castShadow = enabled;
    if (!enabled) return;
    const res = quality === 'ultra' ? 4096 : quality === 'sharp' ? 2048 : 1024;
    this.shadowFrustumHalf = quality === 'sharp' ? 25 : 22;
    const d = this.shadowFrustumHalf;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.updateProjectionMatrix();
    if (this.keyLight.shadow.map) {
      this.keyLight.shadow.map.dispose();
      this.keyLight.shadow.map = null;
    }
    this.keyLight.shadow.mapSize.set(res, res);
    this.keyLight.shadow.radius = quality === 'ultra' ? 1.6 : quality === 'sharp' ? 2.0 : 2.2;
  }

  public setShadowQuality(quality: ShadowQuality): void {
    this.settings.shadowQuality = quality;
    this.persistSettings();
    this.applyShadowQuality(quality);
    this.pushHud();
  }

  public exportVehicleGlb(): void {
    const exporter = new GLTFExporter();
    exporter.parse(
      this.rig.root,
      (result) => {
        if (!(result instanceof ArrayBuffer)) return;
        const blob = new Blob([result], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mudline_${this.settings.vehicleId}.glb`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      () => {},
      { binary: true }
    );
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.pushHud();
  }

  public toggleControlsPanel(): void {
    this.controlsVisible = !this.controlsVisible;
    this.pushHud();
  }

  public setTouchInput(partial: Partial<InputState>): void {
    this.audio.unlock();
    this.touchOverride = { ...this.touchOverride, ...partial };
  }

  // ---- Input Handlers ----
  private clearInput(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.handbrake = false;
    this.input.reelWinch = false;
    this.touchOverride = {};
  }

  private handleBlur = (): void => {
    this.clearInput();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (this.menuOpen) {
      if (code === 'Escape') this.closeMenu();
      return;
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') this.startGame();
      return;
    }

    if (this.phase === 'finished') {
      if (code === 'Enter' || code === 'KeyR') this.restartTrail();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      this.togglePause();
      return;
    }
    if (code === 'Tab') {
      e.preventDefault();
      this.openMenu('levels');
      return;
    }

    if (this.phase !== 'playing') return;

    this.audio.unlock();
    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = true;
        break;
      case 'Space':
        this.input.handbrake = true;
        break;
      case 'KeyF':
        this.input.reelWinch = true;
        break;
      case 'KeyE':
        if (!e.repeat) this.toggleWinch();
        break;
      case 'KeyG':
        if (!e.repeat) this.cycleDriveMode();
        break;
      case 'KeyL':
        if (!e.repeat) this.toggleDiffLock();
        break;
      case 'KeyC':
        if (!e.repeat) this.cycleCamera();
        break;
      case 'KeyH':
        if (!e.repeat) this.toggleHeadlights();
        break;
      case 'KeyR':
        if (!e.repeat) this.resetToCheckpoint();
        break;
      case 'KeyM':
        if (!e.repeat) this.toggleMute();
        break;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.input.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.input.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.input.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.input.right = false;
        break;
      case 'Space':
        this.input.handbrake = false;
        break;
      case 'KeyF':
        this.input.reelWinch = false;
        break;
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase === 'title' || this.menuOpen) return;
    this.pointerDown = true;
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointerDown) return;
    const dx = e.clientX - this.pointerLastX;
    const dy = e.clientY - this.pointerLastY;
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;
    this.camYawOffset -= dx * 0.0055;
    this.camPitchOffset = THREE.MathUtils.clamp(this.camPitchOffset + dy * 0.004, -0.35, 0.72);
  };

  private handlePointerUp = (): void => {
    this.pointerDown = false;
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.mount.clientWidth || window.innerWidth;
    const h = Math.max(1, this.mount.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.isNarrowViewport = window.innerWidth < 768;
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.webglError = 'WebGL rendering context lost. Please reload the page.';
    this.pushHud();
  };

  private handleContextRestored = (): void => {
    this.webglError = null;
    this.pushHud();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.totalTime += dt;

    const activeInput: InputState = {
      forward: this.input.forward || !!this.touchOverride.forward,
      backward: this.input.backward || !!this.touchOverride.backward,
      left: this.input.left || !!this.touchOverride.left,
      right: this.input.right || !!this.touchOverride.right,
      handbrake: this.input.handbrake || !!this.touchOverride.handbrake,
      reelWinch: this.input.reelWinch || !!this.touchOverride.reelWinch,
    };

    const activeColliders = this.terrain.customMap ? [] : this.world.colliders;
    const activeAnchors = this.terrain.customMap ? [] : this.world.winchAnchors;
    const simPaused = this.phase === 'paused' || this.menuOpen;

    if (this.phase === 'playing' && !this.menuOpen) {
      this.elapsedSec += dt;
      this.physics.step(dt, activeInput, this.terrain, activeColliders, activeAnchors, true);
      if (!this.terrain.customMap) {
        if (this.terrain.isFreeRoam) {
          const activeZone = this.terrain.getFreeRoamZoneAt(this.physics.pos.x, this.physics.pos.z);
          if (activeZone && !this.visitedFreeRoamZones.has(activeZone.levelId)) {
            this.visitedFreeRoamZones.add(activeZone.levelId);
            this.audio.playCheckpoint(false);
          }
        } else {
          this.checkCheckpoints();
        }
      }
    } else if (this.phase === 'title' || this.menuOpen) {
      this.physics.step(
        dt,
        { forward: false, backward: false, left: false, right: false, handbrake: true, reelWinch: false },
        this.terrain,
        activeColliders,
        activeAnchors,
        false
      );
    }

    this.syncVehicleMesh(dt);
    this.updateCamera(dt);
    this.world.update(
      dt,
      this.totalTime,
      this.checkpointIndex,
      this.phase === 'playing' && !this.menuOpen ? this.physics.candidateAnchor : null,
      this.physics.attachedAnchor
    );

    if (this.settings.particlesEnabled && !simPaused) {
      this.exhaustTimer += dt;
      const exInterval = 0.22 - this.physics.throttleSmooth * 0.14;
      if (this.exhaustTimer >= exInterval) {
        this.exhaustTimer = 0;
        _exhaustWorld.copy(this.rig.exhaustLocal).applyQuaternion(this.physics.quat).add(this.physics.pos);
        this.particles.spawnExhaust(_exhaustWorld.x, _exhaustWorld.y, _exhaustWorld.z, this.physics.throttleSmooth);
      }
      this.particles.update(dt, this.totalTime, this.physics.pos.x, this.physics.pos.y, this.physics.pos.z);
    }

    const mapRes = this.keyLight.shadow.mapSize.x || 1024;
    const texelSize = (this.shadowFrustumHalf * 2) / mapRes;
    const snapX = Math.round(this.physics.pos.x / texelSize) * texelSize;
    const snapY = Math.round(this.physics.pos.y / texelSize) * texelSize;
    const snapZ = Math.round(this.physics.pos.z / texelSize) * texelSize;
    this.keyLight.target.position.set(snapX, snapY, snapZ);
    this.keyLight.position.set(snapX + this.sunOffset.x, snapY + this.sunOffset.y, snapZ + this.sunOffset.z);
    this.keyLight.target.updateMatrixWorld();

    let maxSlip = 0;
    for (let i = 0; i < 4; i++) if (this.physics.wheels[i].slip > maxSlip) maxSlip = this.physics.wheels[i].slip;
    this.audio.update({
      active: this.phase === 'playing' && !this.menuOpen,
      rpm: this.physics.rpm,
      throttle: this.physics.throttleSmooth,
      isLowRange: this.physics.driveMode === '4L',
      speedMps: this.physics.speedMps,
      mudSlip: this.physics.dominantSurface === 'mud' ? maxSlip : 0,
      waterDepth: this.physics.dominantWaterDepth,
      winchReeling: this.physics.winchReeling,
    });

    this.renderer.render(this.scene, this.camera);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.066) {
      this.hudTimer = 0;
      this.pushHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private checkCheckpoints(): void {
    const cp = this.terrain.checkpoints[this.checkpointIndex];
    if (!cp) return;
    const dist = Math.hypot(this.physics.pos.x - cp.x, this.physics.pos.z - cp.z);
    if (dist <= cp.width * 0.72 + 1.8) {
      const isFinish = this.checkpointIndex === this.terrain.checkpoints.length - 1;
      this.audio.playCheckpoint(isFinish);
      if (isFinish) {
        this.phase = 'finished';
        const lvlId = this.terrain.level.id;
        if (this.bestTimes[lvlId] === undefined || this.elapsedSec < this.bestTimes[lvlId]) {
          this.bestTimes[lvlId] = this.elapsedSec;
          try {
            localStorage.setItem(BEST_TIMES_KEY, JSON.stringify(this.bestTimes));
          } catch {
            // ignore
          }
        }
        this.clearInput();
      } else {
        this.checkpointIndex += 1;
      }
      this.pushHud();
    }
  }

  private syncVehicleMesh(dt: number): void {
    this.rig.root.position.copy(this.physics.pos);
    this.rig.root.quaternion.copy(this.physics.quat);

    _invQ.copy(this.physics.quat).invert();
    for (let i = 0; i < 4; i++) {
      const ws = this.physics.wheels[i];
      const wr = this.rig.wheels[i];
      wr.pivot.position.set(ws.mountLocal.x, ws.mountLocal.y - ws.springLen, ws.mountLocal.z);
      wr.pivot.rotation.y = wr.isFront ? this.physics.steerAngle : 0;
      wr.spinGroup.rotation.x = -ws.spinAngle;
    }
    updateSuspensionVisuals(this.rig);

    this.rig.steeringWheel.rotation.z = this.physics.steerAngle * 2.6;
    this.rig.passengerGroup.rotation.x = this.physics.passPitch;
    this.rig.passengerGroup.rotation.z = this.physics.passRoll;
    const idleBob = Math.sin(this.totalTime * 6.5) * 0.018 * (0.3 + this.physics.passengerSway * 2.2);
    this.rig.passengerHead.position.y = 0.46 + idleBob;
    this.rig.passengerHead.rotation.y = this.physics.steerAngle * 0.55;
    this.rig.driverHead.rotation.y = this.physics.steerAngle * 0.65;

    this.rig.setMudCoverage(this.physics.mudCoverage);
    this.rig.setLights(this.headlightsOn, this.physics.brakeSmooth > 0.15);

    const surf = this.terrain.getSurfaceInfo(this.physics.pos.x, this.physics.pos.z);
    this.terrain.getGroundNormal(this.physics.pos.x, this.physics.pos.z, _shadowN);
    this.rig.contactShadow.position.set(this.physics.pos.x, surf.height + 0.045, this.physics.pos.z);
    this.rig.contactShadow.quaternion.setFromUnitVectors(_upAxis, _shadowN);
    _fwd.set(0, 0, -1).applyQuaternion(this.physics.quat);
    this.rig.contactShadow.rotateOnAxis(_upAxis, Math.atan2(-_fwd.x, -_fwd.z));
    const lift = Math.max(0, this.physics.pos.y - surf.height - 1.1);
    (this.rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.18, 0.62 - lift * 0.25);

    if (this.physics.attachedAnchor) {
      this.rig.winchLine.visible = true;
      _fairleadWorld.copy(this.rig.fairleadLocal).applyQuaternion(this.physics.quat).add(this.physics.pos);
      const ax = this.physics.attachedAnchor.x;
      const ay = this.physics.attachedAnchor.y;
      const az = this.physics.attachedAnchor.z;
      const sag = this.physics.winchReeling ? 0.08 : 0.65;
      const arr = this.rig.winchPositions;
      const segs = 16;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        arr[i * 3] = _fairleadWorld.x + (ax - _fairleadWorld.x) * t;
        arr[i * 3 + 1] = _fairleadWorld.y + (ay - _fairleadWorld.y) * t - Math.sin(t * Math.PI) * sag;
        arr[i * 3 + 2] = _fairleadWorld.z + (az - _fairleadWorld.z) * t;
      }
      this.rig.winchLine.geometry.attributes.position.needsUpdate = true;
    } else {
      this.rig.winchLine.visible = false;
    }

    if (this.cameraMode === 'chase' && !this.pointerDown && this.physics.speedMps > 1.8) {
      this.camYawOffset = THREE.MathUtils.damp(this.camYawOffset, 0, 2.2, dt);
      this.camPitchOffset = THREE.MathUtils.damp(this.camPitchOffset, 0, 2.2, dt);
    }
  }

  private updateCamera(dt: number): void {
    const pos = this.physics.pos;
    if (this.phase === 'title' || (this.menuOpen && this.menuTab === 'garage')) {
      const inGarage = this.menuOpen && this.menuTab === 'garage';
      const q = this.physics.quat;
      _fwd.set(0, 0, -1).applyQuaternion(q);
      _right.set(1, 0, 0).applyQuaternion(q);

      if (inGarage && this.garageViewAngle !== 'auto') {
        if (this.garageViewAngle === 'side') {
          _camGoal.copy(pos).addScaledVector(_right, -5.8).addScaledVector(_fwd, 0.35);
          _camGoal.y += 1.35;
          _camLook.copy(pos).addScaledVector(_fwd, -0.65);
          _camLook.y += 0.55;
        } else if (this.garageViewAngle === 'hood') {
          _camGoal.copy(pos).addScaledVector(_fwd, 5.2).addScaledVector(_right, -1.6);
          _camGoal.y += 2.35;
          _camLook.copy(pos).addScaledVector(_fwd, 0.8).addScaledVector(_right, 0.6);
          _camLook.y += 0.45;
        } else {
          // rear
          _camGoal.copy(pos).addScaledVector(_fwd, -5.4).addScaledVector(_right, -1.4);
          _camGoal.y += 1.95;
          _camLook.copy(pos).addScaledVector(_fwd, -0.4).addScaledVector(_right, 0.6);
          _camLook.y += 0.55;
        }
      } else {
        const angle = 0.65 + Math.sin(this.totalTime * 0.25) * 0.6;
        const dist = inGarage ? 6.4 : 7.4;
        _camGoal.set(pos.x + Math.sin(angle) * dist, pos.y + 2.15, pos.z + Math.cos(angle) * dist);
        _camLook.set(pos.x - (this.menuOpen ? 0.9 : 0.8), pos.y + 0.68, pos.z - 0.5);
      }
      this.camera.position.lerp(_camGoal, 1 - Math.exp(-4.2 * dt));
      _camLookSmooth.lerp(_camLook, 1 - Math.exp(-5.0 * dt));
      this.camera.lookAt(_camLookSmooth);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 52, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    _fwd.set(0, 0, -1).applyQuaternion(this.physics.quat);
    _right.set(1, 0, 0).applyQuaternion(this.physics.quat);
    _up.set(0, 1, 0).applyQuaternion(this.physics.quat);

    if (this.cameraMode === 'cockpit') {
      _camGoal.set(0.08, 1.04, 0.55).applyQuaternion(this.physics.quat).add(pos);
      _camLook.set(0.0, 0.78, -6.5).applyQuaternion(this.physics.quat).add(pos);
      this.camera.position.copy(_camGoal);
      this.camera.lookAt(_camLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, Math.min(82, this.settings.cameraFov + 10), 6, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    const headingYaw = Math.atan2(-_fwd.x, -_fwd.z);
    const orbitYaw = headingYaw + this.camYawOffset;
    const baseDist = this.settings.chaseDistance;
    const dist = this.cameraMode === 'orbit' ? baseDist + 2.2 : baseDist + Math.min(2.2, this.physics.speedMps * 0.14);
    const height = (this.cameraMode === 'orbit' ? 4.2 : 3.25) + this.camPitchOffset * 4.5;

    _camGoal.set(pos.x + Math.sin(orbitYaw) * dist, pos.y + height, pos.z + Math.cos(orbitYaw) * dist);
    const camGround = this.terrain.getSurfaceInfo(_camGoal.x, _camGoal.z).height;
    if (_camGoal.y < camGround + 1.4) _camGoal.y = camGround + 1.4;

    const lambdaPos = this.isSoftwareGl ? 18 : 6.2;
    const lambdaLook = this.isSoftwareGl ? 20 : 9.0;
    this.camera.position.lerp(_camGoal, 1 - Math.exp(-lambdaPos * dt));

    if (this.physics.cameraShake > 0.01) {
      const sh = this.physics.cameraShake * 0.28;
      this.camera.position.x += (Math.random() - 0.5) * sh;
      this.camera.position.y += (Math.random() - 0.5) * sh;
    }

    _camLook.set(pos.x + _fwd.x * 2.4, pos.y + 0.65, pos.z + _fwd.z * 2.4);
    _camLookSmooth.lerp(_camLook, 1 - Math.exp(-lambdaLook * dt));
    this.camera.lookAt(_camLookSmooth);

    const targetFov = this.settings.cameraFov + Math.min(9, this.physics.speedMps * 0.42);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  private pushHud(): void {
    const lvl = this.terrain.level;
    const cp =
      this.terrain.checkpoints.length > 0
        ? this.terrain.checkpoints[this.checkpointIndex] ||
          this.terrain.checkpoints[this.terrain.checkpoints.length - 1]
        : null;
    const nextGateDistance = cp ? Math.hypot(cp.x - this.physics.pos.x, cp.z - this.physics.pos.z) : 0;
    const activeZone =
      this.terrain.isFreeRoam && !this.terrain.customMap
        ? this.terrain.getFreeRoamZoneAt(this.physics.pos.x, this.physics.pos.z)
        : null;
    const nearest = this.terrain.findNearestTrail(this.physics.pos.x, this.physics.pos.z);
    const spec = getVehicleSpec(this.settings.vehicleId);
    const showTouch =
      this.settings.touchControlsMode === 'on'
        ? true
        : this.settings.touchControlsMode === 'off'
        ? false
        : this.isNarrowViewport;

    this.onHud({
      phase: this.phase,
      speedKmh: Math.round(this.physics.speedMps * 3.6),
      rpm: Math.round(this.physics.rpm),
      gear: this.physics.gear,
      throttle: this.physics.throttleSmooth,
      brake: this.physics.brakeSmooth,
      handbrake: this.input.handbrake || !!this.touchOverride.handbrake,
      driveMode: this.physics.driveMode,
      diffLock: this.physics.diffLock,
      headlights: this.headlightsOn,
      cameraMode: this.cameraMode,
      lightingPreset: this.settings.lightingPreset,
      shadowQuality: this.settings.shadowQuality,
      muted: this.audio.isMuted(),
      levelId: lvl.id,
      levelCode: lvl.code,
      levelName: lvl.name,
      levelRegion: lvl.region,
      levelDifficulty: lvl.difficulty,
      bestTimes: { ...this.bestTimes },
      vehicleId: spec.id,
      vehicleName: spec.name,
      settings: { ...this.settings },
      menuOpen: this.menuOpen,
      menuTab: this.menuTab,
      winchAvailable: !!this.physics.candidateAnchor && !this.physics.attachedAnchor,
      winchAttached: !!this.physics.attachedAnchor,
      winchReeling: this.physics.winchReeling,
      winchDistance: this.physics.winchDistance,
      surface: this.physics.dominantSurface,
      mudDepth: this.physics.dominantMudDepth,
      mudCoverage: this.physics.mudCoverage,
      pitchDeg: Math.round(this.physics.pitchDeg),
      rollDeg: Math.round(this.physics.rollDeg),
      stuckWarning: this.physics.stuckTimer > 1.8,
      flippedWarning: this.physics.flippedTimer > 1.4,
      passengerReaction: this.physics.passengerReaction,
      passengerSway: this.physics.passengerSway,
      wheels: this.physics.wheels.map((w) => ({
        name: w.name,
        grounded: w.grounded,
        compression: w.compression,
        slip: w.slip,
        mudDepth: w.mudDepth,
        sink: w.sink,
        surface: w.surface,
      })),
      checkpointIndex: this.checkpointIndex,
      totalCheckpoints: this.terrain.checkpoints.length,
      nextGateDistance: Math.round(nextGateDistance),
      sectionName: cp ? cp.name : activeZone ? activeZone.name : 'Central Hub',
      elapsedSec: this.elapsedSec,
      bestTimeSec: this.bestTimes[lvl.id] ?? null,
      winchUses: this.physics.winchUses,
      mudTimeSec: this.physics.mudTimeSec,
      maxTiltDeg: Math.round(this.physics.maxTiltDeg),
      trailProgress: this.terrain.customMap || this.terrain.isFreeRoam ? 0 : nearest.sample.s,
      isFreeRoam: this.terrain.isFreeRoam && !this.terrain.customMap,
      freeRoamZoneName: activeZone ? activeZone.name : 'Central Hub',
      freeRoamZonesVisited: Array.from(this.visitedFreeRoamZones),
      freeRoamZonesTotal: CLASSIC_LEVELS.length,
      customMapName: this.terrain.customMap?.name ?? null,
      savedMapName: this.savedMapName,
      customMapLoading: this.customMapLoading,
      customMapError: this.customMapError,
      elevationM: Math.round(this.physics.pos.y),
      webglError: this.webglError,
      controlsVisible: this.controlsVisible,
      showTouchControls: showTouch,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.handlePointerDown);
    el.removeEventListener('webglcontextlost', this.handleContextLost);
    el.removeEventListener('webglcontextrestored', this.handleContextRestored);

    if (this.terrain.customMap) {
      this.scene.remove(this.terrain.customMap.scene);
      this.terrain.customMap.dispose();
      this.terrain.customMap = null;
    }
    this.audio.dispose();
    this.particles.dispose();
    this.rig.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.terrain.rutTexture.dispose();
    this.renderer.dispose();
  }
}
