import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface CustomGroundSample {
  y: number;
  nx: number;
  ny: number;
  nz: number;
  hit: boolean;
}

export interface LoadedCustomMap {
  name: string;
  scene: THREE.Group;
  terrainObj: THREE.Object3D;
  bounds: THREE.Box3;
  boundsHalf: number;
  centerX: number;
  centerZ: number;
  waterY: number | null;
  groundHeight: (x: number, z: number) => number;
  sampleGround: (x: number, z: number) => CustomGroundSample;
  getSpawn: () => { x: number; y: number; z: number; yaw: number };
  dispose: () => void;
}

const _ray = new THREE.Raycaster();
const _origin = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);
const _normalMatrix = new THREE.Matrix3();
const _hitNormal = new THREE.Vector3();

function findTerrainObject(root: THREE.Object3D): THREE.Object3D {
  const exact = root.getObjectByName('Terrain');
  if (exact) return exact;

  let namedMatch: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (namedMatch) return;
    if ((obj as THREE.Mesh).isMesh) {
      const n = obj.name.toLowerCase();
      if (n.includes('terrain') || n.includes('ground') || n.includes('island') || n.includes('landscape')) {
        namedMatch = obj;
      }
    }
  });
  if (namedMatch) return namedMatch;

  let bestMesh: THREE.Object3D = root;
  let bestArea = -1;
  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      tmpBox.setFromObject(mesh);
      tmpBox.getSize(tmpSize);
      const area = tmpSize.x * tmpSize.z;
      if (area > bestArea) {
        bestArea = area;
        bestMesh = mesh;
      }
    }
  });
  return bestMesh;
}

function findWaterLevel(root: THREE.Object3D): number | null {
  let waterY: number | null = null;
  const tmpBox = new THREE.Box3();
  root.traverse((obj) => {
    if (waterY !== null) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      const n = mesh.name.toLowerCase();
      if (n.includes('water') || n.includes('ocean') || n.includes('sea') || n.includes('river') || n.includes('lake')) {
        tmpBox.setFromObject(mesh);
        waterY = tmpBox.max.y;
      }
    }
  });
  return waterY;
}

function setupLoadedGltf(
  map: THREE.Group,
  name: string,
  maxAnisotropy: number,
  extraCleanup: () => void
): LoadedCustomMap {
  const aniso = Math.max(1, Math.min(8, maxAnisotropy || 4));

  // Optimize meshes & PBR textures for smooth FPS with crisp shadows
  map.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const lowerName = mesh.name.toLowerCase();
    const isWater = lowerName.includes('water') || lowerName.includes('ocean') || lowerName.includes('sea');
    mesh.castShadow = !isWater;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (!m) return;
      const std = m as THREE.MeshStandardMaterial;
      if ('envMapIntensity' in std && (std.envMapIntensity === undefined || std.envMapIntensity < 0.7)) {
        std.envMapIntensity = 0.9;
      }
      if (std.map) std.map.anisotropy = aniso;
      if (std.normalMap) std.normalMap.anisotropy = aniso;
      if (std.roughnessMap) std.roughnessMap.anisotropy = aniso;
    });
  });

  map.updateMatrixWorld(true);
  const ground = findTerrainObject(map);
  const waterY = findWaterLevel(map);

  const bounds = new THREE.Box3().setFromObject(ground);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bounds.getSize(size);
  bounds.getCenter(center);

  const rayStartY = Math.max(5000, bounds.max.y + 100);
  const boundsHalf = Math.max(40, Math.min(size.x, size.z) * 0.48);

  // Zero-GC numeric hash map cache (0.35m grid) for fast 120Hz wheel raycasting
  const cache = new Map<number, CustomGroundSample>();

  const sampleGround = (x: number, z: number): CustomGroundSample => {
    const qx = Math.round(x * 3) + 32768;
    const qz = Math.round(z * 3) + 32768;
    const key = qx * 65536 + qz;
    const hitCached = cache.get(key);
    if (hitCached) return hitCached;

    _origin.set(x, rayStartY, z);
    _ray.set(_origin, _down);
    const hits = _ray.intersectObject(ground, true);
    let sample: CustomGroundSample;

    if (hits.length > 0) {
      const hit = hits[0];
      if (hit.face) {
        _normalMatrix.getNormalMatrix(hit.object.matrixWorld);
        _hitNormal.copy(hit.face.normal).applyMatrix3(_normalMatrix).normalize();
        if (_hitNormal.y < 0) _hitNormal.negate();
        sample = {
          y: hit.point.y,
          nx: _hitNormal.x,
          ny: _hitNormal.y,
          nz: _hitNormal.z,
          hit: true,
        };
      } else {
        sample = { y: hit.point.y, nx: 0, ny: 1, nz: 0, hit: true };
      }
    } else {
      sample = { y: 0, nx: 0, ny: 1, nz: 0, hit: false };
    }

    if (cache.size > 30000) cache.clear();
    cache.set(key, sample);
    return sample;
  };

  const groundHeight = (x: number, z: number): number => sampleGround(x, z).y;

  const getSpawn = () => {
    const minDryY = waterY !== null ? waterY + 0.6 : -Infinity;
    const probes: Array<[number, number]> = [[center.x, center.z]];
    for (let r = 8; r <= Math.min(120, boundsHalf * 0.7); r += 10) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        probes.push([center.x + Math.cos(ang) * r, center.z + Math.sin(ang) * r]);
      }
    }
    for (const [px, pz] of probes) {
      const s = sampleGround(px, pz);
      if (s.hit && s.y >= minDryY && s.ny > 0.78) {
        return { x: px, y: s.y + 1.35, z: pz, yaw: 0 };
      }
    }
    const fallback = sampleGround(center.x, center.z);
    return { x: center.x, y: fallback.y + 1.5, z: center.z, yaw: 0 };
  };

  const dispose = () => {
    map.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (!m) return;
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        std.aoMap?.dispose();
        m.dispose();
      });
    });
    cache.clear();
    extraCleanup();
  };

  return {
    name,
    scene: map,
    terrainObj: ground,
    bounds,
    boundsHalf,
    centerX: center.x,
    centerZ: center.z,
    waterY,
    groundHeight,
    sampleGround,
    getSpawn,
    dispose,
  };
}

export async function loadCustomGlbMap(
  source: string | File,
  maxAnisotropy: number
): Promise<LoadedCustomMap> {
  const loader = new GLTFLoader();
  let objectUrl: string | null = null;
  let name = 'Custom Map';

  try {
    let url: string;
    if (typeof source === 'string') {
      url = source;
      name = source.split('/').pop() || source;
    } else {
      objectUrl = URL.createObjectURL(source);
      url = objectUrl;
      name = source.name;
    }

    const gltf = await loader.loadAsync(url);
    return setupLoadedGltf(gltf.scene, name, maxAnisotropy, () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    });
  } catch (err) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function loadCustomGlbFromBuffer(
  buffer: ArrayBuffer,
  name: string,
  maxAnisotropy: number
): Promise<LoadedCustomMap> {
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(buffer.slice(0), '', (res) => resolve(res), (err) => reject(err));
  });
  return setupLoadedGltf(gltf.scene, name, maxAnisotropy, () => {});
}
