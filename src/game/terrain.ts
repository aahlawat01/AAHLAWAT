import * as THREE from 'three';
import type { CheckpointDef, SurfaceType } from './types';
import type { LoadedCustomMap } from './customMap';
import { CLASSIC_LEVELS, getLevelById, type LevelDef, type LevelPalette } from './levels';

export interface TrailSample {
  x: number;
  z: number;
  y: number;
  tx: number; // tangent x
  tz: number; // tangent z
  nx: number; // right-hand normal x
  nz: number; // right-hand normal z
  s: number; // 0..1 normalized progress
  width: number;
}

export interface BridgeDef {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  length: number;
  width: number;
  deckY: number;
  startS: number;
  endS: number;
}

export interface WaterZone {
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
  rotation: number;
  waterY: number;
  isMudPit: boolean;
  carveDepth: number;
  tintHex?: string;
}

export interface FreeRoamZone {
  levelId: number;
  code: string;
  name: string;
  region: string;
  difficulty: LevelDef['difficulty'];
  cx: number;
  cz: number;
  angle: number;
  entryX: number;
  entryZ: number;
  entryYaw: number;
  peakX: number;
  peakZ: number;
  palette: LevelDef['palette'];
  mudMultiplier: number;
  hillScale: number;
  rockZone: [number, number];
  mudZones: Array<[number, number, number]>;
  samples: Array<TrailSample & { mudInt: number; isRock: boolean }>;
}

