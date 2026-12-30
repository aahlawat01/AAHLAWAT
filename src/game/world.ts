import * as THREE from 'three';
import type { ColliderObstacle, WinchAnchor } from './types';
import type { ProceduralTextureSet } from './textures';
import { OffroadTerrain } from './terrain';

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface CheckpointVisual {
  group: THREE.Group;
  bannerMat: THREE.MeshStandardMaterial;
  flagMesh: THREE.Mesh;
}

export interface WorldHandles {
  group: THREE.Group;
  colliders: ColliderObstacle[];
  winchAnchors: WinchAnchor[];
  checkpointVisuals: CheckpointVisual[];
  winchMarker: THREE.Group;
  update: (dt: number, elapsed: number, activeCheckpoint: number, candidateAnchor: WinchAnchor | null, attachedAnchor: WinchAnchor | null) => void;
  setSceneryVisible: (visible: boolean) => void;
  dispose: () => void;
}

export function buildWorld(terrain: OffroadTerrain, textures: ProceduralTextureSet): WorldHandles {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  const colliders: ColliderObstacle[] = [];
  const winchAnchors: WinchAnchor[] = [];
  const level = terrain.level;
  const pal = level.palette;
  const rand = seededRand(level.seed);
  let anchorId = 1;

  // 1. Main Vertex-Colored Terrain Mesh with full PBR Albedo + Tangent Normal + Roughness + AO
  const terrainGeo = track(terrain.buildGeometry(144));
  terrainGeo.setAttribute('uv2', terrainGeo.attributes.uv);
  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.terrainDetail,
      normalMap: textures.terrainNormal,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: textures.terrainRoughness,
      aoMap: textures.terrainAo,
      aoMapIntensity: 0.65,
      roughness: 0.96,
      metalness: 0.04,
      envMapIntensity: 0.85,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Dynamic Deformable Wet Mud-Rut Overlay Mesh (low roughness catches sun specular without heavy clearcoat pass)
  const rutGeo = track(terrain.buildRutOverlayGeometry(88));
  const rutMat = track(
    new THREE.MeshStandardMaterial({
      map: terrain.rutTexture,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      transparent: true,
      roughness: 0.16,
      metalness: 0.12,
      envMapIntensity: 1.35,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const rutMesh = new THREE.Mesh(rutGeo, rutMat);
  rutMesh.receiveShadow = true;
  rutMesh.renderOrder = 0;
  group.add(rutMesh);

  // 3. Water & Mud-Pit Glossy Surfaces with scrolling tangent-space normal ripples
  const waterMat = track(
    new THREE.MeshStandardMaterial({
      color: pal.waterColor,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.08,
      metalness: 0.18,
      envMapIntensity: 1.45,
      transparent: true,
      opacity: 0.84,
    })
  );
  const mudWaterMat = track(
    new THREE.MeshStandardMaterial({
      color: pal.mudWaterColor,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.14,
      metalness: 0.1,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.9,
    })
  );
  const unitDisc = track(new THREE.CircleGeometry(1, 32));
  unitDisc.rotateX(-Math.PI / 2);
  const waterMatCache = new Map<string, THREE.MeshStandardMaterial>();
  terrain.waterZones.forEach((wz) => {
    let mat = wz.isMudPit ? mudWaterMat : waterMat;
    if (terrain.isFreeRoam && wz.tintHex) {
      const key = `${wz.isMudPit ? 'm' : 'w'}_${wz.tintHex}`;
      let cached = waterMatCache.get(key);
      if (!cached) {
        cached = track(
          new THREE.MeshStandardMaterial({
            color: wz.tintHex,
            normalMap: textures.waterNormal,
            normalScale: new THREE.Vector2(wz.isMudPit ? 0.32 : 0.55, wz.isMudPit ? 0.32 : 0.55),
            roughness: wz.isMudPit ? 0.14 : 0.08,
            metalness: wz.isMudPit ? 0.1 : 0.18,
            envMapIntensity: wz.isMudPit ? 1.35 : 1.45,
            transparent: true,
            opacity: wz.isMudPit ? 0.9 : 0.84,
          })
        );
        waterMatCache.set(key, cached);
      }
      mat = cached;
    }
    const m = new THREE.Mesh(unitDisc, mat);
    m.position.set(wz.x, wz.waterY, wz.z);
    m.rotation.y = wz.rotation;
    m.scale.set(wz.radiusX, 1, wz.radiusZ);
    m.receiveShadow = true;
    group.add(m);
  });

  // 4. Composite Wooden Split-Log Bridge (full PBR wood grain + normal + roughness)
  const woodMat = track(
    new THREE.MeshStandardMaterial({
      color: pal.woodTint,
      map: textures.woodAlbedo,
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: textures.woodRoughness,
      roughness: 1.0,
      metalness: 0.02,
    })
  );
  const darkWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5a4330',
      map: textures.woodAlbedo,
      normalMap: textures.woodNormal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: textures.woodRoughness,
      roughness: 1.0,
      metalness: 0.02,
    })
  );

  terrain.bridges.forEach((b) => {
    const brGroup = new THREE.Group();
    brGroup.position.set(b.x, b.deckY, b.z);
    brGroup.rotation.y = Math.atan2(-b.dirX, -b.dirZ);

    // Main lengthwise stringer beams
    const stringerGeo = track(new THREE.BoxGeometry(0.45, 0.42, b.length));
    [-1.85, 0, 1.85].forEach((sx) => {
      const s = new THREE.Mesh(stringerGeo, darkWoodMat);
      s.position.set(sx, -0.35, 0);
      s.castShadow = true;
      s.receiveShadow = true;
      brGroup.add(s);
    });

    // Round transverse split logs forming deck
    const logGeo = track(new THREE.CylinderGeometry(0.22, 0.23, b.width, 8));
    logGeo.rotateZ(Math.PI / 2);
    const numLogs = Math.floor(b.length / 0.44);
    const logInst = new THREE.InstancedMesh(logGeo, woodMat, numLogs);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < numLogs; i++) {
      const lz = -b.length * 0.5 + 0.25 + i * 0.44;
      dummy.position.set(0, -0.17 + (rand() - 0.5) * 0.025, lz);
      dummy.rotation.set(rand() * 0.4, 0, 0);
      dummy.scale.set(1, 0.85, 1);
      dummy.updateMatrix();
      logInst.setMatrixAt(i, dummy.matrix);
    }
    logInst.castShadow = true;
    logInst.receiveShadow = true;
    logInst.computeBoundingSphere();
    brGroup.add(logInst);

    // Raised curb wheel-guards along both edges
    const curbGeo = track(new THREE.BoxGeometry(0.28, 0.3, b.length - 0.4));
    [-b.width * 0.46, b.width * 0.46].forEach((cx) => {
      const curb = new THREE.Mesh(curbGeo, darkWoodMat);
      curb.position.set(cx, 0.14, 0);
      curb.castShadow = true;
      curb.receiveShadow = true;
      brGroup.add(curb);
    });

    // Support piers extending deep into ravine bed
    const pierGeo = track(new THREE.CylinderGeometry(0.24, 0.28, 4.5, 8));
    [-b.length * 0.3, 0, b.length * 0.3].forEach((pz) => {
      [-b.width * 0.38, b.width * 0.38].forEach((px) => {
        const pier = new THREE.Mesh(pierGeo, darkWoodMat);
        pier.position.set(px, -2.4, pz);
        pier.castShadow = true;
        brGroup.add(pier);
      });
    });

    // Short entry/exit earth ramps
    const rampGeo = track(new THREE.BoxGeometry(b.width, 0.24, 3.4));
    [-b.length * 0.5 - 1.2, b.length * 0.5 + 1.2].forEach((rz, idx) => {
      const r = new THREE.Mesh(rampGeo, woodMat);
      r.position.set(0, -0.35, rz);
      r.rotation.x = idx === 0 ? -0.18 : 0.18;
      r.receiveShadow = true;
      brGroup.add(r);
    });

    group.add(brGroup);
  });

  // Helper to merge multiple BufferGeometries into one draw call (pos + normal + uv)
  const mergeNonIndexed = (geos: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const nonIdx = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    let total = 0;
    for (const g of nonIdx) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3);
    const norm = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    let offset = 0;
    for (const g of nonIdx) {
      const p = g.attributes.position as THREE.BufferAttribute;
      if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.normal as THREE.BufferAttribute;
      const u = g.attributes.uv as THREE.BufferAttribute | undefined;
      for (let i = 0; i < p.count; i++) {
        const i3 = (offset + i) * 3;
        pos[i3] = p.getX(i);
        pos[i3 + 1] = p.getY(i);
        pos[i3 + 2] = p.getZ(i);
        norm[i3] = n.getX(i);
        norm[i3 + 1] = n.getY(i);
        norm[i3 + 2] = n.getZ(i);
        const i2 = (offset + i) * 2;
        if (u) {
          uv[i2] = u.getX(i);
          uv[i2 + 1] = u.getY(i);
        }
      }
      offset += p.count;
    }
    nonIdx.forEach((g, idx) => {
      if (g !== geos[idx]) g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return out;
  };

  // Build curved drooping pine branch card geometry mapped cleanly to pineBranch UV [0..1]
  const makeDroopingBranchCard = (
    w: number,
    len: number,
    baseY: number,
    yaw: number,
    pitch: number,
    droop: number
  ): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(w, len, 2, 3);
    // Anchor bottom edge at origin (0,0,0), growing outward along +Y then arched outward/downward
    g.translate(0, len * 0.5, 0);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const t = vy / len;
      // Gently cup edges & droop tip naturally downward under gravity after rotateX(pitch)
      const zCurve = t * t * droop - Math.abs(vx) * 0.14;
      p.setZ(i, zCurve);
    }
    g.rotateX(pitch);
    g.rotateY(yaw);
    g.translate(0, baseY, 0);
    g.computeVertexNormals();
    return g;
  };

  // 5. Realistic Evergreen Conifers + Broadleaf Deciduous Trees (Alpha-cutout instanced canopies!)
  const coniferCoords: Array<{ x: number; y: number; z: number; scale: number; rot: number; nearTrail: boolean }> = [];
  const broadleafCoords: Array<{ x: number; y: number; z: number; scale: number; rot: number; nearTrail: boolean }> = [];
  const startPos = terrain.isFreeRoam ? new THREE.Vector3(0, 0, 0) : terrain.getTrailPointAt(0);
  const endPos = terrain.isFreeRoam ? new THREE.Vector3(0, 0, 0) : terrain.getTrailPointAt(1);
  const scatterSpan = terrain.worldSize - 110;
  const maxTrees = terrain.isFreeRoam ? 520 : Math.round(360 * level.treeDensity);
  const maxAttempts = terrain.isFreeRoam ? 6500 : 3600;
  const allPlaced: Array<{ x: number; z: number }> = [];
  let attempts = 0;
  while (allPlaced.length < maxTrees && attempts < maxAttempts) {
    attempts++;
    const x = (rand() - 0.5) * scatterSpan;
    const z = (rand() - 0.5) * scatterSpan;
    if (terrain.isFreeRoam && Math.hypot(x, z) < 26) continue;
    const nearest = terrain.findNearestTrail(x, z);
    const minClear = nearest.sample.width * 0.5 + 3.4;
    if (nearest.dist < minClear) continue;
    if (!terrain.isFreeRoam && (Math.hypot(x - startPos.x, z - startPos.z) < 12 || Math.hypot(x - endPos.x, z - endPos.z) < 14)) continue;
    const y = terrain.getBaseGroundHeight(x, z);
    if (terrain.getWaterDepthAt(x, z, y).depth > 0.08) continue;

    // Keep trees sparser inside Red Clay Canyon & Basalt Ridge in Free Roam
    if (terrain.isFreeRoam) {
      const zObj = terrain.getFreeRoamZoneAt(x, z);
      if (zObj && (zObj.levelId === 1 || zObj.levelId === 7) && rand() > 0.45) continue;
    }

    const nearTrail = nearest.dist < minClear + 10.5;
    if (!nearTrail && rand() > (terrain.isFreeRoam ? 0.52 : 0.72)) continue;

    let tooClose = false;
    const minDistSq = terrain.isFreeRoam ? 42 : 23;
    for (let i = Math.max(0, allPlaced.length - 85); i < allPlaced.length; i++) {
      const dx = x - allPlaced[i].x;
      const dz = z - allPlaced[i].z;
      if (dx * dx + dz * dz < minDistSq) { tooClose = true; break; }
    }
    if (tooClose) continue;

    allPlaced.push({ x, z });
    const entry = {
      x,
      y,
      z,
      scale: 0.80 + rand() * 0.68,
      rot: rand() * Math.PI * 2,
      nearTrail,
    };
    if (rand() < 0.72) coniferCoords.push(entry);
    else broadleafCoords.push(entry);
  }

  const trunkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#6b523c',
      map: textures.barkAlbedo,
      normalMap: textures.barkNormal,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughness: 0.94,
      metalness: 0.0,
    })
  );

  // Conifer trunk: tall tapered pole with subtle flared buttress roots
  const pineTrunkGeo = track(new THREE.CylinderGeometry(0.09, 0.36, 11.4, 7, 5));
  {
    const tp = pineTrunkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tp.count; i++) {
      const y = tp.getY(i) + 5.7;
      if (y < 1.3) {
        const f = 1 + Math.pow(1 - y / 1.3, 2) * 0.55;
        const ang = Math.atan2(tp.getZ(i), tp.getX(i));
        const lobe = 0.92 + Math.sin(ang * 4) * 0.14;
        tp.setX(i, tp.getX(i) * f * lobe);
        tp.setZ(i, tp.getZ(i) * f * lobe);
      }
      tp.setY(i, y);
    }
    pineTrunkGeo.computeVertexNormals();
  }

  // Conifer crown: 5 staggered tiers totaling 22 drooping curved alpha-cutout branch cards in 1 draw call!
  const pineBranchParts: THREE.BufferGeometry[] = [];
  const pineTiers = [
    { y: 2.9, count: 5, w: 2.75, len: 3.45, pitch: 1.24, droop: 0.95 },
    { y: 4.5, count: 5, w: 2.45, len: 3.05, pitch: 1.18, droop: 0.80 },
    { y: 6.1, count: 4, w: 2.10, len: 2.55, pitch: 1.10, droop: 0.65 },
    { y: 7.7, count: 4, w: 1.72, len: 2.05, pitch: 0.96, droop: 0.45 },
    { y: 9.2, count: 4, w: 1.22, len: 1.65, pitch: 0.72, droop: 0.25 },
  ];
  pineTiers.forEach((tier, ti) => {
    for (let k = 0; k < tier.count; k++) {
      const yaw = (k / tier.count) * Math.PI * 2 + ti * 0.68;
      pineBranchParts.push(
        makeDroopingBranchCard(
          tier.w,
          tier.len,
          tier.y + (k % 2) * 0.22,
          yaw,
          tier.pitch + ((k % 3) - 1) * 0.06,
          tier.droop
        )
      );
    }
  });
  const pineCanopyGeo = track(mergeNonIndexed(pineBranchParts));
  pineBranchParts.forEach((g) => g.dispose());

  const pineFoliageMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.pineBranch,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
    })
  );

  // Broadleaf trunk: forked main stem + 3 upward limbs merged into one geometry
  const broadTrunkParts: THREE.BufferGeometry[] = [];
  const mainStem = new THREE.CylinderGeometry(0.18, 0.40, 4.4, 7, 3);
  mainStem.translate(0, 2.2, 0);
  broadTrunkParts.push(mainStem);
  [
    { yaw: 0.4, tilt: 0.48, len: 3.1, y: 3.1 },
    { yaw: 2.5, tilt: 0.56, len: 2.9, y: 3.3 },
    { yaw: 4.5, tilt: 0.44, len: 3.2, y: 2.9 },
  ].forEach((b) => {
    const limb = new THREE.CylinderGeometry(0.08, 0.16, b.len, 6);
    limb.translate(0, b.len * 0.5, 0);
    limb.rotateX(b.tilt);
    limb.rotateY(b.yaw);
    limb.translate(0, b.y, 0);
    broadTrunkParts.push(limb);
  });
  const broadTrunkGeo = track(mergeNonIndexed(broadTrunkParts));
  broadTrunkParts.forEach((g) => g.dispose());

  // Broadleaf canopy: 9 angled layered alpha-cutout leaf cluster cards forming lush rounded crown!
  const leafCardParts: THREE.BufferGeometry[] = [];
  const leafOffsets: Array<[number, number, number, number, number, number]> = [
    [0, 6.2, 0, 4.4, 0.0, 0.0],
    [0, 6.0, 0, 4.2, Math.PI / 3, 0.16],
    [0, 6.1, 0, 4.2, (Math.PI * 2) / 3, -0.14],
    [1.4, 5.2, 0.9, 3.3, 0.5, 0.65],
    [-1.4, 5.3, 0.8, 3.4, 2.1, 0.62],
    [0.2, 5.1, -1.5, 3.3, 3.6, 0.58],
    [-0.9, 6.8, -0.4, 3.1, 1.1, 1.12],
    [1.1, 6.6, -0.5, 2.9, 2.9, 1.24],
    [0.1, 7.1, 0.7, 2.8, 0.2, 1.38],
  ];
  leafOffsets.forEach(([ox, oy, oz, sz, ry, rx]) => {
    const card = new THREE.PlaneGeometry(sz, sz);
    card.rotateX(rx);
    card.rotateY(ry);
    card.translate(ox, oy, oz);
    card.computeVertexNormals();
    leafCardParts.push(card);
  });
  const broadCanopyGeo = track(mergeNonIndexed(leafCardParts));
  leafCardParts.forEach((g) => g.dispose());

  const broadFoliageMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.leafCluster,
      alphaTest: 0.40,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.0,
    })
  );

  const dummy = new THREE.Object3D();
  const basePine1 = new THREE.Color(pal.foliage1);
  const basePine2 = new THREE.Color(pal.foliage2);
  const basePine3 = new THREE.Color(pal.foliage3);
  const tint = new THREE.Color();

  // Populate conifer instances
  const nCon = coniferCoords.length;
  const conTrunkInst = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, Math.max(1, nCon));
  const conCrownInst = new THREE.InstancedMesh(pineCanopyGeo, pineFoliageMat, Math.max(1, nCon));
  conTrunkInst.count = nCon;
  conCrownInst.count = nCon;

  coniferCoords.forEach((tr, idx) => {
    dummy.position.set(tr.x, tr.y - 0.22, tr.z);
    dummy.rotation.set((rand() - 0.5) * 0.06, tr.rot, (rand() - 0.5) * 0.06);
    dummy.scale.set(tr.scale * (0.9 + rand() * 0.22), tr.scale * (0.92 + rand() * 0.30), tr.scale * (0.9 + rand() * 0.22));
    dummy.updateMatrix();
    conTrunkInst.setMatrixAt(idx, dummy.matrix);
    conCrownInst.setMatrixAt(idx, dummy.matrix);

    const pick = rand();
    if (terrain.isFreeRoam) {
      const locPal = terrain.getFreeRoamPaletteAt(tr.x, tr.z);
      const hex = pick < 0.45 ? locPal.foliage1 : pick < 0.8 ? locPal.foliage2 : locPal.foliage3;
      conCrownInst.setColorAt(idx, tint.set(hex).multiplyScalar(0.86 + rand() * 0.34));
    } else {
      const base = pick < 0.45 ? basePine1 : pick < 0.8 ? basePine2 : basePine3;
      conCrownInst.setColorAt(idx, tint.copy(base).multiplyScalar(0.86 + rand() * 0.34));
    }

    if (tr.nearTrail) {
      colliders.push({ x: tr.x, z: tr.z, radius: 0.40 * tr.scale, topY: tr.y + 9 * tr.scale, kind: 'tree' });
      winchAnchors.push({ id: anchorId++, x: tr.x, y: tr.y + 1.45, z: tr.z, kind: 'tree' });
    }
  });

  // Populate broadleaf deciduous instances
  const nBr = broadleafCoords.length;
  const brTrunkInst = new THREE.InstancedMesh(broadTrunkGeo, trunkMat, Math.max(1, nBr));
  const brCrownInst = new THREE.InstancedMesh(broadCanopyGeo, broadFoliageMat, Math.max(1, nBr));
  brTrunkInst.count = nBr;
  brCrownInst.count = nBr;

  broadleafCoords.forEach((tr, idx) => {
    dummy.position.set(tr.x, tr.y - 0.22, tr.z);
    dummy.rotation.set((rand() - 0.5) * 0.07, tr.rot, (rand() - 0.5) * 0.07);
    dummy.scale.set(tr.scale * (0.92 + rand() * 0.28), tr.scale * (0.86 + rand() * 0.26), tr.scale * (0.92 + rand() * 0.28));
    dummy.updateMatrix();
    brTrunkInst.setMatrixAt(idx, dummy.matrix);
    brCrownInst.setMatrixAt(idx, dummy.matrix);

    if (terrain.isFreeRoam) {
      const locPal = terrain.getFreeRoamPaletteAt(tr.x, tr.z);
      const hex = rand() < 0.55 ? locPal.foliage2 : locPal.foliage3;
      brCrownInst.setColorAt(idx, tint.set(hex).multiplyScalar(0.92 + rand() * 0.36));
    } else {
      const base = rand() < 0.55 ? basePine2 : basePine3;
      brCrownInst.setColorAt(idx, tint.copy(base).multiplyScalar(0.92 + rand() * 0.36));
    }

    if (tr.nearTrail) {
      colliders.push({ x: tr.x, z: tr.z, radius: 0.42 * tr.scale, topY: tr.y + 7 * tr.scale, kind: 'tree' });
      winchAnchors.push({ id: anchorId++, x: tr.x, y: tr.y + 1.45, z: tr.z, kind: 'tree' });
    }
  });

  [conTrunkInst, conCrownInst, brTrunkInst, brCrownInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // Helper to sample a random point along either the active level spline or any Free Roam biome sub-trail
  const sampleAnyTrail = (): { x: number; z: number; nx: number; nz: number; isRock: boolean; palette: typeof pal } => {
    if (terrain.isFreeRoam && terrain.freeRoamZones.length > 0) {
      const zObj = terrain.freeRoamZones[Math.floor(rand() * terrain.freeRoamZones.length)];
      const sm = zObj.samples[Math.floor(rand() * zObj.samples.length)];
      return { x: sm.x, z: sm.z, nx: sm.nx, nz: sm.nz, isRock: sm.isRock, palette: zObj.palette };
    }
    const s = 0.04 + rand() * 0.92;
    const pt = terrain.getTrailPointAt(s);
    const tg = terrain.getTrailTangentAt(s);
    const len = Math.hypot(tg.x, tg.z) || 1;
    const [rkA, rkB] = level.rockZone;
    return { x: pt.x, z: pt.z, nx: -tg.z / len, nz: tg.x / len, isRock: s > rkA && s < rkB, palette: pal };
  };

  // 5b. Mossy Fallen Forest Logs off-trail
  const fallenLogGeo = track(new THREE.CylinderGeometry(0.24, 0.34, 4.8, 7));
  fallenLogGeo.rotateZ(Math.PI / 2);
  const logCount = terrain.isFreeRoam ? 52 : 34;
  const fallenInst = new THREE.InstancedMesh(fallenLogGeo, trunkMat, logCount);
  let placedLogs = 0;
  for (let i = 0; i < 320 && placedLogs < logCount; i++) {
    const sp = sampleAnyTrail();
    const side = rand() > 0.5 ? 1 : -1;
    const off = (6.4 + rand() * 11.5) * side;
    const lx = sp.x + sp.nx * off;
    const lz = sp.z + sp.nz * off;
    if (terrain.getBridgeAt(lx, lz)) continue;
    const ly = terrain.getBaseGroundHeight(lx, lz);
    if (terrain.getWaterDepthAt(lx, lz, ly).depth > 0.06) continue;
    const sc = 0.72 + rand() * 0.65;
    dummy.position.set(lx, ly + 0.14 * sc, lz);
    dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
    dummy.scale.set(sc, sc * 0.9, sc * 0.9);
    dummy.updateMatrix();
    fallenInst.setMatrixAt(placedLogs, dummy.matrix);
    placedLogs++;
  }
  fallenInst.count = placedLogs;
  fallenInst.instanceMatrix.needsUpdate = true;
  fallenInst.castShadow = true;
  fallenInst.receiveShadow = true;
  fallenInst.computeBoundingSphere();
  group.add(fallenInst);

  // 6. Dedicated High-Vis Orange-Capped Steel Winch Anchor Posts flanking mud zones
  const postBodyGeo = track(new THREE.CylinderGeometry(0.16, 0.18, 2.0, 10));
  postBodyGeo.translate(0, 1.0, 0);
  const postBodyMat = track(new THREE.MeshStandardMaterial({ color: '#3b3c3b', roughness: 0.65, metalness: 0.6 }));
  const postCapGeo = track(new THREE.CylinderGeometry(0.175, 0.175, 0.28, 10));
  const postCapMat = track(new THREE.MeshStandardMaterial({ color: '#e66c2c', roughness: 0.45, metalness: 0.2 }));
  const ringGeo = track(new THREE.TorusGeometry(0.16, 0.032, 6, 12));

  const placeWinchPost = (px: number, pz: number) => {
    const py = terrain.getBaseGroundHeight(px, pz);
    const post = new THREE.Group();
    post.position.set(px, py - 0.1, pz);
    const shaft = new THREE.Mesh(postBodyGeo, postBodyMat);
    shaft.castShadow = true;
    const cap = new THREE.Mesh(postCapGeo, postCapMat);
    cap.position.y = 1.88;
    const ring = new THREE.Mesh(ringGeo, postCapMat);
    ring.position.set(0, 1.25, 0);
    post.add(shaft, cap, ring);
    group.add(post);
    winchAnchors.push({ id: anchorId++, x: px, y: py + 1.2, z: pz, kind: 'post' });
    colliders.push({ x: px, z: pz, radius: 0.25, topY: py + 2.0, kind: 'post' });
  };

  if (terrain.isFreeRoam) {
    terrain.freeRoamZones.forEach((zObj) => {
      zObj.mudZones.forEach(([mA, mB]) => {
        const midS = (mA + mB) * 0.5;
        const idx = Math.min(zObj.samples.length - 1, Math.floor(midS * zObj.samples.length));
        const sm = zObj.samples[idx];
        placeWinchPost(sm.x + sm.nx * 5.6, sm.z + sm.nz * 5.6);
      });
    });
  } else {
    const anchorPostSpots: Array<{ s: number; side: number }> = [];
    level.mudZones.forEach(([mA, mB]) => {
      const mid = (mA + mB) * 0.5;
      anchorPostSpots.push({ s: Math.min(0.95, mA + 0.03), side: -1 });
      anchorPostSpots.push({ s: Math.min(0.95, mid), side: 1 });
      anchorPostSpots.push({ s: Math.min(0.95, mB), side: -1 });
    });
    anchorPostSpots.push({ s: 0.72, side: 1 });
    anchorPostSpots.forEach((sp) => {
      const pt = terrain.getTrailPointAt(sp.s);
      const tg = terrain.getTrailTangentAt(sp.s);
      const len = Math.hypot(tg.x, tg.z) || 1;
      placeWinchPost(pt.x + (-tg.z / len) * sp.side * 5.6, pt.z + (tg.x / len) * sp.side * 5.6);
    });
  }

  // 7. Mossy Boulders (InstancedMesh displaced icosahedra)
  const rockGeo = track(new THREE.IcosahedronGeometry(1, 1));
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const disp = 0.8 + 0.35 * Math.sin(vx * 3.1 + vy * 2.7 + vz * 1.9);
    rPos.setXYZ(i, vx * disp, vy * disp * 0.68, vz * disp);
  }
  rockGeo.computeVertexNormals();
  const rockMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.rockAlbedo,
      normalMap: textures.rockNormal,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: textures.rockRoughness,
      roughness: 1.0,
      metalness: 0.06,
      flatShading: false,
    })
  );

  const rockCount = level.rockCount;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  let placedRocks = 0;
  for (let i = 0; i < rockCount * 6 && placedRocks < rockCount; i++) {
    const sp = sampleAnyTrail();
    const side = rand() > 0.5 ? 1 : -1;
    const isBoulderZone = sp.isRock;
    const offset = isBoulderZone ? (3.8 + rand() * 4.8) * side : (5.2 + rand() * 14.0) * side;
    const rx = sp.x + sp.nx * offset;
    const rz = sp.z + sp.nz * offset;
    if (terrain.getBridgeAt(rx, rz)) continue;
    const ry = terrain.getBaseGroundHeight(rx, rz);
    const sc = isBoulderZone ? 0.72 + rand() * 1.12 : 0.65 + rand() * 1.55;

    dummy.position.set(rx, ry + sc * 0.18, rz);
    dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    dummy.scale.set(sc * (0.9 + rand() * 0.35), sc * (0.65 + rand() * 0.4), sc * (0.9 + rand() * 0.35));
    dummy.updateMatrix();
    rockInst.setMatrixAt(placedRocks, dummy.matrix);
    if (terrain.isFreeRoam) {
      rockInst.setColorAt(placedRocks, tint.set(sp.palette.rock).multiplyScalar(0.95 + rand() * 0.32));
    } else {
      rockInst.setColorAt(placedRocks, tint.setScalar(0.84 + rand() * 0.32));
    }

    if (Math.abs(offset) < 6.8 && sc > 0.65) {
      colliders.push({ x: rx, z: rz, radius: sc * 0.78, topY: ry + sc * 0.85, kind: 'rock' });
    }
    placedRocks++;
  }
  rockInst.count = placedRocks;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // 8. Realistic Crossed Alpha-Cutout Fern & Wild Grass Tufts (InstancedMesh)
  const tuftParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const q = new THREE.PlaneGeometry(1.55, 1.32, 1, 2);
    q.translate(0, 0.62, 0);
    const qp = q.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < qp.count; v++) {
      const y = qp.getY(v);
      const t = y / 1.32;
      qp.setZ(v, t * t * 0.24);
    }
    q.rotateY((k * Math.PI) / 3);
    q.computeVertexNormals();
    tuftParts.push(q);
  }
  const tuftGeo = track(mergeNonIndexed(tuftParts));
  tuftParts.forEach((g) => g.dispose());
  const tuftMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.fernFrond,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.90,
      metalness: 0.0,
    })
  );
  const tuftCount = terrain.isFreeRoam ? 460 : 320;
  const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  let placedTufts = 0;
  for (let i = 0; i < tuftCount * 4 && placedTufts < tuftCount; i++) {
    const sp = sampleAnyTrail();
    const side = rand() > 0.5 ? 1 : -1;
    const off = (4.0 + rand() * 11.5) * side;
    const tx = sp.x + sp.nx * off;
    const tz = sp.z + sp.nz * off;
    const ty = terrain.getBaseGroundHeight(tx, tz);
    if (terrain.getWaterDepthAt(tx, tz, ty).depth > 0.05) continue;
    const sc = 0.72 + rand() * 0.92;
    dummy.position.set(tx, ty - 0.08, tz);
    dummy.rotation.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16);
    dummy.scale.set(sc, sc * (0.72 + rand() * 0.55), sc);
    dummy.updateMatrix();
    tuftInst.setMatrixAt(placedTufts, dummy.matrix);
    tuftInst.setColorAt(
      placedTufts,
      tint.set(rand() > 0.4 ? sp.palette.tuft1 : sp.palette.tuft2).multiplyScalar(0.86 + rand() * 0.34)
    );
    placedTufts++;
  }
  tuftInst.count = placedTufts;
  tuftInst.instanceMatrix.needsUpdate = true;
  if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
  tuftInst.receiveShadow = true;
  tuftInst.computeBoundingSphere();
  group.add(tuftInst);

  // 9. Staging Camp Arch(es) & Fire Lookout Tower(s)
  const buildArch = (ax: number, az: number, yaw: number, beamColor?: string) => {
    const arch = new THREE.Group();
    const ay = terrain.getBaseGroundHeight(ax, az);
    arch.position.set(ax, ay, az);
    arch.rotation.y = yaw;
    const archPostGeo = track(new THREE.CylinderGeometry(0.18, 0.22, 4.8, 8));
    [-4.8, 4.8].forEach((px) => {
      const p = new THREE.Mesh(archPostGeo, darkWoodMat);
      p.position.set(px, 2.3, 0);
      p.castShadow = true;
      arch.add(p);
    });
    const beamMat = beamColor
      ? track(new THREE.MeshStandardMaterial({ color: beamColor, emissive: beamColor, emissiveIntensity: 0.22, roughness: 0.55 }))
      : woodMat;
    const crossBeam = new THREE.Mesh(track(new THREE.BoxGeometry(10.6, 0.48, 0.42)), beamMat);
    crossBeam.position.set(0, 4.5, 0);
    crossBeam.castShadow = true;
    arch.add(crossBeam);
    group.add(arch);
  };

  const buildLookoutTower = (towerX: number, towerZ: number) => {
    const towerY = terrain.getBaseGroundHeight(towerX, towerZ);
    const tower = new THREE.Group();
    tower.position.set(towerX, towerY - 0.3, towerZ);
    const legGeo = track(new THREE.BoxGeometry(0.28, 9.2, 0.28));
    [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, darkWoodMat);
      leg.position.set(lx, 4.6, lz);
      leg.rotation.z = lx > 0 ? 0.08 : -0.08;
      leg.rotation.x = lz > 0 ? -0.08 : 0.08;
      leg.castShadow = true;
      tower.add(leg);
    });
    const cab = new THREE.Mesh(track(new THREE.BoxGeometry(3.8, 2.6, 3.8)), woodMat);
    cab.position.y = 10.2;
    cab.castShadow = true;
    tower.add(cab);
    const cabWindow = new THREE.Mesh(
      track(new THREE.BoxGeometry(3.92, 0.95, 3.92)),
      track(new THREE.MeshStandardMaterial({ color: '#d8e3e6', roughness: 0.2, metalness: 0.6 }))
    );
    cabWindow.position.y = 10.5;
    tower.add(cabWindow);
    const roofPyr = new THREE.Mesh(track(new THREE.ConeGeometry(3.4, 1.9, 4)), postCapMat);
    roofPyr.position.y = 12.4;
    roofPyr.rotation.y = Math.PI / 4;
    roofPyr.castShadow = true;
    tower.add(roofPyr);
    group.add(tower);
  };

  // 10. Checkpoints (classic trails) or 10 Biome Entrance Arches + Central Hub (Free Roam)
  const checkpointVisuals: CheckpointVisual[] = [];
  if (terrain.isFreeRoam) {
    // Central Hub landmark tower overlooking the crossroads
    buildLookoutTower(18, -18);
    // Low stone compass ring marking the Central Hub spawn plaza
    const hubRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(13.5, 0.28, 6, 40)),
      postCapMat
    );
    hubRing.rotation.x = Math.PI / 2;
    hubRing.position.set(0, terrain.getBaseGroundHeight(0, 0) + 0.06, 0);
    group.add(hubRing);

    // Gateway arch at every biome entrance + summit lookout towers on landmark peaks
    terrain.freeRoamZones.forEach((zObj) => {
      buildArch(zObj.entryX, zObj.entryZ, zObj.entryYaw, zObj.palette.foliage3);
      if (zObj.levelId === 4 || zObj.levelId === 7 || zObj.levelId === 9) {
        buildLookoutTower(zObj.peakX, zObj.peakZ);
      }
    });
  } else {
    const sp = terrain.getTrailPointAt(0.0);
    const st = terrain.getTrailTangentAt(0.0);
    buildArch(sp.x, sp.z, Math.atan2(-st.x, -st.z));

    const endPt = terrain.getTrailPointAt(1.0);
    buildLookoutTower(endPt.x - 10, endPt.z - 8);

    const gatePostGeo = track(new THREE.CylinderGeometry(0.11, 0.14, 3.9, 8));
    const bannerGeo = track(new THREE.BoxGeometry(0.28, 0.72, 1.8));
    terrain.checkpoints.forEach((cp, idx) => {
      const g = new THREE.Group();
      const gy = terrain.getSurfaceInfo(cp.x, cp.z).height;
      g.position.set(cp.x, gy, cp.z);
      g.rotation.y = Math.atan2(-cp.dirX, -cp.dirZ);

      const isFinish = idx === terrain.checkpoints.length - 1;
      const bannerMat = track(
        new THREE.MeshStandardMaterial({
          color: isFinish ? '#f59e0b' : '#d65f2a',
          emissive: isFinish ? '#d97706' : '#8a3412',
          emissiveIntensity: 0.35,
          roughness: 0.55,
        })
      );

      const halfW = cp.width * 0.5;
      [-halfW, halfW].forEach((gx) => {
        const p = new THREE.Mesh(gatePostGeo, darkWoodMat);
        p.position.set(gx, 1.85, 0);
        p.castShadow = true;
        g.add(p);
      });

      const flagMesh = new THREE.Mesh(bannerGeo, bannerMat);
      flagMesh.position.set(-halfW + 0.9, 3.25, 0);
      flagMesh.rotation.y = Math.PI / 2;
      g.add(flagMesh);

      if (isFinish) {
        const finishBar = new THREE.Mesh(track(new THREE.BoxGeometry(cp.width + 0.5, 0.52, 0.18)), bannerMat);
        finishBar.position.set(0, 3.6, 0);
        g.add(finishBar);
      }

      group.add(g);
      checkpointVisuals.push({ group: g, bannerMat, flagMesh });
    });
  }

  // 11. 3D Winch Target Indicator Ring (highlights nearest reachable anchor ahead!)
  const winchMarker = new THREE.Group();
  const wmRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.68, 0.06, 8, 24)),
    track(new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.92 }))
  );
  wmRing.rotation.x = Math.PI / 2;
  winchMarker.add(wmRing);
  const wmTop = new THREE.Mesh(
    track(new THREE.OctahedronGeometry(0.24, 0)),
    track(new THREE.MeshBasicMaterial({ color: '#fbbf24' }))
  );
  wmTop.position.y = 1.65;
  winchMarker.add(wmTop);
  winchMarker.visible = false;
  group.add(winchMarker);

  const _colDone = new THREE.Color('#47a86a');
  const _colActive = new THREE.Color('#f59e0b');
  const _colIdle = new THREE.Color('#c85f2c');

  return {
    group,
    colliders,
    winchAnchors,
    checkpointVisuals,
    winchMarker,
    setSceneryVisible(visible: boolean) {
      group.visible = visible;
    },
    update(_dt, elapsed, activeCheckpoint, candidateAnchor, attachedAnchor) {
      // Gently animate water ripple normal UV offset
      textures.waterNormal.offset.x = (elapsed * 0.035) % 1;
      textures.waterNormal.offset.y = (elapsed * 0.022) % 1;

      // Update checkpoint flag color & gentle wind flutter
      checkpointVisuals.forEach((cv, idx) => {
        if (idx < activeCheckpoint) {
          cv.bannerMat.color.copy(_colDone);
          cv.bannerMat.emissive.set('#1f6b3e');
          cv.bannerMat.emissiveIntensity = 0.25;
        } else if (idx === activeCheckpoint) {
          cv.bannerMat.color.copy(_colActive);
          cv.bannerMat.emissive.set('#c4740a');
          cv.bannerMat.emissiveIntensity = 0.65;
        } else {
          cv.bannerMat.color.copy(_colIdle);
          cv.bannerMat.emissive.set('#5a220a');
          cv.bannerMat.emissiveIntensity = 0.15;
        }
        cv.flagMesh.rotation.y = Math.PI / 2 + Math.sin(elapsed * 3.1 + idx) * 0.08;
      });

      // Winch target highlight ring
      const shownAnchor = attachedAnchor || candidateAnchor;
      if (shownAnchor) {
        winchMarker.visible = true;
        winchMarker.position.set(shownAnchor.x, shownAnchor.y, shownAnchor.z);
        const s = attachedAnchor ? 1.15 : 0.92 + Math.sin(elapsed * 4.5) * 0.08;
        wmRing.scale.setScalar(s);
        wmTop.rotation.y = elapsed * 2.2;
        wmTop.position.y = 1.65 + Math.sin(elapsed * 3.5) * 0.12;
      } else {
        winchMarker.visible = false;
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