export interface SurfaceInfo {
  height: number; // final height including ruts & bridge deck
  baseHeight: number; // terrain without ruts
  surface: SurfaceType;
  mudDepth: number; // 0..1
  grip: number; // traction multiplier
  drag: number; // rolling resistance
  waterDepth: number; // meters above ground
  rutDepth: number; // meters carved
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Fast deterministic value noise for organic hills/rocks
function hash2(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (noise2(x * freq, z * freq) * 2 - 1);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

export const WORLD_SIZE = 540;
export const WORLD_HALF = WORLD_SIZE / 2;

const RUT_GRID_RES = 256;
const RING_ROAD_RADIUS = 192;
const ZONE_RING_RADIUS = 342;

export class OffroadTerrain {
  public readonly level: LevelDef;
  public readonly isFreeRoam: boolean;
  public readonly worldSize: number;
  public readonly worldHalf: number;
  public readonly rutSpan: number;
  public readonly rutHalf: number;
  public readonly samples: TrailSample[] = [];
  public readonly freeRoamZones: FreeRoamZone[] = [];
  public readonly checkpoints: CheckpointDef[] = [];
  public readonly bridges: BridgeDef[] = [];
  public readonly waterZones: WaterZone[] = [];
  public readonly totalLength: number;
  public customMap: LoadedCustomMap | null = null;
  public mudDepthScale = 1.0;

  // Dynamic rut deformation layer
  private readonly rutData = new Float32Array(RUT_GRID_RES * RUT_GRID_RES);
  public readonly rutCanvas: HTMLCanvasElement;
  private readonly rutCtx: CanvasRenderingContext2D;
  public readonly rutTexture: THREE.CanvasTexture;
  private rutDirty = false;
  private rutDirtyTimer = 0;

  // Precomputed spline waypoints
  private readonly curve: THREE.CatmullRomCurve3;
  private readonly startPt: THREE.Vector3;
  private readonly endPt: THREE.Vector3;

  // Pre-baked O(1) height lookup grid
  private readonly heightGridRes: number;
  private readonly heightGrid: Float32Array;
  private heightGridReady = false;

  private readonly coarseCount = 220;
  private readonly seedOffX: number;
  private readonly seedOffZ: number;

  // Free Roam hub ring road & spoke samples
  private readonly hubRingSamples: TrailSample[] = [];
  private readonly hubSpokeDirs: Array<{ ux: number; uz: number; endR: number }> = [];

  constructor(level: LevelDef = getLevelById(0)) {
    this.level = level;
    this.isFreeRoam = !!level.isFreeRoam;
    this.worldSize = level.worldSize ?? WORLD_SIZE;
    this.worldHalf = this.worldSize / 2;
    this.rutSpan = this.worldSize - 60;
    this.rutHalf = this.rutSpan / 2;
    this.heightGridRes = this.isFreeRoam ? 256 : 224;
    this.seedOffX = ((level.seed * 13) % 97) * 2.1;
    this.seedOffZ = ((level.seed * 29) % 89) * 2.3;

    const controlPts = level.controlPts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    this.startPt = controlPts[0];
    this.endPt = controlPts[controlPts.length - 1];
    this.curve = new THREE.CatmullRomCurve3(controlPts, false, 'catmullrom', 0.45);
    this.totalLength = this.curve.getLength();

    if (this.isFreeRoam) {
      this.initFreeRoamWorld();
    } else {
      for (let i = 0; i <= this.coarseCount; i++) {
        const s = i / this.coarseCount;
        const p = this.curve.getPointAt(s);
        const t = this.curve.getTangentAt(s);
        const lenXZ = Math.hypot(t.x, t.z) || 1;
        const tx = t.x / lenXZ;
        const tz = t.z / lenXZ;
        const nx = -tz;
        const nz = tx;

        let width = 7.6;
        if (s < 0.08 || s > 0.92) width = 10.2;
        else if (this.getZoneMudIntensity(s) > 0.4) width = 9.6;

        this.samples.push({ x: p.x, y: p.y, z: p.z, tx, tz, nx, nz, s, width });
      }
    }

    // Build bridges directly along the trail spline
    level.bridgeS.forEach((brS) => {
      const brP = this.curve.getPointAt(brS);
      const brT = this.curve.getTangentAt(brS);
      const brLenXZ = Math.hypot(brT.x, brT.z) || 1;
      this.bridges.push({
        x: brP.x,
        z: brP.z,
        dirX: brT.x / brLenXZ,
        dirZ: brT.z / brLenXZ,
        length: 22,
        width: 5.4,
        deckY: brP.y + 0.62,
        startS: Math.max(0.02, brS - 0.035),
        endS: Math.min(0.98, brS + 0.035),
      });
    });

    // Build water & mud pit zones directly aligned to trail spline
    level.waterZones.forEach((wz) => {
      const p = this.curve.getPointAt(clamp(wz.s, 0.05, 0.95));
      const t = this.curve.getTangentAt(clamp(wz.s, 0.05, 0.95));
      const lenXZ = Math.hypot(t.x, t.z) || 1;
      const tx = t.x / lenXZ;
      const tz = t.z / lenXZ;
      const nx = -tz;
      const nz = tx;
      const off = wz.offsetLat ?? 0;
      const cx = p.x + nx * off;
      const cz = p.z + nz * off;
      const rot = wz.surfaceLift !== undefined
        ? Math.atan2(tx, tz) + Math.PI / 2 // perpendicular creek crossing under bridge
        : Math.atan2(tx, tz);
      const waterY = p.y + (wz.surfaceLift !== undefined ? wz.surfaceLift : wz.isMudPit ? -0.14 : -0.08);
      this.waterZones.push({
        x: cx,
        z: cz,
        radiusX: wz.radiusX,
        radiusZ: wz.radiusZ,
        rotation: rot,
        waterY,
        isMudPit: wz.isMudPit,
        carveDepth: wz.carveDepth,
      });
    });

    // Build 8 evenly spaced named checkpoint gates
    const cpStops = [0.10, 0.22, 0.35, 0.48, 0.61, 0.74, 0.87, 0.988];
    cpStops.forEach((s, idx) => {
      const p = this.curve.getPointAt(s);
      const t = this.curve.getTangentAt(s);
      const len = Math.hypot(t.x, t.z) || 1;
      this.checkpoints.push({
        id: idx,
        name: level.checkpointNames[idx] ?? `Gate ${idx + 1}`,
        s,
        x: p.x,
        z: p.z,
        dirX: t.x / len,
        dirZ: t.z / len,
        width: idx === cpStops.length - 1 ? 10.5 : 8.6,
      });
    });

    // Rut overlay canvas
    this.rutCanvas = document.createElement('canvas');
    this.rutCanvas.width = 512;
    this.rutCanvas.height = 512;
    this.rutCtx = this.rutCanvas.getContext('2d')!;
    this.rutCtx.clearRect(0, 0, 512, 512);
    this.rutTexture = new THREE.CanvasTexture(this.rutCanvas);
    this.rutTexture.colorSpace = THREE.SRGBColorSpace;
    this.rutTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.rutTexture.wrapT = THREE.ClampToEdgeWrapping;

    // Pre-bake height LUT
    const res = this.heightGridRes;
    this.heightGrid = new Float32Array(res * res);
    for (let gz = 0; gz < res; gz++) {
      const wz = -this.worldHalf + (gz / (res - 1)) * this.worldSize;
      for (let gx = 0; gx < res; gx++) {
        const wx = -this.worldHalf + (gx / (res - 1)) * this.worldSize;
        this.heightGrid[gz * res + gx] = this.computeRawBaseGroundHeight(wx, wz);
      }
    }
    this.heightGridReady = true;
  }

  private initFreeRoamWorld(): void {
    // 1. Central Hub Ring Road (radius 192m) linking all 10 biomes seamlessly
    const ringCount = 64;
    for (let i = 0; i < ringCount; i++) {
      const a = (i / ringCount) * Math.PI * 2;
      const x = Math.cos(a) * RING_ROAD_RADIUS;
      const z = Math.sin(a) * RING_ROAD_RADIUS;
      const tx = -Math.sin(a);
      const tz = Math.cos(a);
      this.hubRingSamples.push({
        x,
        y: 1.4,
        z,
        tx,
        tz,
        nx: -tz,
        nz: tx,
        s: i / ringCount,
        width: 9.2,
      });
    }

    // 2. Transform all 10 classic levels into sector zones evenly placed around ZONE_RING_RADIUS
    const nZones = CLASSIC_LEVELS.length;
    const subScale = 0.42;
    for (let idx = 0; idx < nZones; idx++) {
      const src = CLASSIC_LEVELS[idx];
      const angle = -Math.PI / 2 + (idx / nZones) * Math.PI * 2;
      const cx = Math.cos(angle) * ZONE_RING_RADIUS;
      const cz = Math.sin(angle) * ZONE_RING_RADIUS;

      // Rotate each sub-trail so its entrance controlPts[0] points back toward the Central Hub (0,0)
      const startOrigX = src.controlPts[0][0];
      const startOrigZ = src.controlPts[0][2];
      const startOrigAng = Math.atan2(startOrigZ, startOrigX);
      const inwardAng = angle + Math.PI;
      const rot = inwardAng - startOrigAng;
      const cosR = Math.cos(rot);
      const sinR = Math.sin(rot);

      const transformedPts = src.controlPts.map(([ox, oy, oz]) => {
        const sx = ox * subScale;
        const sz = oz * subScale;
        const rx = sx * cosR - sz * sinR + cx;
        const rz = sx * sinR + sz * cosR + cz;
        const ry = 1.2 + Math.max(-0.5, (oy - 1.0) * 0.56);
        return new THREE.Vector3(rx, ry, rz);
      });

      const subCurve = new THREE.CatmullRomCurve3(transformedPts, false, 'catmullrom', 0.45);
      const samples: FreeRoamZone['samples'] = [];
      const segs = 46;
      const [rkA, rkB] = src.rockZone;
      const mudIntensityAt = (sVal: number): number => {
        let best = 0;
        for (let m = 0; m < src.mudZones.length; m++) {
          const [a, b, inten] = src.mudZones[m];
          if (sVal >= a && sVal <= b && inten > best) best = inten;
        }
        return best;
      };

      for (let i = 0; i <= segs; i++) {
        const sVal = i / segs;
        const p = subCurve.getPointAt(sVal);
        const t = subCurve.getTangentAt(sVal);
        const lenXZ = Math.hypot(t.x, t.z) || 1;
        const tx = t.x / lenXZ;
        const tz = t.z / lenXZ;
        const mudInt = mudIntensityAt(sVal);
        samples.push({
          x: p.x,
          y: p.y,
          z: p.z,
          tx,
          tz,
          nx: -tz,
          nz: tx,
          s: sVal,
          width: mudInt > 0.4 ? 9.0 : 7.8,
          mudInt,
          isRock: sVal > rkA && sVal < rkB,
        });
      }

      // Add radial dirt spoke from Hub straight toward zone entrance
      const entryP = subCurve.getPointAt(0.0);
      const entryT = subCurve.getTangentAt(0.0);
      const eLen = Math.hypot(entryP.x, entryP.z) || 1;
      this.hubSpokeDirs.push({ ux: entryP.x / eLen, uz: entryP.z / eLen, endR: eLen + 10 });

      // Copy bridges from each real level into Free Roam
      src.bridgeS.forEach((brS) => {
        const brP = subCurve.getPointAt(brS);
        const brT = subCurve.getTangentAt(brS);
        const brLenXZ = Math.hypot(brT.x, brT.z) || 1;
        this.bridges.push({
          x: brP.x,
          z: brP.z,
          dirX: brT.x / brLenXZ,
          dirZ: brT.z / brLenXZ,
          length: 18,
          width: 5.4,
          deckY: brP.y + 0.58,
          startS: Math.max(0.02, brS - 0.04),
          endS: Math.min(0.98, brS + 0.04),
        });
      });

      // Copy scaled water zones & mud pits tagged with each biome's water color
      src.waterZones.forEach((wz) => {
        const p = subCurve.getPointAt(clamp(wz.s, 0.06, 0.94));
        const t = subCurve.getTangentAt(clamp(wz.s, 0.06, 0.94));
        const lenXZ = Math.hypot(t.x, t.z) || 1;
        const tx = t.x / lenXZ;
        const tz = t.z / lenXZ;
        const nx = -tz;
        const nz = tx;
        const off = (wz.offsetLat ?? 0) * 0.55;
        const wx = p.x + nx * off;
        const wzPos = p.z + nz * off;
        const wzRot = wz.surfaceLift !== undefined
          ? Math.atan2(tx, tz) + Math.PI / 2
          : Math.atan2(tx, tz);
        const waterY = p.y + (wz.surfaceLift !== undefined ? wz.surfaceLift * 0.85 : wz.isMudPit ? -0.14 : -0.08);
        this.waterZones.push({
          x: wx,
          z: wzPos,
          radiusX: wz.surfaceLift !== undefined ? wz.radiusX * 0.72 : wz.radiusX * 0.78,
          radiusZ: wz.radiusZ * 0.78,
          rotation: wzRot,
          waterY,
          isMudPit: wz.isMudPit,
          carveDepth: wz.carveDepth * 0.85,
          tintHex: wz.isMudPit ? src.palette.mudWaterColor : src.palette.waterColor,
        });
      });

      const peakP = subCurve.getPointAt(0.98);
      this.freeRoamZones.push({
        levelId: src.id,
        code: src.code,
        name: src.name,
        region: src.region,
        difficulty: src.difficulty,
        cx,
        cz,
        angle,
        entryX: entryP.x,
        entryZ: entryP.z,
        entryYaw: Math.atan2(-entryT.x, -entryT.z),
        peakX: peakP.x,
        peakZ: peakP.z,
        palette: src.palette,
        mudMultiplier: src.mudMultiplier,
        hillScale: src.hillScale,
        rockZone: src.rockZone,
        mudZones: src.mudZones,
        samples,
      });
    }

    // Add 1 reference sample list so legacy callers like findNearestTrail / spawn work cleanly
    this.samples.push(...this.hubRingSamples);
  }

  public getFreeRoamZoneAt(x: number, z: number): FreeRoamZone | null {
    if (!this.isFreeRoam) return null;
    const distFromOrigin = Math.hypot(x, z);
    if (distFromOrigin < 178) return null;
    let best: FreeRoamZone | null = null;
    let bestD2 = Infinity;
    for (let i = 0; i < this.freeRoamZones.length; i++) {
      const zObj = this.freeRoamZones[i];
      const d2 = (x - zObj.cx) ** 2 + (z - zObj.cz) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = zObj;
      }
    }
    return best;
  }

  public getFreeRoamPaletteAt(x: number, z: number): LevelPalette {
    const zObj = this.getFreeRoamZoneAt(x, z);
    return zObj ? zObj.palette : this.level.palette;
  }

  public getZoneSpawn(levelId: number): { x: number; y: number; z: number; yaw: number } {
    if (!this.isFreeRoam) return this.getSpawnTransform();
    if (levelId < 0) return this.getSpawnTransform();
    const zObj = this.freeRoamZones.find((z) => z.levelId === levelId);
    if (!zObj) return this.getSpawnTransform();
    const h = this.getSurfaceInfo(zObj.entryX, zObj.entryZ).height;
    return { x: zObj.entryX, y: h + 1.3, z: zObj.entryZ, yaw: zObj.entryYaw };
  }

  private getZoneMudIntensity(s: number): number {
    let best = 0;
    for (let i = 0; i < this.level.mudZones.length; i++) {
      const [a, b, intensity] = this.level.mudZones[i];
      if (s >= a && s <= b) {
        if (intensity > best) best = intensity;
      }
    }
    return best;
  }

  public clearRuts(): void {
    this.rutData.fill(0);
    this.rutCtx.clearRect(0, 0, 512, 512);
    this.rutTexture.needsUpdate = true;
    this.rutDirty = false;
  }

  public findNearestTrail(x: number, z: number): {
    sample: TrailSample;
    dist: number;
    lateral: number;
    distSq: number;
    mudInt?: number;
    isRock?: boolean;
    zone?: FreeRoamZone | null;
  } {
    if (this.isFreeRoam) {
      let bestSample: TrailSample = this.hubRingSamples[0];
      let bestD2 = Infinity;
      let bestMudInt = 0;
      let bestIsRock = false;
      let bestZone: FreeRoamZone | null = null;

      // Check Ring Road quickly via angle index
      const rOrigin = Math.hypot(x, z);
      const ringDist = Math.abs(rOrigin - RING_ROAD_RADIUS);
      if (ringDist < 55) {
        const ang = (Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2);
        const idx = Math.round((ang / (Math.PI * 2)) * this.hubRingSamples.length) % this.hubRingSamples.length;
        const s = this.hubRingSamples[idx];
        const d2 = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestSample = s;
        }
      }

      // Check closest spoke road connecting Hub to each zone entrance
      if (rOrigin > 14 && rOrigin < 330) {
        for (let i = 0; i < this.hubSpokeDirs.length; i++) {
          const sp = this.hubSpokeDirs[i];
          const proj = x * sp.ux + z * sp.uz;
          if (proj < 14 || proj > sp.endR) continue;
          const sx = sp.ux * proj;
          const sz = sp.uz * proj;
          const d2 = (x - sx) ** 2 + (z - sz) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestSample = {
              x: sx,
              y: 1.35,
              z: sz,
              tx: sp.ux,
              tz: sp.uz,
              nx: -sp.uz,
              nz: sp.ux,
              s: 0.5,
              width: 8.6,
            };
            bestMudInt = 0;
            bestIsRock = false;
            bestZone = null;
          }
        }
      }

      // Check only the closest 2 biome sub-trails for fast O(1) lookup
      let z1 = 0;
      let z1D = Infinity;
      let z2 = -1;
      let z2D = Infinity;
      for (let i = 0; i < this.freeRoamZones.length; i++) {
        const zObj = this.freeRoamZones[i];
        const d = (x - zObj.cx) ** 2 + (z - zObj.cz) ** 2;
        if (d < z1D) {
          z2D = z1D;
          z2 = z1;
          z1D = d;
          z1 = i;
        } else if (d < z2D) {
          z2D = d;
          z2 = i;
        }
      }
      const candidates = z2 >= 0 && z2D < 260 * 260 ? [z1, z2] : [z1];
      for (let c = 0; c < candidates.length; c++) {
        const zObj = this.freeRoamZones[candidates[c]];
        if (!zObj) continue;
        const arr = zObj.samples;
        for (let i = 0; i < arr.length; i++) {
          const s = arr[i];
          const d2 = (x - s.x) ** 2 + (z - s.z) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestSample = s;
            bestMudInt = s.mudInt;
            bestIsRock = s.isRock;
            bestZone = zObj;
          }
        }
      }

      const dx = x - bestSample.x;
      const dz = z - bestSample.z;
      const lateral = dx * bestSample.nx + dz * bestSample.nz;
      return {
        sample: bestSample,
        dist: Math.sqrt(bestD2),
        lateral,
        distSq: bestD2,
        mudInt: bestMudInt,
        isRock: bestIsRock,
        zone: bestZone,
      };
    }

    let bestIdx = 0;
    let bestD2 = Infinity;
    for (let i = 0; i <= this.coarseCount; i += 2) {
      const s = this.samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    const lo = Math.max(0, bestIdx - 2);
    const hi = Math.min(this.coarseCount, bestIdx + 2);
    for (let i = lo; i <= hi; i++) {
      const s = this.samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    const sample = this.samples[bestIdx];
    const dx = x - sample.x;
    const dz = z - sample.z;
    const lateral = dx * sample.nx + dz * sample.nz;
    return { sample, dist: Math.sqrt(bestD2), lateral, distSq: bestD2 };
  }

  public getBridgeAt(x: number, z: number): BridgeDef | null {
    for (let i = 0; i < this.bridges.length; i++) {
      const b = this.bridges[i];
      const dx = x - b.x;
      const dz = z - b.z;
      const along = dx * b.dirX + dz * b.dirZ;
      const across = -dx * b.dirZ + dz * b.dirX;
      if (Math.abs(along) <= b.length * 0.52 && Math.abs(across) <= b.width * 0.52) {
        return b;
      }
    }
    return null;
  }

  public getWaterDepthAt(x: number, z: number, groundY: number): { depth: number; isMudPit: boolean } {
    let bestDepth = 0;
    let isMud = false;
    for (let i = 0; i < this.waterZones.length; i++) {
      const wz = this.waterZones[i];
      const dx = x - wz.x;
      const dz = z - wz.z;
      const cos = Math.cos(-wz.rotation);
      const sin = Math.sin(-wz.rotation);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const ex = lx / wz.radiusX;
      const ez = lz / wz.radiusZ;
      if (ex * ex + ez * ez <= 1.0) {
        const d = wz.waterY - groundY;
        if (d > bestDepth) {
          bestDepth = d;
          isMud = wz.isMudPit;
        }
      }
    }
    return { depth: Math.max(0, bestDepth), isMudPit: isMud };
  }

  public getRutDepth(x: number, z: number): number {
    const u = (x + this.rutHalf) / this.rutSpan;
    const v = (z + this.rutHalf) / this.rutSpan;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return 0;
    const gx = Math.floor(u * (RUT_GRID_RES - 1));
    const gz = Math.floor(v * (RUT_GRID_RES - 1));
    return this.rutData[gz * RUT_GRID_RES + gx];
  }

  public carveRut(x: number, z: number, depthAdd: number, mudiness: number, wheelSlip: number): void {
    if (this.customMap) return;
    const u = (x + this.rutHalf) / this.rutSpan;
    const v = (z + this.rutHalf) / this.rutSpan;
    if (u < 0.01 || u >= 0.99 || v < 0.01 || v >= 0.99) return;
    if (mudiness < 0.12) return;

    const gx = Math.round(u * (RUT_GRID_RES - 1));
    const gz = Math.round(v * (RUT_GRID_RES - 1));
    const maxRut = 0.30 * clamp(mudiness + 0.15, 0.2, 1.0);
    const idx = gz * RUT_GRID_RES + gx;
    this.rutData[idx] = Math.min(maxRut, this.rutData[idx] + depthAdd);
    const sideAdd = depthAdd * 0.45;
    if (gx > 0) this.rutData[idx - 1] = Math.min(maxRut, this.rutData[idx - 1] + sideAdd);
    if (gx < RUT_GRID_RES - 1) this.rutData[idx + 1] = Math.min(maxRut, this.rutData[idx + 1] + sideAdd);
    if (gz > 0) this.rutData[idx - RUT_GRID_RES] = Math.min(maxRut, this.rutData[idx - RUT_GRID_RES] + sideAdd);
    if (gz < RUT_GRID_RES - 1) this.rutData[idx + RUT_GRID_RES] = Math.min(maxRut, this.rutData[idx + RUT_GRID_RES] + sideAdd);

    const cx = u * this.rutCanvas.width;
    const cy = v * this.rutCanvas.height;
    const radius = 1.9 + mudiness * 1.4 + wheelSlip * 0.7;
    const alpha = Math.min(0.42, 0.09 + mudiness * 0.16 + wheelSlip * 0.12);
    this.rutCtx.fillStyle = `rgba(26, 17, 10, ${alpha.toFixed(3)})`;
    this.rutCtx.beginPath();
    this.rutCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    this.rutCtx.fill();
    this.rutDirty = true;
  }

  public flushRutTexture(dt: number): void {
    if (!this.rutDirty) return;
    this.rutDirtyTimer += dt;
    if (this.rutDirtyTimer >= 0.14) {
      this.rutTexture.needsUpdate = true;
      this.rutDirty = false;
      this.rutDirtyTimer = 0;
    }
  }

  public getBaseGroundHeight(x: number, z: number): number {
    if (!this.heightGridReady) {
      return this.computeRawBaseGroundHeight(x, z);
    }
    const res = this.heightGridRes;
    const fx = ((x + this.worldHalf) / this.worldSize) * (res - 1);
    const fz = ((z + this.worldHalf) / this.worldSize) * (res - 1);
    if (fx <= 0 || fx >= res - 1 || fz <= 0 || fz >= res - 1) {
      return this.computeRawBaseGroundHeight(x, z);
    }
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const tx = fx - x0;
    const tz = fz - z0;
    const row0 = z0 * res + x0;
    const row1 = row0 + res;
    const h00 = this.heightGrid[row0];
    const h10 = this.heightGrid[row0 + 1];
    const h01 = this.heightGrid[row1];
    const h11 = this.heightGrid[row1 + 1];
    return (h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz;
  }

  private computeRawBaseGroundHeight(x: number, z: number): number {
    const nearest = this.findNearestTrail(x, z);
    const { sample, dist, lateral } = nearest;
    const sx = x + this.seedOffX;
    const sz = z + this.seedOffZ;

    const hillScale = this.isFreeRoam ? (nearest.zone?.hillScale ?? 0.85) : this.level.hillScale;
    const macro = fbm(sx * 0.011, sz * 0.011, 4) * 9.0 * hillScale;
    const detail = fbm(sx * 0.045, sz * 0.045, 3) * 1.45;
    const micro = noise2(sx * 0.16, sz * 0.16) * 0.28 - 0.14;

    const halfW = sample.width * 0.5;
    const trailBlend = 1 - smoothstep(halfW * 0.75, halfW * 2.5, dist);

    let crown = 0;
    const inMudSection = this.isFreeRoam
      ? (nearest.mudInt ?? 0) > 0.3
      : this.getZoneMudIntensity(sample.s) > 0.3;
    if (dist < halfW) {
      const normLat = Math.abs(lateral) / halfW;
      const naturalRut = Math.exp(-Math.pow((Math.abs(lateral) - 1.05) / 0.55, 2));
      crown = normLat * normLat * 0.42 - (inMudSection ? naturalRut * 0.19 : 0);
    }

    // Carve water zones & mud pits cleanly based on spline-aligned waterZones
    let zoneCarve = 0;
    for (let i = 0; i < this.waterZones.length; i++) {
      const wz = this.waterZones[i];
      const dx = x - wz.x;
      const dz = z - wz.z;
      const maxR = Math.max(wz.radiusX, wz.radiusZ) * 1.35;
      if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue;
      const cos = Math.cos(-wz.rotation);
      const sin = Math.sin(-wz.rotation);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const dEll = Math.hypot(lx / wz.radiusX, lz / wz.radiusZ);
      if (dEll < 1.32) {
        zoneCarve -= (1 - smoothstep(0.18, 1.28, dEll)) * wz.carveDepth;
      }
    }

    // Rock crawl articulation moguls
    let mogul = 0;
    if (this.isFreeRoam) {
      if (nearest.isRock && dist < halfW * 1.15) {
        const m1 = Math.sin(sx * 0.42 + sz * 0.35) * Math.cos(sz * 0.3 - sx * 0.18);
        mogul = m1 * 0.32;
      }
    } else {
      const [rA, rB] = this.level.rockZone;
      if (sample.s > rA && sample.s < rB && dist < halfW * 1.15) {
        const m1 = Math.sin(sx * 0.42 + sz * 0.35) * Math.cos(sz * 0.3 - sx * 0.18);
        const mWeight = smoothstep(rA, rA + 0.03, sample.s) * (1 - smoothstep(rB - 0.03, rB, sample.s));
        mogul = m1 * 0.36 * mWeight;
      }
    }

    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    const ridgeRise = smoothstep(this.worldHalf - 62, this.worldHalf - 4, edgeDist) * (28 + Math.max(0, macro) * 1.1);

    const offTrailY = sample.y + 0.65 + (dist - halfW) * 0.14 + macro * 0.52 + detail;
    const onTrailY = sample.y + crown + detail * 0.16 + micro + mogul;
    let h = offTrailY * (1 - trailBlend) + onTrailY * trailBlend;

    if (this.isFreeRoam) {
      // Gentle flat Central Hub staging plaza at (0, 0)
      const dHub = Math.hypot(x, z);
      if (dHub < 32) {
        const f = 1 - smoothstep(12, 32, dHub);
        h = h * (1 - f) + 1.35 * f;
      }
    } else {
      // Gentle flat staging pads at start & summit
      const dStart = Math.hypot(x - this.startPt.x, z - this.startPt.z);
      if (dStart < 14) {
        const f = 1 - smoothstep(5, 14, dStart);
        h = h * (1 - f) + this.startPt.y * f;
      }
      const dEnd = Math.hypot(x - this.endPt.x, z - this.endPt.z);
      if (dEnd < 16) {
        const f = 1 - smoothstep(6, 16, dEnd);
        h = h * (1 - f) + this.endPt.y * f;
      }
    }

    return h + zoneCarve + ridgeRise;
  }

  public getSurfaceInfo(x: number, z: number): SurfaceInfo {
    if (this.customMap) {
      const s = this.customMap.sampleGround(x, z);
      const slope = 1 - s.ny;
      const waterDepth =
        this.customMap.waterY !== null ? Math.max(0, this.customMap.waterY - s.y) : 0;

      const mudPatch = fbm(x * 0.045, z * 0.045, 2) * 0.5 + 0.5;
      let surface: SurfaceType = 'grass';
      let mudDepth = 0;
      let grip = 0.84;
      let drag = 0.025;

      if (waterDepth > 0.05) {
        surface = 'water';
        grip = 0.58;
        drag = 0.055 + Math.min(0.18, waterDepth * 0.2);
        mudDepth = Math.min(0.85, 0.35 + waterDepth * 0.35);
      } else if (slope > 0.22) {
        surface = 'rock';
        grip = 0.92;
        drag = 0.02;
      } else if (this.customMap.waterY !== null && s.y < this.customMap.waterY + 1.4) {
        surface = 'mud';
        mudDepth = clamp((0.42 + mudPatch * 0.44) * this.mudDepthScale, 0, 1);
        grip = 0.62 - mudDepth * 0.3;
        drag = 0.045 + mudDepth * 0.14;
      } else if (mudPatch > 0.66) {
        surface = 'mud';
        mudDepth = clamp((mudPatch - 0.58) * 1.45 * this.mudDepthScale, 0, 1);
        grip = 0.64 - Math.min(0.32, mudDepth * 0.3);
        drag = 0.04 + mudDepth * 0.12;
      } else if (mudPatch > 0.42) {
        surface = 'dirt';
        grip = 0.88;
        drag = 0.022;
      }

      return { height: s.y, baseHeight: s.y, surface, mudDepth, grip, drag, waterDepth, rutDepth: 0 };
    }

    const baseHeight = this.getBaseGroundHeight(x, z);
    const bridge = this.getBridgeAt(x, z);
    if (bridge) {
      return {
        height: bridge.deckY,
        baseHeight,
        surface: 'bridge',
        mudDepth: 0,
        grip: 0.92,
        drag: 0.015,
        waterDepth: 0,
        rutDepth: 0,
      };
    }

    const nearest = this.findNearestTrail(x, z);
    const { sample, dist } = nearest;
    const halfW = sample.width * 0.5;
    const { depth: waterDepth, isMudPit } = this.getWaterDepthAt(x, z, baseHeight);
    const rutDepth = this.getRutDepth(x, z);

    const patchNoise = fbm((x + this.seedOffX) * 0.085, (z + this.seedOffZ) * 0.085, 2) * 0.5 + 0.5;
    let mudDepth = 0;

    if (dist < halfW * 1.15) {
      const zInt = this.isFreeRoam ? (nearest.mudInt ?? 0) : this.getZoneMudIntensity(sample.s);
      const mudMul = this.isFreeRoam ? (nearest.zone?.mudMultiplier ?? 0.65) : this.level.mudMultiplier;
      if (zInt > 0) {
        mudDepth = (0.34 + patchNoise * 0.5) * zInt * mudMul;
      } else {
        mudDepth = Math.max(0, (patchNoise - 0.58) * 0.6) * mudMul;
      }
    }
    if (isMudPit && waterDepth > 0.01) {
      mudDepth = Math.max(mudDepth, clamp(0.65 + waterDepth * 0.55, 0.55, 1.0));
    }
    mudDepth = clamp(mudDepth * this.mudDepthScale, 0, 1);

    let surface: SurfaceType = 'grass';
    let grip = 0.82;
    let drag = 0.025;
    const [rA, rB] = this.level.rockZone;
    const onRockTrail = this.isFreeRoam
      ? !!nearest.isRock && dist < halfW * 1.12
      : sample.s > rA && sample.s < rB && dist < halfW * 1.12;

    if (waterDepth > 0.06 && !isMudPit) {
      surface = 'water';
      grip = 0.58;
      drag = 0.055 + Math.min(0.18, waterDepth * 0.22);
      mudDepth = Math.max(mudDepth, 0.22);
    } else if (mudDepth >= 0.28) {
      surface = 'mud';
      grip = 0.62 - mudDepth * 0.34;
      drag = 0.045 + mudDepth * 0.17;
    } else if (onRockTrail) {
      surface = 'rock';
      grip = 0.95;
      drag = 0.02;
    } else if (dist < halfW * 1.05 || (this.isFreeRoam && Math.hypot(x, z) < 18)) {
      surface = 'dirt';
      grip = 0.88 - mudDepth * 0.2;
      drag = 0.022 + mudDepth * 0.04;
    } else {
      surface = 'grass';
      grip = 0.72;
      drag = 0.036;
    }

    return {
      height: baseHeight - rutDepth * 0.75,
      baseHeight,
      surface,
      mudDepth,
      grip,
      drag,
      waterDepth,
      rutDepth,
    };
  }

  public getGroundNormal(x: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
    if (this.customMap) {
      const s = this.customMap.sampleGround(x, z);
      return target.set(s.nx, s.ny, s.nz).normalize();
    }
    const eps = 0.5;
    const hL = this.getSurfaceInfo(x - eps, z).height;
    const hR = this.getSurfaceInfo(x + eps, z).height;
    const hD = this.getSurfaceInfo(x, z - eps).height;
    const hU = this.getSurfaceInfo(x, z + eps).height;
    return target.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public getBounds(): { cx: number; cz: number; half: number } {
    if (this.customMap) {
      return { cx: this.customMap.centerX, cz: this.customMap.centerZ, half: this.customMap.boundsHalf };
    }
    return { cx: 0, cz: 0, half: this.worldHalf - 34 };
  }

  public getTrailPointAt(s: number): THREE.Vector3 {
    return this.curve.getPointAt(clamp(s, 0, 1));
  }

  public getTrailTangentAt(s: number): THREE.Vector3 {
    return this.curve.getTangentAt(clamp(s, 0, 1));
  }

  public getSpawnTransform(): { x: number; y: number; z: number; yaw: number } {
    if (this.customMap) {
      return this.customMap.getSpawn();
    }
    if (this.isFreeRoam) {
      const info = this.getSurfaceInfo(0, 0);
      return { x: 0, y: info.height + 1.3, z: 0, yaw: 0 };
    }
    const p = this.curve.getPointAt(0.012);
    const t = this.curve.getTangentAt(0.012);
    const info = this.getSurfaceInfo(p.x, p.z);
    const yaw = Math.atan2(-t.x, -t.z);
    return { x: p.x, y: info.height + 1.25, z: p.z, yaw };
  }

  public buildGeometry(segments = 144): THREE.PlaneGeometry {
    const segs = this.isFreeRoam ? Math.max(segments, 168) : segments;
    const geo = new THREE.PlaneGeometry(this.worldSize, this.worldSize, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const pal = this.level.palette;

    // Pre-parse palettes for fast per-vertex biome blending on Free Roam
    const zoneColors = this.isFreeRoam
      ? this.freeRoamZones.map((z) => ({
          cx: z.cx,
          cz: z.cz,
          grass: new THREE.Color(z.palette.grass),
          forest: new THREE.Color(z.palette.forest),
          dirt: new THREE.Color(z.palette.dirt),
          mud: new THREE.Color(z.palette.mud),
          deepMud: new THREE.Color(z.palette.deepMud),
          rock: new THREE.Color(z.palette.rock),
          gravel: new THREE.Color(z.palette.gravel),
        }))
      : [];

    const colGrass = new THREE.Color(pal.grass);
    const colForest = new THREE.Color(pal.forest);
    const colDirt = new THREE.Color(pal.dirt);
    const colMud = new THREE.Color(pal.mud);
    const colDeepMud = new THREE.Color(pal.deepMud);
    const colRock = new THREE.Color(pal.rock);
    const colGravel = new THREE.Color(pal.gravel);
    const tmp = new THREE.Color();
    const blGrass = new THREE.Color();
    const blForest = new THREE.Color();
    const blDirt = new THREE.Color();
    const blMud = new THREE.Color();
    const blDeepMud = new THREE.Color();
    const blRock = new THREE.Color();
    const blGravel = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const info = this.getSurfaceInfo(x, z);
      const h = info.baseHeight;
      pos.setY(i, h);

      let cGrass = colGrass;
      let cForest = colForest;
      let cDirt = colDirt;
      let cMud = colMud;
      let cDeepMud = colDeepMud;
      let cRock = colRock;
      let cGravel = colGravel;

      if (this.isFreeRoam && zoneColors.length > 0) {
        // Smoothly blend all 10 biome palettes + Central Hub PNW palette
        let wSum = 1 / (x * x + z * z + 18000);
        blGrass.copy(colGrass).multiplyScalar(wSum);
        blForest.copy(colForest).multiplyScalar(wSum);
        blDirt.copy(colDirt).multiplyScalar(wSum);
        blMud.copy(colMud).multiplyScalar(wSum);
        blDeepMud.copy(colDeepMud).multiplyScalar(wSum);
        blRock.copy(colRock).multiplyScalar(wSum);
        blGravel.copy(colGravel).multiplyScalar(wSum);

        for (let zi = 0; zi < zoneColors.length; zi++) {
          const zc = zoneColors[zi];
          const dx = x - zc.cx;
          const dz = z - zc.cz;
          const d2 = dx * dx + dz * dz;
          const w = 1 / (d2 * d2 * 0.000018 + 6500);
          wSum += w;
          blGrass.r += zc.grass.r * w; blGrass.g += zc.grass.g * w; blGrass.b += zc.grass.b * w;
          blForest.r += zc.forest.r * w; blForest.g += zc.forest.g * w; blForest.b += zc.forest.b * w;
          blDirt.r += zc.dirt.r * w; blDirt.g += zc.dirt.g * w; blDirt.b += zc.dirt.b * w;
          blMud.r += zc.mud.r * w; blMud.g += zc.mud.g * w; blMud.b += zc.mud.b * w;
          blDeepMud.r += zc.deepMud.r * w; blDeepMud.g += zc.deepMud.g * w; blDeepMud.b += zc.deepMud.b * w;
          blRock.r += zc.rock.r * w; blRock.g += zc.rock.g * w; blRock.b += zc.rock.b * w;
          blGravel.r += zc.gravel.r * w; blGravel.g += zc.gravel.g * w; blGravel.b += zc.gravel.b * w;
        }
        const inv = 1 / wSum;
        blGrass.multiplyScalar(inv);
        blForest.multiplyScalar(inv);
        blDirt.multiplyScalar(inv);
        blMud.multiplyScalar(inv);
        blDeepMud.multiplyScalar(inv);
        blRock.multiplyScalar(inv);
        blGravel.multiplyScalar(inv);
        cGrass = blGrass; cForest = blForest; cDirt = blDirt;
        cMud = blMud; cDeepMud = blDeepMud; cRock = blRock; cGravel = blGravel;
      }

      const n = noise2((x + this.seedOffX) * 0.11, (z + this.seedOffZ) * 0.11);
      const edgeDist = Math.max(Math.abs(x), Math.abs(z));

      if (edgeDist > this.worldHalf - 54 && h > 12) {
        tmp.copy(cRock).lerp(cForest, 0.25 + n * 0.2);
      } else if (info.surface === 'water') {
        tmp.copy(cGravel).lerp(cMud, 0.45);
      } else if (info.surface === 'mud') {
        tmp.copy(cMud).lerp(cDeepMud, smoothstep(0.42, 0.92, info.mudDepth));
      } else if (info.surface === 'rock') {
        tmp.copy(cRock).lerp(cDirt, 0.25 + n * 0.2);
      } else if (info.surface === 'dirt') {
        tmp.copy(cDirt).lerp(cMud, clamp(info.mudDepth * 1.4, 0, 0.7));
      } else {
        tmp.copy(cGrass).lerp(cForest, n * 0.65);
        const slope = Math.abs(this.getBaseGroundHeight(x + 1, z) - h) + Math.abs(this.getBaseGroundHeight(x, z + 1) - h);
        if (slope > 0.85) {
          tmp.lerp(cRock, clamp((slope - 0.85) * 0.75, 0, 0.75));
        }
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  public buildRutOverlayGeometry(segments = 88): THREE.PlaneGeometry {
    const segs = this.isFreeRoam ? 96 : segments;
    const geo = new THREE.PlaneGeometry(this.rutSpan, this.rutSpan, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.getBaseGroundHeight(x, z) + 0.03);
    }
    geo.computeVertexNormals();
    return geo;
  }
}
