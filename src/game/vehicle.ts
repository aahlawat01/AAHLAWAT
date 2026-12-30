import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';
import { VEHICLES, type VehicleSpec } from './vehicles';
import { createLiveryLayer } from './livery';
import type { LiveryConfig } from './types';

export interface WheelRig {
  pivot: THREE.Group;
  spinGroup: THREE.Group;
  tireMat: THREE.MeshStandardMaterial;
  rimMesh: THREE.Mesh;
  mountLocal: THREE.Vector3;
  strutMesh: THREE.Mesh;
  coilMesh: THREE.Mesh;
  caliperMesh: THREE.Mesh;
  isFront: boolean;
  isLeft: boolean;
}

export interface VehicleRig {
  spec: VehicleSpec;
  wheelRadius: number;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: WheelRig[];
  frontAxle: THREE.Mesh;
  rearAxle: THREE.Mesh;
  frontDriveshaft: THREE.Mesh;
  rearDriveshaft: THREE.Mesh;
  tieRod: THREE.Mesh;
  transferCasePos: THREE.Vector3;
  steeringWheel: THREE.Group;
  passengerGroup: THREE.Group;
  passengerHead: THREE.Group;
  driverHead: THREE.Group;
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  headlightMats: THREE.MeshStandardMaterial[];
  brakeLightMat: THREE.MeshStandardMaterial;
  fairleadLocal: THREE.Vector3;
  exhaustLocal: THREE.Vector3;
  paintMat: THREE.MeshPhysicalMaterial;
  bodyMudMat: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
  winchLine: THREE.Line;
  winchPositions: Float32Array;
  setMudCoverage: (coverage: number) => void;
  setPaintColor: (hex: string) => void;
  setLivery: (config: LiveryConfig) => void;
  setLights: (headlightsOn: boolean, braking: boolean) => void;
  dispose: () => void;
}

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpMid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** Merge indexed or non-indexed BufferGeometries into a single draw call (pos + normal + uv). */
function mergeGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIdx = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIdx) totalVerts += g.attributes.position.count;

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  let vOffset = 0;
  for (const g of nonIdx) {
    const p = g.attributes.position as THREE.BufferAttribute;
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute | undefined;

    for (let i = 0; i < p.count; i++) {
      const i3 = (vOffset + i) * 3;
      posArr[i3] = p.getX(i);
      posArr[i3 + 1] = p.getY(i);
      posArr[i3 + 2] = p.getZ(i);
      normArr[i3] = n.getX(i);
      normArr[i3 + 1] = n.getY(i);
      normArr[i3 + 2] = n.getZ(i);
      const i2 = (vOffset + i) * 2;
      if (u) {
        uvArr[i2] = u.getX(i);
        uvArr[i2 + 1] = u.getY(i);
      }
    }
    vOffset += p.count;
    if (g !== geos[nonIdx.indexOf(g)]) g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return merged;
}

function createTireGeometry(radius: number, width: number): THREE.LatheGeometry {
  const halfW = width * 0.5;
  const innerR = radius * 0.53;
  const shoulderR = radius * 0.945;
  const pts = [
    new THREE.Vector2(innerR, -halfW * 0.84),
    new THREE.Vector2(radius * 0.72, -halfW * 0.98),
    new THREE.Vector2(radius * 0.84, -halfW * 1.01),
    new THREE.Vector2(shoulderR, -halfW * 0.90),
    new THREE.Vector2(radius * 0.99, -halfW * 0.66),
    new THREE.Vector2(radius * 1.0, -halfW * 0.22),
    new THREE.Vector2(radius * 1.0, halfW * 0.22),
    new THREE.Vector2(radius * 0.99, halfW * 0.66),
    new THREE.Vector2(shoulderR, halfW * 0.90),
    new THREE.Vector2(radius * 0.84, halfW * 1.01),
    new THREE.Vector2(radius * 0.72, halfW * 0.98),
    new THREE.Vector2(innerR, halfW * 0.84),
    new THREE.Vector2(innerR, -halfW * 0.84),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Build chunky 3D staggered mud-terrain tread lugs merged into one geometry per rig. */
function createTireTreadLugsGeometry(radius: number, width: number, isMega: boolean): THREE.BufferGeometry {
  const lugCount = isMega ? 16 : 18;
  const lugH = radius * (isMega ? 0.082 : 0.056);
  const lugLen = (Math.PI * 2 * radius) / lugCount * 0.48;
  const shoulderW = width * 0.34;
  const centerW = width * 0.26;
  const parts: THREE.BufferGeometry[] = [];
  const mat = new THREE.Matrix4();
  const qRot = new THREE.Quaternion();
  const qAng = new THREE.Quaternion();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const sc = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < lugCount; i++) {
    const theta = (i / lugCount) * Math.PI * 2;
    const alt = i % 2 === 0 ? 1 : -1;

    // Left & right aggressive shoulder lugs wrapping slightly around sidewall edge
    for (const side of [-1, 1]) {
      const a = theta + (side === -1 ? 0 : Math.PI / lugCount * 0.5);
      const r = radius + lugH * 0.32;
      pos.set(side * width * 0.30, Math.sin(a) * r, Math.cos(a) * r);
      qRot.setFromAxisAngle(xAxis, -a + Math.PI / 2);
      qAng.setFromAxisAngle(yAxis, side * 0.24);
      qRot.multiply(qAng);
      mat.compose(pos, qRot, sc);
      const g = new THREE.BoxGeometry(shoulderW, lugH, lugLen);
      g.applyMatrix4(mat);
      parts.push(g);

      // Sidewall biter cleat
      const sbR = radius * 0.87;
      pos.set(side * width * 0.47, Math.sin(a) * sbR, Math.cos(a) * sbR);
      qRot.setFromAxisAngle(xAxis, -a + Math.PI / 2);
      mat.compose(pos, qRot, sc);
      const sb = new THREE.BoxGeometry(width * 0.06, radius * 0.13, lugLen * 0.72);
      sb.applyMatrix4(mat);
      parts.push(sb);
    }

    // Staggered center paddle chevron block
    const ac = theta + alt * (Math.PI / lugCount) * 0.25;
    const rc = radius + lugH * 0.38;
    pos.set(alt * width * 0.05, Math.sin(ac) * rc, Math.cos(ac) * rc);
    qRot.setFromAxisAngle(xAxis, -ac + Math.PI / 2);
    qAng.setFromAxisAngle(yAxis, -alt * 0.32);
    qRot.multiply(qAng);
    mat.compose(pos, qRot, sc);
    const cg = new THREE.BoxGeometry(centerW, lugH * 0.95, lugLen * 0.86);
    cg.applyMatrix4(mat);
    parts.push(cg);
  }

  const merged = mergeGeos(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Build a merged 8-bolt lug nut + beadlock fastener ring for realistic wheel faces. */
function createLugNutsGeometry(rimR: number, isLeft: boolean, wWidth: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const side = isLeft ? -1 : 1;
  const xLug = side * wWidth * 0.39;
  const xBead = side * wWidth * 0.385;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  const s = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const g = new THREE.CylinderGeometry(0.018, 0.018, 0.055, 6);
    m.compose(new THREE.Vector3(xLug, Math.sin(a) * rimR * 0.34, Math.cos(a) * rimR * 0.34), q, s);
    g.applyMatrix4(m);
    parts.push(g);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const g = new THREE.CylinderGeometry(0.012, 0.012, 0.036, 6);
    m.compose(new THREE.Vector3(xBead, Math.sin(a) * rimR * 0.915, Math.cos(a) * rimR * 0.915), q, s);
    g.applyMatrix4(m);
    parts.push(g);
  }
  const merged = mergeGeos(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Build a helical coil spring geometry around Y axis (length 1.0, scaled per strut). */
function createCoilSpringGeometry(): THREE.BufferGeometry {
  const turns = 6.5;
  const pts: THREE.Vector3[] = [];
  const steps = 42;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * 0.088, (t - 0.5) * 0.78, Math.sin(a) * 0.088));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 48, 0.018, 6, false);
}

/** Curved wheel-well arch fender flare extruded along half-circle arc over a wheel. */
/** Low-profile trapezoidal off-road fender flare (mudguard) that hugs tire tops strictly below the hood line. */
function createFenderArchGeometry(halfSpanZ: number, archHeight: number, depth: number, thickness: number): THREE.BufferGeometry {
  const topHalfZ = halfSpanZ * 0.64;
  const shape = new THREE.Shape();
  // Outer profile (flat-top off-road flare silhouette)
  shape.moveTo(-halfSpanZ, 0);
  shape.lineTo(-topHalfZ, archHeight + thickness);
  shape.lineTo(topHalfZ, archHeight + thickness);
  shape.lineTo(halfSpanZ, 0);
  // Inner wheel-opening cutout
  shape.lineTo(halfSpanZ - thickness * 0.95, 0);
  shape.lineTo(topHalfZ * 0.92, archHeight);
  shape.lineTo(-topHalfZ * 0.92, archHeight);
  shape.lineTo(-halfSpanZ + thickness * 0.95, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-depth * 0.5, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

export function createVehicleRig(
  textures: ProceduralTextureSet,
  spec: VehicleSpec = VEHICLES[0],
  paintColor = spec.defaultColor,
  tireScale = 1.0,
  liftOffset = 0.0
): VehicleRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const wRadius = spec.wheelRadius * tireScale;
  const wWidth = spec.wheelWidth * (0.7 + tireScale * 0.3);
  const style = spec.bodyStyle;
  const isShort = style === 'open_jeep';
  const isMega = style === 'mega_truck';
  const isTrophy = style === 'prerunner';
  const isVan = style === 'expedition_van';
  const isThar = style === 'thar';
  const isScorpio = style === 'scorpio';
  const isJeep = style === 'jeep';
  const isRoundHeadlight = isShort || isThar || isJeep;
  const isRearSpare = isShort || isVan || isThar || isJeep;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = liftOffset * 0.65;
  root.add(bodyGroup);

  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: paintColor,
      normalMap: textures.paintNormal,
      normalScale: new THREE.Vector2(0.16, 0.16),
      roughnessMap: textures.paintRoughness,
      roughness: 0.58,
      metalness: isMega ? 0.34 : 0.26,
      clearcoat: 0.92,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.45,
    })
  );

  const bodyMudMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3a2717',
      roughness: 0.94,
      metalness: 0.02,
      transparent: true,
      opacity: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const steelDarkMat = track(
    new THREE.MeshStandardMaterial({ color: '#24282b', roughness: 0.44, metalness: 0.82, envMapIntensity: 1.2 })
  );
  const gunmetalMat = track(
    new THREE.MeshStandardMaterial({ color: '#3b4045', roughness: 0.36, metalness: 0.86, envMapIntensity: 1.3 })
  );
  const chassisMat = track(
    new THREE.MeshStandardMaterial({ color: '#171819', roughness: 0.72, metalness: 0.56 })
  );
  const wheelWellMat = track(
    new THREE.MeshStandardMaterial({ color: '#141516', roughness: 0.94, metalness: 0.08 })
  );
  const chromeMat = track(
    new THREE.MeshPhysicalMaterial({ color: '#dce2e8', roughness: 0.14, metalness: 0.98, clearcoat: 0.5, envMapIntensity: 1.55 })
  );
  const rotorMat = track(
    new THREE.MeshStandardMaterial({ color: '#8d949b', roughness: 0.34, metalness: 0.88 })
  );
  const redAccentMat = track(
    new THREE.MeshStandardMaterial({ color: '#cf3426', roughness: 0.38, metalness: 0.32 })
  );
  const amberAccentMat = track(
    new THREE.MeshStandardMaterial({ color: '#e59a28', emissive: '#c47514', emissiveIntensity: 0.25, roughness: 0.32, metalness: 0.1 })
  );
  const blueAnodizedMat = track(
    new THREE.MeshStandardMaterial({ color: '#2563eb', roughness: 0.28, metalness: 0.78 })
  );
  const trimMat = track(
    new THREE.MeshStandardMaterial({ color: '#26292a', roughness: 0.82, metalness: 0.08 })
  );
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#95b0ba', roughness: 0.06, metalness: 0.08, transparent: true, opacity: 0.34, depthWrite: false, clearcoat: 1.0,
    })
  );
  const mirrorGlassMat = track(
    new THREE.MeshStandardMaterial({ color: '#d8e6ec', roughness: 0.04, metalness: 0.98 })
  );
  const headlightMat = track(
    new THREE.MeshStandardMaterial({ color: '#fff8e6', emissive: '#ffdfaa', emissiveIntensity: 2.4, roughness: 0.12, metalness: 0.1 })
  );
  const haloMat = track(
    new THREE.MeshStandardMaterial({ color: '#e8f6ff', emissive: '#bfe8ff', emissiveIntensity: 2.2, roughness: 0.1, metalness: 0.1 })
  );
  const lightbarMat = track(
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffe9be', emissiveIntensity: 1.9, roughness: 0.18, metalness: 0.2 })
  );
  const brakeLightMat = track(
    new THREE.MeshStandardMaterial({ color: '#7a1914', emissive: '#e0281f', emissiveIntensity: 0.42, roughness: 0.22, metalness: 0.12 })
  );
  const reverseLightMat = track(
    new THREE.MeshStandardMaterial({ color: '#e4eaee', emissive: '#b4c2cb', emissiveIntensity: 0.25, roughness: 0.2, metalness: 0.1 })
  );
  const cableMat = track(
    new THREE.MeshStandardMaterial({ color: '#5c666e', roughness: 0.56, metalness: 0.72 })
  );
  const solarMat = track(
    new THREE.MeshStandardMaterial({ color: '#1b283c', roughness: 0.18, metalness: 0.74 })
  );
  const coilMat = track(
    new THREE.MeshStandardMaterial({
      color: isTrophy ? '#2563eb' : isMega ? '#eab308' : '#d44c22',
      roughness: 0.34,
      metalness: 0.48,
    })
  );

  const frontNose = isShort ? -1.76 : isThar ? -1.86 : isJeep ? -2.04 : isScorpio ? -2.18 : isVan ? -2.30 : isTrophy ? -2.26 : -2.16;
  const rearTail = isShort ? 1.64 : isThar ? 1.72 : isJeep ? 1.94 : isScorpio ? 2.16 : isVan ? 2.36 : isTrophy ? 2.20 : 2.14;
  const bodyLen = rearTail - frontNose;
  const bodyWidth = isMega ? 1.94 : isTrophy ? 2.00 : isScorpio ? 1.92 : isVan ? 1.90 : isThar ? 1.76 : isJeep ? 1.82 : isShort ? 1.66 : 1.80;
  const bodyZMid = (frontNose + rearTail) * 0.5;
  const cabHalfX = bodyWidth * 0.44;
  const transferCasePos = new THREE.Vector3(0, -0.26, 0.08);

  // 1. Ladder Frame Rails, Crossmembers, Transfer Case & Ribbed Skid Plate
  const railGeo = track(new THREE.BoxGeometry(0.14, isMega ? 0.26 : 0.19, bodyLen - 0.08));
  [-0.50, 0.50].forEach((rx) => {
    const rail = new THREE.Mesh(railGeo, chassisMat);
    rail.position.set(rx * (bodyWidth / 1.80), -0.34, bodyZMid);
    rail.castShadow = true;
    bodyGroup.add(rail);
  });
  // Frame crossmembers
  const xMemberGeo = track(new THREE.BoxGeometry(bodyWidth * 0.58, 0.11, 0.12));
  [-1.2, -0.25, 0.72, 1.55].forEach((cz) => {
    if (cz > frontNose + 0.35 && cz < rearTail - 0.25) {
      const xm = new THREE.Mesh(xMemberGeo, chassisMat);
      xm.position.set(0, -0.33, cz);
      bodyGroup.add(xm);
    }
  });
  // Transfer case & transmission housing
  const transCase = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.26, 0.72)), gunmetalMat);
  transCase.position.set(0, -0.24, -0.24);
  bodyGroup.add(transCase);
  const tCaseDrop = new THREE.Mesh(track(new THREE.CylinderGeometry(0.13, 0.15, 0.28, 10)), gunmetalMat);
  tCaseDrop.rotation.x = Math.PI / 2;
  tCaseDrop.position.set(0.11, -0.27, 0.08);
  bodyGroup.add(tCaseDrop);

  // Ribbed aluminum front skid plate
  const skidPlate = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.62, 0.06, 0.96)), gunmetalMat);
  skidPlate.position.set(0, -0.36, frontNose + 0.56);
  skidPlate.rotation.x = 0.30;
  bodyGroup.add(skidPlate);
  const skidRibGeo = track(new THREE.BoxGeometry(0.04, 0.03, 0.88));
  [-0.36, -0.18, 0, 0.18, 0.36].forEach((rx) => {
    const rib = new THREE.Mesh(skidRibGeo, chromeMat);
    rib.position.set(rx, -0.34, frontNose + 0.56);
    rib.rotation.x = 0.30;
    bodyGroup.add(rib);
  });

  // Underbody exhaust muffler + pipe routing
  const muffler = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.16, 0.62)), steelDarkMat);
  muffler.position.set(-0.34, -0.26, 0.45);
  bodyGroup.add(muffler);
  const exhaustRoute = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.34, -0.26, 0.72),
    new THREE.Vector3(-0.56, -0.24, 1.25),
    new THREE.Vector3(-0.68, -0.22, rearTail - 0.12),
  ]);
  bodyGroup.add(new THREE.Mesh(track(new THREE.TubeGeometry(exhaustRoute, 12, 0.038, 8, false)), steelDarkMat));

  // 2. Sculpted Lower Body Hull
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(frontNose + 0.02, -0.17);
  lowerShape.lineTo(rearTail - 0.03, -0.17);
  lowerShape.lineTo(rearTail, isVan ? 0.58 : isScorpio ? 0.56 : 0.49);
  lowerShape.lineTo(isShort || isThar ? 0.72 : isScorpio || isJeep ? 1.1 : 0.88, isVan ? 0.58 : isScorpio ? 0.56 : 0.49);
  lowerShape.lineTo(-0.84, 0.47);
  lowerShape.lineTo(frontNose + 0.09, isTrophy ? 0.34 : isScorpio ? 0.44 : 0.40);
  lowerShape.lineTo(frontNose, 0.12);
  lowerShape.closePath();

  const lowerGeo = track(
    new THREE.ExtrudeGeometry(lowerShape, {
      depth: bodyWidth,
      bevelEnabled: true,
      bevelThickness: 0.085,
      bevelSize: 0.06,
      bevelSegments: 3,
    })
  );
  lowerGeo.translate(0, 0, -bodyWidth * 0.5);
  lowerGeo.rotateY(-Math.PI / 2);
  lowerGeo.computeVertexNormals();
  const bodyLower = new THREE.Mesh(lowerGeo, paintMat);
  bodyLower.castShadow = true;
  bodyLower.receiveShadow = true;
  bodyGroup.add(bodyLower);

  // Subtle side character crease molding
  const creaseGeo = track(new THREE.BoxGeometry(bodyWidth + 0.21, 0.035, bodyLen - 0.52));
  const crease = new THREE.Mesh(creaseGeo, paintMat);
  crease.position.set(0, 0.29, bodyZMid);
  bodyGroup.add(crease);

  // Mud splatter band coating lower flanks
  const mudSkirt = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth + 0.22, 0.38, bodyLen + 0.16)), bodyMudMat);
  mudSkirt.position.set(0, 0.02, bodyZMid);
  bodyGroup.add(mudSkirt);

  // Low-profile flat-top off-road mudguards / fender flares + tucked inner wheel-well liners
  const flareHalfZ = wRadius * (isMega ? 0.86 : 0.96);
  const flareHeight = isMega ? 0.34 : isTrophy ? 0.22 : isVan ? 0.27 : 0.25;
  const flareBaseY = -0.17; // Flush with lower body hull edge so top stays strictly BELOW hood (0.40) & beltline (0.49)!
  const flareDepth = isTrophy ? 0.28 : isMega ? 0.26 : 0.20;
  const flareGeo = track(createFenderArchGeometry(flareHalfZ, flareHeight, flareDepth, 0.085));
  const wellGeo = track(new THREE.BoxGeometry(0.30, flareHeight + 0.04, flareHalfZ * 1.56));
  [
    [-bodyWidth * 0.5 - flareDepth * 0.32, spec.frontZ, true],
    [bodyWidth * 0.5 + flareDepth * 0.32, spec.frontZ, true],
    [-bodyWidth * 0.5 - flareDepth * 0.32, spec.rearZ, false],
    [bodyWidth * 0.5 + flareDepth * 0.32, spec.rearZ, false],
  ].forEach(([fx, fz, isF]) => {
    const f = new THREE.Mesh(flareGeo, isTrophy ? paintMat : trimMat);
    f.position.set(fx as number, flareBaseY, fz as number);
    f.castShadow = true;
    bodyGroup.add(f);

    const well = new THREE.Mesh(wellGeo, wheelWellMat);
    well.position.set((fx as number) * 0.82, flareBaseY + flareHeight * 0.48, fz as number);
    bodyGroup.add(well);

    // Rubber mud flaps hanging cleanly beneath the rear flare tail
    if (!isF) {
      const flap = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.28, 0.032)), trimMat);
      flap.position.set((fx as number) * 0.92, flareBaseY - 0.13, (fz as number) + flareHalfZ - 0.05);
      flap.rotation.x = 0.06;
      bodyGroup.add(flap);
    }
  });

  // Lower rocker trim + tubular rock-slider side steps
  const rockerStripe = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth + 0.19, 0.12, bodyLen - 0.38)), trimMat);
  rockerStripe.position.set(0, -0.02, bodyZMid);
  bodyGroup.add(rockerStripe);

  const sliderSpan = Math.max(1.2, (spec.rearZ - spec.frontZ) - wRadius * 1.65);
  const sliderZMid = (spec.frontZ + spec.rearZ) * 0.5;
  [-1, 1].forEach((side) => {
    const sx = side * (bodyWidth * 0.5 + 0.16);
    const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.038, 0.038, sliderSpan, 8)), steelDarkMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(sx, -0.22, sliderZMid);
    bar.castShadow = true;
    bodyGroup.add(bar);
    [-sliderSpan * 0.36, sliderSpan * 0.36].forEach((bz) => {
      const brk = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.04, 0.06)), steelDarkMat);
      brk.position.set(side * (bodyWidth * 0.5 + 0.06), -0.22, sliderZMid + bz);
      bodyGroup.add(brk);
    });
  });

  // Door panel vertical seam lines, black recessed door handles, and fuel filler cap
  const seamMat = chassisMat;
  const seamGeo = track(new THREE.BoxGeometry(0.015, 0.56, 0.018));
  const handleGeo = track(new THREE.BoxGeometry(0.032, 0.042, 0.15));
  const doorZs = isShort || isThar ? [-0.62, 0.32] : isVan ? [-0.82, 0.18] : [-0.74, 0.08, 0.88];
  [-1, 1].forEach((side) => {
    const px = side * (bodyWidth * 0.5 + 0.092);
    doorZs.forEach((dz) => {
      const seam = new THREE.Mesh(seamGeo, seamMat);
      seam.position.set(px, 0.21, dz);
      bodyGroup.add(seam);
    });
    // Exposed exterior door hinges on Thar & Jeep
    if (isThar || isJeep) {
      const hingeGeo = track(new THREE.BoxGeometry(0.045, 0.075, 0.06));
      [0.10, 0.34].forEach((hy) => {
        const h = new THREE.Mesh(hingeGeo, steelDarkMat);
        h.position.set(px + side * 0.015, hy, -0.60);
        bodyGroup.add(h);
      });
    }
    // Front door handle
    const h1 = new THREE.Mesh(handleGeo, isScorpio ? chromeMat : steelDarkMat);
    h1.position.set(px + side * 0.01, 0.34, -0.10);
    bodyGroup.add(h1);
    // Rear door handle on 4/5-door rigs
    if (!isShort && !isVan && !isThar) {
      const h2 = new THREE.Mesh(handleGeo, isScorpio ? chromeMat : steelDarkMat);
      h2.position.set(px + side * 0.01, 0.34, 0.64);
      bodyGroup.add(h2);
    }
  });
  // Fuel filler cap on left rear quarter panel
  const fuelCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 12)), steelDarkMat);
  fuelCap.rotation.z = Math.PI / 2;
  fuelCap.position.set(-(bodyWidth * 0.5 + 0.095), 0.26, rearTail - 0.58);
  bodyGroup.add(fuelCap);

  // Hood power bulge, louver vents, latches & archetype-specific supercharger/jack
  const hoodZ = frontNose + 0.72;
  const hoodBulge = new THREE.Mesh(
    track(new THREE.BoxGeometry(bodyWidth * 0.50, isMega ? 0.11 : 0.08, 0.96)),
    paintMat
  );
  hoodBulge.position.set(0, 0.47, hoodZ);
  hoodBulge.rotation.x = 0.045;
  hoodBulge.castShadow = true;
  bodyGroup.add(hoodBulge);

  if (isMega) {
    // Huge chrome V8 supercharger blower + butterfly red intake scoops popping out of hood!
    const blower = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.24, 0.54)), chromeMat);
    blower.position.set(0, 0.60, hoodZ);
    blower.castShadow = true;
    bodyGroup.add(blower);
    const scoop = new THREE.Mesh(track(new THREE.BoxGeometry(0.48, 0.15, 0.36)), gunmetalMat);
    scoop.position.set(0, 0.78, hoodZ - 0.06);
    bodyGroup.add(scoop);
    [-0.13, 0, 0.13].forEach((bx) => {
      const bf = new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12)), redAccentMat);
      bf.rotation.x = Math.PI / 2;
      bf.position.set(bx, 0.78, hoodZ - 0.24);
      bodyGroup.add(bf);
    });
  } else {
    // Twin dark hood louver heat vents + forward intake slot
    const ventGeo = track(new THREE.BoxGeometry(0.20, 0.025, 0.32));
    [-bodyWidth * 0.17, bodyWidth * 0.17].forEach((vx) => {
      const vent = new THREE.Mesh(ventGeo, trimMat);
      vent.position.set(vx, 0.515, hoodZ + 0.05);
      vent.rotation.x = 0.045;
      bodyGroup.add(vent);
    });
    const slot = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.30, 0.045, 0.06)), wheelWellMat);
    slot.position.set(0, 0.50, hoodZ - 0.44);
    bodyGroup.add(slot);
  }
  // Hood latches (rubber/steel straps)
  [-bodyWidth * 0.42, bodyWidth * 0.42].forEach((lx) => {
    const latch = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.11, 0.05)), steelDarkMat);
    latch.position.set(lx, 0.40, frontNose + 0.18);
    bodyGroup.add(latch);
  });

  // Whip CB radio antenna on front fender
  const antX = -bodyWidth * 0.47;
  const antBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.042, 0.08, 8)), chromeMat);
  antBase.position.set(antX, 0.48, frontNose + 0.92);
  bodyGroup.add(antBase);
  const antWhip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.015, 1.45, 6)), steelDarkMat);
  antWhip.position.set(antX, 1.22, frontNose + 0.96);
  antWhip.rotation.x = -0.06;
  bodyGroup.add(antWhip);
  const antTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.025, 6, 6)), redAccentMat);
  antTip.position.set(antX, 1.94, frontNose + 1.0);
  bodyGroup.add(antTip);

  // Dual-stalk Side Mirrors
  [-1, 1].forEach((side) => {
    const mx = side * (bodyWidth * 0.5 + 0.22);
    const mz = isShort ? -0.58 : -0.66;
    const stalkU = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.032, 0.035)), steelDarkMat);
    stalkU.position.set(side * (bodyWidth * 0.5 + 0.10), 0.62, mz);
    const stalkL = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.032, 0.035)), steelDarkMat);
    stalkL.position.set(side * (bodyWidth * 0.5 + 0.10), 0.52, mz);
    const housing = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.22, 0.15)), steelDarkMat);
    housing.position.set(mx, 0.59, mz);
    housing.castShadow = true;
    const lens = new THREE.Mesh(track(new THREE.PlaneGeometry(0.11, 0.18)), mirrorGlassMat);
    lens.position.set(mx, 0.59, mz + 0.078);
    bodyGroup.add(stalkU, stalkL, housing, lens);
  });

  // 3. Body-Style Specific Upper Cabin, Rollcages, Roof Racks & Cargo Gear
  if (isShort) {
    // Open-top Jeep Rock Crawler: half-doors + X-braced exo rollcage + hood high-lift jack
    const cageTube = (pts: THREE.Vector3[], rad = 0.044) =>
      track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, rad, 8, false));

    [-cabHalfX, cabHalfX].forEach((cx) => {
      const sideBar = new THREE.Mesh(
        cageTube([
          new THREE.Vector3(cx, 0.48, -0.78),
          new THREE.Vector3(cx, 1.24, -0.56),
          new THREE.Vector3(cx, 1.24, 0.90),
          new THREE.Vector3(cx, 0.48, 1.40),
        ]),
        steelDarkMat
      );
      sideBar.castShadow = true;
      bodyGroup.add(sideBar);

      // Diagonal side reinforcement bar
      const diag = new THREE.Mesh(
        cageTube([
          new THREE.Vector3(cx, 0.52, 0.92),
          new THREE.Vector3(cx, 1.22, 0.20),
        ], 0.032),
        steelDarkMat
      );
      bodyGroup.add(diag);
    });
    const crossGeo = track(new THREE.BoxGeometry(cabHalfX * 2.06, 0.07, 0.07));
    [-0.54, 0.18, 0.88].forEach((cz) => {
      const bar = new THREE.Mesh(crossGeo, steelDarkMat);
      bar.position.set(0, 1.24, cz);
      bodyGroup.add(bar);
    });
    // X-brace over rear cargo bay
    const x1 = new THREE.Mesh(cageTube([new THREE.Vector3(-cabHalfX, 1.22, 0.22), new THREE.Vector3(cabHalfX, 1.22, 0.88)], 0.03), redAccentMat);
    const x2 = new THREE.Mesh(cageTube([new THREE.Vector3(cabHalfX, 1.22, 0.22), new THREE.Vector3(-cabHalfX, 1.22, 0.88)], 0.03), redAccentMat);
    bodyGroup.add(x1, x2);

    // Windshield frame & glass + wipers
    const wsFrame = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.88, 0.78, 0.06)), paintMat);
    wsFrame.position.set(0, 0.86, -0.68);
    wsFrame.rotation.x = 0.26;
    const windshield = new THREE.Mesh(track(new THREE.PlaneGeometry(bodyWidth * 0.78, 0.66)), glassMat);
    windshield.position.set(0, 0.86, -0.715);
    windshield.rotation.x = -Math.PI + 0.26;
    windshield.renderOrder = 2;
    bodyGroup.add(windshield, wsFrame);

    // Red hood-mounted Hi-Lift farm jack
    const hiLift = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.09, 1.05)), redAccentMat);
    hiLift.position.set(0, 0.56, -0.92);
    hiLift.rotation.y = Math.PI / 2;
    bodyGroup.add(hiLift);
  } else if (isThar) {
    // Thar 4x4: boxy matte-black removable hardtop roof + upright windshield + rear quarter glass + interior sport bar
    const hardtop = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.94, 0.12, 2.28)), trimMat);
    hardtop.position.set(0, 1.28, 0.44);
    hardtop.castShadow = true;
    bodyGroup.add(hardtop);

    // Side hardtop corner panels & dark tinted rear cargo windows
    const sideRearGeo = track(new THREE.BoxGeometry(0.10, 0.78, 1.28));
    [-cabHalfX, cabHalfX].forEach((sx) => {
      const sr = new THREE.Mesh(sideRearGeo, trimMat);
      sr.position.set(sx, 0.88, 0.92);
      bodyGroup.add(sr);
      const win = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.46, 0.84)), glassMat);
      win.position.set(sx, 0.92, 0.92);
      bodyGroup.add(win);
      const ap = new THREE.Mesh(track(new THREE.BoxGeometry(0.10, 0.82, 0.10)), paintMat);
      ap.position.set(sx, 0.88, -0.68);
      ap.rotation.x = 0.20;
      ap.castShadow = true;
      bodyGroup.add(ap);
      const bp = new THREE.Mesh(track(new THREE.BoxGeometry(0.10, 0.82, 0.12)), trimMat);
      bp.position.set(sx, 0.88, 0.22);
      bodyGroup.add(bp);
    });
    // Back hardtop glass & rear door framing
    const rearPanel = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.92, 0.74, 0.08)), glassMat);
    rearPanel.position.set(0, 0.89, rearTail - 0.16);
    bodyGroup.add(rearPanel);
    const roofRib = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.76, 0.04, 1.9)), steelDarkMat);
    roofRib.position.set(0, 1.35, 0.48);
    bodyGroup.add(roofRib);

    // Upright boxy windshield
    const windshield = new THREE.Mesh(track(new THREE.PlaneGeometry(bodyWidth * 0.82, 0.72)), glassMat);
    windshield.position.set(0, 0.88, -0.71);
    windshield.rotation.x = -Math.PI + 0.20;
    windshield.renderOrder = 2;
    bodyGroup.add(windshield);
  } else if (isScorpio) {
    // Scorpio SUV: tall bold stepped 5-door SUV cabin + chrome roof rails + rear roof spoiler + full tinted glazing
    const roofMain = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.92, 0.14, 2.86)), paintMat);
    roofMain.position.set(0, 1.34, 0.56);
    roofMain.castShadow = true;
    roofMain.receiveShadow = true;
    bodyGroup.add(roofMain);

    // Stepped Scorpio-style raised roof brow near rear
    const roofStep = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.86, 0.08, 1.78)), paintMat);
    roofStep.position.set(0, 1.43, 1.05);
    bodyGroup.add(roofStep);

    // Silver roof rails
    const railBarGeo = track(new THREE.CylinderGeometry(0.028, 0.028, 2.38, 8));
    railBarGeo.rotateX(Math.PI / 2);
    [-bodyWidth * 0.36, bodyWidth * 0.36].forEach((rx) => {
      const rr = new THREE.Mesh(railBarGeo, chromeMat);
      rr.position.set(rx, 1.50, 0.68);
      bodyGroup.add(rr);
    });
    // Rear aerodynamic roof spoiler
    const spoiler = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.84, 0.08, 0.30)), steelDarkMat);
    spoiler.position.set(0, 1.40, rearTail - 0.10);
    spoiler.rotation.x = 0.16;
    bodyGroup.add(spoiler);

    // Full-length pillars & rear hatch side cladding
    const pillarGeo = track(new THREE.BoxGeometry(0.10, 0.86, 0.12));
    [-cabHalfX, cabHalfX].forEach((px) => {
      const a = new THREE.Mesh(pillarGeo, steelDarkMat);
      a.position.set(px, 0.92, -0.80);
      a.rotation.x = 0.36;
      a.castShadow = true;
      const b = new THREE.Mesh(pillarGeo, steelDarkMat);
      b.position.set(px, 0.92, 0.10);
      const c = new THREE.Mesh(pillarGeo, steelDarkMat);
      c.position.set(px, 0.92, 0.98);
      const d = new THREE.Mesh(pillarGeo, paintMat);
      d.position.set(px, 0.92, rearTail - 0.24);
      const sideGlass = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.56, 2.68)), glassMat);
      sideGlass.position.set(px, 0.95, 0.62);
      bodyGroup.add(a, b, c, d, sideGlass);
    });
    const windshield = new THREE.Mesh(track(new THREE.PlaneGeometry(bodyWidth * 0.84, 0.80)), glassMat);
    windshield.position.set(0, 0.92, -0.82);
    windshield.rotation.x = -Math.PI + 0.36;
    windshield.renderOrder = 2;
    const rearGlass = new THREE.Mesh(track(new THREE.PlaneGeometry(bodyWidth * 0.82, 0.64)), glassMat);
    rearGlass.position.set(0, 0.96, rearTail - 0.16);
    rearGlass.renderOrder = 2;
    bodyGroup.add(windshield, rearGlass);
  } else if (isJeep) {
    // Classic 4-Door Wrangler Rubicon: flat hood, removable open sport-bar roof rack, tall boxy stance
    const roofCap = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.92, 0.08, 2.52)), trimMat);
    roofCap.position.set(0, 1.28, 0.52);
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    // Tubular perimeter exo-sport bar visible along edges
    [-cabHalfX, cabHalfX].forEach((cx) => {
      const topTube = new THREE.Mesh(
        track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
          new THREE.Vector3(cx, 0.50, -0.78),
          new THREE.Vector3(cx, 1.26, -0.58),
          new THREE.Vector3(cx, 1.26, 1.72),
          new THREE.Vector3(cx, 0.52, rearTail - 0.12),
        ]), 18, 0.045, 8, false)),
        steelDarkMat
      );
      topTube.castShadow = true;
      bodyGroup.add(topTube);

      const bp = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.78, 0.10)), steelDarkMat);
      bp.position.set(cx, 0.88, 0.12);
      const cp = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.78, 0.10)), steelDarkMat);
      cp.position.set(cx, 0.88, 0.96);
      bodyGroup.add(bp, cp);
    });
    // Roof basket crossbars + red traction board
    [-0.2, 0.55, 1.25].forEach((rz) => {
      const cb = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.84, 0.04, 0.05)), steelDarkMat);
      cb.position.set(0, 1.35, rz);
      bodyGroup.add(cb);
    });
    const tb = new THREE.Mesh(track(new THREE.BoxGeometry(0.36, 0.045, 1.12)), redAccentMat);
    tb.position.set(-0.34, 1.38, 0.55);
    bodyGroup.add(tb);

    // Classic upright framed windshield
    const wsFrame = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.88, 0.78, 0.06)), paintMat);
    wsFrame.position.set(0, 0.88, -0.70);
    wsFrame.rotation.x = 0.22;
    const windshield = new THREE.Mesh(track(new THREE.PlaneGeometry(bodyWidth * 0.78, 0.66)), glassMat);
    windshield.position.set(0, 0.88, -0.735);
    windshield.rotation.x = -Math.PI + 0.22;
    windshield.renderOrder = 2;
    bodyGroup.add(windshield, wsFrame);
  } else if (isVan) {
    // Heavy Expedition Overland Camper: armored box + roof solar + awning + climb ladder + RotopaX packs
    const cabRoof = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.94, 0.12, 1.56)), paintMat);
    cabRoof.position.set(0, 1.29, -0.25);
    cabRoof.castShadow = true;
    bodyGroup.add(cabRoof);

    const camperShell = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.96, 1.08, 2.06)), paintMat);
    camperShell.position.set(0, 1.09, 1.28);
    camperShell.castShadow = true;
    camperShell.receiveShadow = true;
    bodyGroup.add(camperShell);

    // Armored corner trim on camper box
    const cornerGeo = track(new THREE.BoxGeometry(0.08, 1.12, 0.08));
    [[-1, 0.28], [1, 0.28], [-1, 2.28], [1, 2.28]].forEach(([sx, cz]) => {
      const c = new THREE.Mesh(cornerGeo, steelDarkMat);
      c.position.set(sx * bodyWidth * 0.48, 1.09, cz);
      bodyGroup.add(c);
    });

    // Recessed tinted camper windows
    const sideWin = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.99, 0.34, 1.18)), glassMat);
    sideWin.position.set(0, 1.18, 1.26);
    bodyGroup.add(sideWin);
    const sideWinFrame = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.975, 0.40, 1.26)), steelDarkMat);
    sideWinFrame.position.set(0, 1.18, 1.26);
    bodyGroup.add(sideWinFrame);

    // Hard-shell roof tent + solar panel
    const roofTent = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.78, 0.20, 1.62)), trimMat);
    roofTent.position.set(0, 1.73, 1.20);
    roofTent.castShadow = true;
    bodyGroup.add(roofTent);
    const solar = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.62, 0.03, 0.92)), solarMat);
    solar.position.set(0, 1.845, 1.18);
    bodyGroup.add(solar);

    // Side rolled-up canvas awning
    const awning = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 1.92, 10)), trimMat);
    awning.rotation.x = Math.PI / 2;
    awning.position.set(bodyWidth * 0.52, 1.54, 1.26);
    bodyGroup.add(awning);

    // Rear aluminum climb ladder
    const lX = 0.58;
    const lZ = rearTail + 0.08;
    [-0.18, 0.18].forEach((ox) => {
      const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 1.52, 0.04)), chromeMat);
      rail.position.set(lX + ox, 0.92, lZ);
      bodyGroup.add(rail);
    });
    for (let i = 0; i < 6; i++) {
      const rung = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.03, 0.03)), chromeMat);
      rung.position.set(lX, 0.30 + i * 0.24, lZ);
      bodyGroup.add(rung);
    }

    // Twin RotopaX fuel/water packs on side
    const fuelPack = new THREE.Mesh(track(new THREE.BoxGeometry(0.10, 0.38, 0.32)), redAccentMat);
    fuelPack.position.set(-(bodyWidth * 0.52), 0.92, 0.85);
    const waterPack = new THREE.Mesh(track(new THREE.BoxGeometry(0.10, 0.38, 0.32)), blueAnodizedMat);
    waterPack.position.set(-(bodyWidth * 0.52), 0.92, 1.25);
    bodyGroup.add(fuelPack, waterPack);

    // A-pillars & windshield
    const aPillarGeo = track(new THREE.BoxGeometry(0.1, 0.9, 0.1));
    [-cabHalfX, cabHalfX].forEach((px) => {
      const p = new THREE.Mesh(aPillarGeo, steelDarkMat);
      p.position.set(px, 0.88, -0.84);
      p.rotation.x = 0.34;
      p.castShadow = true;
      bodyGroup.add(p);
    });
    const windshield = new THREE.Mesh(track(new THREE.PlaneGeometry(bodyWidth * 0.84, 0.8)), glassMat);
    windshield.position.set(0, 0.88, -0.85);
    windshield.rotation.x = -Math.PI + 0.34;
    windshield.renderOrder = 2;
    bodyGroup.add(windshield);
  } else {
    // Crew-cab Pickup, Mega Mud Bogger, and Baja Trophy Prerunner
    const roof = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.92, 0.10, 1.76)), paintMat);
    roof.position.set(0, 1.25, -0.02);
    roof.castShadow = true;
    roof.receiveShadow = true;
    bodyGroup.add(roof);

    // Subtle roof rack basket + traction boards on Pickup
    if (style === 'pickup') {
      const rackBarGeo = track(new THREE.BoxGeometry(bodyWidth * 0.82, 0.04, 0.05));
      [-0.56, 0.0, 0.52].forEach((rz) => {
        const rb = new THREE.Mesh(rackBarGeo, steelDarkMat);
        rb.position.set(0, 1.34, rz);
        bodyGroup.add(rb);
      });
      const boardGeo = track(new THREE.BoxGeometry(0.32, 0.04, 0.95));
      const board = new THREE.Mesh(boardGeo, redAccentMat);
      board.position.set(-0.34, 1.37, 0.0);
      bodyGroup.add(board);
      const board2 = new THREE.Mesh(boardGeo, amberAccentMat);
      board2.position.set(0.34, 1.37, 0.0);
      bodyGroup.add(board2);
    }

    // Baja roof scoop + rear amber dust lightbar on Prerunner
    if (isTrophy) {
      const roofScoop = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.12, 0.54)), paintMat);
      roofScoop.position.set(0, 1.35, -0.24);
      bodyGroup.add(roofScoop);
      const amberDustBar = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.54, 0.065, 0.06)), amberAccentMat);
      amberDustBar.position.set(0, 1.32, 0.84);
      bodyGroup.add(amberDustBar);
    }

    const aPillarGeo = track(new THREE.BoxGeometry(0.09, 0.88, 0.09));
    [-cabHalfX, cabHalfX].forEach((px) => {
      const p = new THREE.Mesh(aPillarGeo, steelDarkMat);
      p.position.set(px, 0.84, -0.78);
      p.rotation.x = isTrophy ? 0.5 : 0.42;
      p.castShadow = true;
      bodyGroup.add(p);
    });
    const bPillarGeo = track(new THREE.BoxGeometry(0.09, 0.82, 0.1));
    [-cabHalfX, cabHalfX].forEach((px) => {
      const b = new THREE.Mesh(bPillarGeo, steelDarkMat);
      b.position.set(px, 0.84, 0.12);
      bodyGroup.add(b);
      const c = new THREE.Mesh(bPillarGeo, steelDarkMat);
      c.position.set(px, 0.84, 0.82);
      bodyGroup.add(c);
    });

    const windshield = new THREE.Mesh(track(new THREE.PlaneGeometry(bodyWidth * 0.82, 0.8)), glassMat);
    windshield.position.set(0, 0.85, -0.79);
    windshield.rotation.x = -Math.PI + (isTrophy ? 0.5 : 0.42);
    windshield.renderOrder = 2;
    bodyGroup.add(windshield);

    const rearGlass = new THREE.Mesh(track(new THREE.PlaneGeometry(bodyWidth * 0.82, 0.7)), glassMat);
    rearGlass.position.set(0, 0.85, 0.83);
    rearGlass.renderOrder = 2;
    bodyGroup.add(rearGlass);

    // Pickup bed floor + ribbed rails + bed toolbox
    const bedFloor = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.86, 0.08, 1.32)), trimMat);
    bedFloor.position.set(0, 0.48, 1.38);
    bedFloor.receiveShadow = true;
    bodyGroup.add(bedFloor);

    if (style === 'pickup') {
      const toolbox = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.82, 0.28, 0.36)), gunmetalMat);
      toolbox.position.set(0, 0.64, 1.02);
      toolbox.castShadow = true;
      bodyGroup.add(toolbox);
    }

    // Fastback tube chase rack / rollbar
    const rollCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-cabHalfX * 0.96, 0.48, isTrophy ? 2.02 : 1.56),
      new THREE.Vector3(-cabHalfX * 0.94, 1.24, 1.02),
      new THREE.Vector3(cabHalfX * 0.94, 1.24, 1.02),
      new THREE.Vector3(cabHalfX * 0.96, 0.48, isTrophy ? 2.02 : 1.56),
    ]);
    const rollBar = new THREE.Mesh(track(new THREE.TubeGeometry(rollCurve, 18, isTrophy ? 0.056 : 0.045, 8, false)), steelDarkMat);
    rollBar.castShadow = true;
    bodyGroup.add(rollBar);

    if (isMega) {
      // Twin tall chrome diesel exhaust stacks with angled rain caps
      const stackGeo = track(new THREE.CylinderGeometry(0.085, 0.075, 1.34, 12));
      [-cabHalfX * 0.82, cabHalfX * 0.82].forEach((sx) => {
        const st = new THREE.Mesh(stackGeo, chromeMat);
        st.position.set(sx, 1.18, 0.98);
        st.castShadow = true;
        bodyGroup.add(st);
        const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 12)), chromeMat);
        cap.position.set(sx, 1.88, 1.02);
        cap.rotation.x = 0.42;
        bodyGroup.add(cap);
      });
    }
  }

  // Windshield wiper blades
  const wiperGeo = track(new THREE.BoxGeometry(0.46, 0.02, 0.025));
  [-0.28, 0.24].forEach((wx) => {
    const wp = new THREE.Mesh(wiperGeo, chassisMat);
    wp.position.set(wx, 0.50, isShort ? -0.78 : isVan ? -0.99 : -0.95);
    wp.rotation.z = 0.18;
    bodyGroup.add(wp);
  });

  // 4. Front Fascia: Recessed Radiator Grille, Projector LED Halos, Bullbar, Fog Lights, Winch Cable Spool
  const grilleRecess = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.68, 0.34, 0.08)), wheelWellMat);
  grilleRecess.position.set(0, 0.17, frontNose - 0.01);
  bodyGroup.add(grilleRecess);

  if (isRoundHeadlight) {
    // Iconic 7-slot vertical slatted grille (Jeep, Thar, Ridge Crawler)
    const vBarGeo = track(new THREE.BoxGeometry(0.062, 0.30, 0.045));
    for (let i = -3; i <= 3; i++) {
      const vb = new THREE.Mesh(vBarGeo, isThar ? trimMat : paintMat);
      vb.position.set(i * 0.115, 0.17, frontNose - 0.045);
      bodyGroup.add(vb);
    }
  } else if (isScorpio) {
    // Bold Scorpio chrome 6-tooth vertical grille + center emblem
    const vToothGeo = track(new THREE.BoxGeometry(0.052, 0.28, 0.055));
    for (let i = -2.5; i <= 2.5; i += 1) {
      const vt = new THREE.Mesh(vToothGeo, chromeMat);
      vt.position.set(i * 0.16, 0.18, frontNose - 0.048);
      bodyGroup.add(vt);
    }
    const barTop = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.64, 0.04, 0.05)), chromeMat);
    barTop.position.set(0, 0.32, frontNose - 0.045);
    const barBot = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.64, 0.04, 0.05)), chromeMat);
    barBot.position.set(0, 0.04, frontNose - 0.045);
    bodyGroup.add(barTop, barBot);
  } else {
    const slatGeo = track(new THREE.BoxGeometry(bodyWidth * 0.64, 0.042, 0.045));
    for (let i = -1; i <= 1; i++) {
      const s = new THREE.Mesh(slatGeo, isTrophy ? gunmetalMat : chromeMat);
      s.position.set(0, 0.17 + i * 0.095, frontNose - 0.045);
      bodyGroup.add(s);
    }
    // Center emblem badge
    const badge = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.075, 0.055)), redAccentMat);
    badge.position.set(0, 0.17, frontNose - 0.055);
    bodyGroup.add(badge);
  }

  // Projector LED headlights with glowing DRL halo rings
  const hlHaloGeo = isRoundHeadlight
    ? track(new THREE.TorusGeometry(0.125, 0.018, 8, 18))
    : track(new THREE.BoxGeometry(0.28, 0.21, 0.06));
  const hlLensGeo = isRoundHeadlight
    ? track(new THREE.CylinderGeometry(0.105, 0.105, 0.07, 14))
    : track(new THREE.BoxGeometry(0.22, 0.15, 0.08));
  if (isRoundHeadlight) hlLensGeo.rotateX(Math.PI / 2);

  [-bodyWidth * 0.39, bodyWidth * 0.39].forEach((hx) => {
    const hl = new THREE.Mesh(hlLensGeo, headlightMat);
    hl.position.set(hx, 0.19, frontNose - 0.03);
    bodyGroup.add(hl);
    const halo = new THREE.Mesh(hlHaloGeo, haloMat);
    halo.position.set(hx, 0.19, frontNose - 0.045);
    bodyGroup.add(halo);
    const sig = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.14, 0.08)), amberAccentMat);
    sig.position.set(hx * 1.18, 0.19, frontNose + 0.02);
    bodyGroup.add(sig);
  });

  // Heavy-duty front winch bumper + bullbar + dual round fog lights + wound steel cable spool
  const bumperZ = frontNose - 0.14;
  const fBumper = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth + 0.24, 0.24, 0.36)), steelDarkMat);
  fBumper.position.set(0, -0.14, bumperZ);
  fBumper.castShadow = true;
  bodyGroup.add(fBumper);

  const bullCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, -0.04, bumperZ - 0.09),
    new THREE.Vector3(-0.38, isMega ? 0.62 : isShort ? 0.56 : 0.36, bumperZ - (isMega ? 0.34 : isShort ? 0.28 : 0.18)),
    new THREE.Vector3(0.38, isMega ? 0.62 : isShort ? 0.56 : 0.36, bumperZ - (isMega ? 0.34 : isShort ? 0.28 : 0.18)),
    new THREE.Vector3(0.56, -0.04, bumperZ - 0.09),
  ]);
  const bullBar = new THREE.Mesh(track(new THREE.TubeGeometry(bullCurve, 18, 0.044, 8, false)), steelDarkMat);
  bullBar.castShadow = true;
  bodyGroup.add(bullBar);

  // Dual round LED fog lamps mounted inside bullbar
  const fogHousingGeo = track(new THREE.CylinderGeometry(0.09, 0.08, 0.09, 12));
  fogHousingGeo.rotateX(Math.PI / 2);
  const fogLensGeo = track(new THREE.CylinderGeometry(0.072, 0.072, 0.02, 12));
  fogLensGeo.rotateX(Math.PI / 2);
  [-0.22, 0.22].forEach((fx) => {
    const fh = new THREE.Mesh(fogHousingGeo, steelDarkMat);
    fh.position.set(fx, 0.12, bumperZ - 0.16);
    const fl = new THREE.Mesh(fogLensGeo, lightbarMat);
    fl.position.set(fx, 0.12, bumperZ - 0.205);
    bodyGroup.add(fh, fl);
  });

  // Winch drum with wound steel cable texture look (flanges + cable spool)
  const winchDrum = new THREE.Mesh(track(new THREE.CylinderGeometry(0.088, 0.088, 0.36, 14)), cableMat);
  winchDrum.rotation.z = Math.PI / 2;
  winchDrum.position.set(0, -0.02, bumperZ - 0.04);
  bodyGroup.add(winchDrum);
  [-0.18, 0.18].forEach((wx) => {
    const flange = new THREE.Mesh(track(new THREE.CylinderGeometry(0.115, 0.115, 0.028, 12)), steelDarkMat);
    flange.rotation.z = Math.PI / 2;
    flange.position.set(wx, -0.02, bumperZ - 0.04);
    bodyGroup.add(flange);
  });

  const fairleadLocal = new THREE.Vector3(0, -0.09, bumperZ - 0.22);
  const fairlead = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.12, 0.07)), chromeMat);
  fairlead.position.copy(fairleadLocal);
  bodyGroup.add(fairlead);

  // Red D-ring recovery shackles + steel mounting clevis tabs
  const shackleGeo = track(new THREE.TorusGeometry(0.068, 0.024, 8, 12));
  [-0.64, 0.64].forEach((sx) => {
    const tab = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.10, 0.12)), gunmetalMat);
    tab.position.set(sx, -0.15, bumperZ - 0.15);
    const sh = new THREE.Mesh(shackleGeo, redAccentMat);
    sh.position.set(sx, -0.20, bumperZ - 0.20);
    sh.rotation.y = Math.PI / 2;
    bodyGroup.add(tab, sh);
  });

  // 5. Rear Fascia: Multi-lens Taillights, Reverse Lamps, Tailgate Handle, License Plate & Class-III Tow Hitch
  [-bodyWidth * 0.43, bodyWidth * 0.43].forEach((tx) => {
    const house = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.28, 0.09)), steelDarkMat);
    house.position.set(tx, 0.24, rearTail + 0.01);
    const tl = new THREE.Mesh(track(new THREE.BoxGeometry(0.19, 0.16, 0.05)), brakeLightMat);
    tl.position.set(tx, 0.28, rearTail + 0.04);
    const rev = new THREE.Mesh(track(new THREE.BoxGeometry(0.19, 0.065, 0.05)), reverseLightMat);
    rev.position.set(tx, 0.15, rearTail + 0.04);
    bodyGroup.add(house, tl, rev);
  });

  const tgHandle = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.075, 0.05)), steelDarkMat);
  tgHandle.position.set(0, 0.36, rearTail + 0.03);
  bodyGroup.add(tgHandle);

  const plateBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 0.18, 0.03)), chromeMat);
  plateBox.position.set(0, -0.12, rearTail + 0.27);
  bodyGroup.add(plateBox);

  const rBumper = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth + 0.22, 0.22, 0.28)), steelDarkMat);
  rBumper.position.set(0, -0.14, rearTail + 0.12);
  rBumper.castShadow = true;
  bodyGroup.add(rBumper);

  // Class-III tow hitch receiver & chrome ball
  const hitchBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.14, 0.22)), chassisMat);
  hitchBox.position.set(0, -0.28, rearTail + 0.20);
  const hitchBall = new THREE.Mesh(track(new THREE.SphereGeometry(0.052, 10, 10)), chromeMat);
  hitchBall.position.set(0, -0.20, rearTail + 0.28);
  bodyGroup.add(hitchBox, hitchBall);

  // Roof LED Lightbar with mounting brackets
  const lbZ = isVan ? -0.92 : isShort ? -0.58 : -0.82;
  const lightbarHousing = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.74, 0.095, 0.11)), steelDarkMat);
  lightbarHousing.position.set(0, 1.32, lbZ);
  const lightbarLens = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.69, 0.06, 0.04)), lightbarMat);
  lightbarLens.position.set(0, 1.32, lbZ - 0.05);
  bodyGroup.add(lightbarHousing, lightbarLens);

  // Snorkel intake on Pickup, Mega, Expedition, and Thar rigs
  if (!isShort && !isTrophy && !isScorpio) {
    const snorkelCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bodyWidth * 0.53, 0.36, -1.25),
      new THREE.Vector3(bodyWidth * 0.54, 0.45, -0.78),
      new THREE.Vector3(bodyWidth * 0.5, 1.32, -0.52),
      new THREE.Vector3(bodyWidth * 0.5, 1.36, -0.40),
    ]);
    bodyGroup.add(new THREE.Mesh(track(new THREE.TubeGeometry(snorkelCurve, 12, 0.05, 8, false)), trimMat));
  }

  // Spare mud tire(s) with steel rim inset
  const spareTireMat = track(
    new THREE.MeshStandardMaterial({
      color: '#d6d6da',
      map: textures.tireAlbedo,
      normalMap: textures.tireNormal,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: textures.tireRoughness,
      roughness: 0.92,
      metalness: 0.06,
    })
  );
  const spareGeo = track(createTireGeometry(wRadius * 0.78, wWidth * 0.78));
  const spareRimGeo = track(new THREE.CylinderGeometry(wRadius * 0.42, wRadius * 0.42, wWidth * 0.62, 12));
  spareRimGeo.rotateZ(Math.PI / 2);

  const makeSpare = () => {
    const g = new THREE.Group();
    const t = new THREE.Mesh(spareGeo, spareTireMat);
    t.castShadow = true;
    const r = new THREE.Mesh(spareRimGeo, gunmetalMat);
    g.add(t, r);
    return g;
  };
  const spare1 = makeSpare();
  if (isRearSpare) {
    spare1.position.set(isVan ? -0.34 : 0, isThar || isJeep ? 0.72 : 0.74, rearTail + 0.22);
    spare1.rotation.y = Math.PI / 2;
    bodyGroup.add(spare1);
  } else if (!isScorpio) {
    spare1.position.set(isTrophy ? 0.30 : 0.06, 0.76, isTrophy ? 1.54 : 1.52);
    spare1.rotation.z = Math.PI / 2;
    spare1.rotation.x = 0.26;
    bodyGroup.add(spare1);
  }
  if (isTrophy) {
    const spare2 = makeSpare();
    spare2.position.set(-0.30, 0.78, 1.62);
    spare2.rotation.z = Math.PI / 2;
    spare2.rotation.x = 0.34;
    bodyGroup.add(spare2);
  }

  // Red jerry can on pickup/expedition
  if (style === 'pickup' || isVan) {
    const jerryCan = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 0.38, 0.32)), redAccentMat);
    jerryCan.position.set(-0.56, isVan ? 0.74 : 0.72, isVan ? rearTail + 0.14 : 1.62);
    bodyGroup.add(jerryCan);
  }

  // Exhaust tip reference for particle system
  const exhaustLocal = isMega
    ? new THREE.Vector3(-cabHalfX * 0.82, 1.88, 1.02)
    : new THREE.Vector3(-0.68, -0.22, rearTail + 0.14);
  if (!isMega) {
    const exhaustTip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.062, 0.055, 0.34, 12)), chromeMat);
    exhaustTip.rotation.x = Math.PI / 2;
    exhaustTip.position.set(-0.68, -0.22, rearTail + 0.06);
    bodyGroup.add(exhaustTip);
  }

  // 6. Interior Cabin: Glowing Gauge Cluster, Center Console Shifters, Headrests, Driver & Backseat Passenger
  const dash = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.84, 0.28, 0.38)), trimMat);
  dash.position.set(0, 0.56, -0.58);
  bodyGroup.add(dash);

  const gaugeScreen = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.32, 0.10)),
    track(new THREE.MeshStandardMaterial({ color: '#102820', emissive: '#34d399', emissiveIntensity: 1.4, roughness: 0.2 }))
  );
  gaugeScreen.position.set(-0.38, 0.63, -0.385);
  bodyGroup.add(gaugeScreen);

  // Center console + twin gear / transfer-case shifter levers
  const consoleBox = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.22, 0.68)), trimMat);
  consoleBox.position.set(0, 0.42, -0.18);
  bodyGroup.add(consoleBox);
  const shiftStick = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.018, 0.24, 6)), chromeMat);
  shiftStick.position.set(-0.04, 0.60, -0.26);
  shiftStick.rotation.x = -0.18;
  const shiftKnob = new THREE.Mesh(track(new THREE.SphereGeometry(0.032, 8, 8)), redAccentMat);
  shiftKnob.position.set(-0.04, 0.72, -0.28);
  bodyGroup.add(shiftStick, shiftKnob);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.38, 0.68, -0.36);
  steeringWheel.rotation.x = 0.42;
  steeringWheel.add(
    new THREE.Mesh(track(new THREE.TorusGeometry(0.16, 0.025, 8, 18)), steelDarkMat),
    new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.03, 0.03)), chromeMat)
  );
  bodyGroup.add(steeringWheel);

  const seatMat = track(new THREE.MeshStandardMaterial({ color: '#3b3733', roughness: 0.92, metalness: 0.02 }));
  const seatGeo = track(new THREE.BoxGeometry(0.46, 0.46, 0.14));
  const headrestGeo = track(new THREE.BoxGeometry(0.26, 0.18, 0.10));
  [-0.38, 0.38].forEach((sx) => {
    const sb = new THREE.Mesh(seatGeo, seatMat);
    sb.position.set(sx, 0.66, -0.02);
    sb.rotation.x = -0.14;
    const hr = new THREE.Mesh(headrestGeo, seatMat);
    hr.position.set(sx, 0.98, 0.02);
    const belt = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.48, 0.16)), redAccentMat);
    belt.position.set(sx + (sx < 0 ? 0.14 : -0.14), 0.68, -0.03);
    belt.rotation.z = sx < 0 ? 0.28 : -0.28;
    bodyGroup.add(sb, hr, belt);
  });
  const rearBench = new THREE.Mesh(track(new THREE.BoxGeometry(bodyWidth * 0.74, 0.36, 0.18)), seatMat);
  rearBench.position.set(0, 0.66, 0.58);
  bodyGroup.add(rearBench);

  const skinMat = track(new THREE.MeshStandardMaterial({ color: '#d8ab8a', roughness: 0.72, metalness: 0 }));
  const driverJacketMat = track(new THREE.MeshStandardMaterial({ color: '#354f3c', roughness: 0.85, metalness: 0.02 }));
  const driverTorso = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.15, 0.24, 4, 8)), driverJacketMat);
  driverTorso.position.set(-0.38, 0.72, -0.14);
  bodyGroup.add(driverTorso);
  const driverHead = new THREE.Group();
  driverHead.position.set(-0.38, 0.98, -0.15);
  driverHead.add(new THREE.Mesh(track(new THREE.SphereGeometry(0.13, 10, 8)), skinMat));
  const dCap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.135, 0.14, 0.08, 10)), steelDarkMat);
  dCap.position.set(0, 0.07, 0);
  const dBrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.20, 0.022, 0.12)), steelDarkMat);
  dBrim.position.set(0, 0.04, -0.12);
  driverHead.add(dCap, dBrim);
  bodyGroup.add(driverHead);

  // Reactive Backseat Passenger
  const passengerGroup = new THREE.Group();
  passengerGroup.position.set(0.05, 0.56, 0.44);
  const passVestMat = track(new THREE.MeshStandardMaterial({ color: '#2e4e6e', roughness: 0.86, metalness: 0.02 }));
  const passBeanieMat = track(new THREE.MeshStandardMaterial({ color: '#e66c2c', roughness: 0.92, metalness: 0 }));
  const pTorso = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.155, 0.24, 4, 8)), passVestMat);
  pTorso.position.set(0, 0.21, 0);
  passengerGroup.add(pTorso);
  const armGeo = track(new THREE.CapsuleGeometry(0.055, 0.24, 4, 6));
  const lArm = new THREE.Mesh(armGeo, passVestMat);
  lArm.position.set(-0.2, 0.28, -0.14);
  lArm.rotation.set(1.05, 0, 0.28);
  const rArm = new THREE.Mesh(armGeo, passVestMat);
  rArm.position.set(0.2, 0.28, -0.14);
  rArm.rotation.set(1.05, 0, -0.28);
  passengerGroup.add(lArm, rArm);

  const passengerHead = new THREE.Group();
  passengerHead.position.set(0, 0.46, 0);
  passengerHead.add(new THREE.Mesh(track(new THREE.SphereGeometry(0.135, 10, 8)), skinMat));
  const beanie = new THREE.Mesh(track(new THREE.SphereGeometry(0.142, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)), passBeanieMat);
  beanie.position.set(0, 0.03, 0);
  const pom = new THREE.Mesh(track(new THREE.SphereGeometry(0.042, 8, 8)), passBeanieMat);
  pom.position.set(0, 0.18, 0);
  passengerHead.add(beanie, pom);
  passengerGroup.add(passengerHead);
  bodyGroup.add(passengerGroup);

  // 7. Solid Axles, Differentials, Driveshafts & Steering Tie Rod
  const axleGeo = track(new THREE.CylinderGeometry(0.078, 0.078, spec.trackHalfX * 1.92, 10));
  axleGeo.rotateZ(Math.PI / 2);
  const diffGeo = track(new THREE.SphereGeometry(0.19, 12, 10));
  const frontAxle = new THREE.Mesh(axleGeo, chassisMat);
  const fDiff = new THREE.Mesh(diffGeo, gunmetalMat);
  fDiff.position.set(0.16, 0, 0);
  const fDiffCover = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 10, 8)), redAccentMat);
  fDiffCover.position.set(0.16, 0, -0.09);
  frontAxle.add(fDiff, fDiffCover);
  root.add(frontAxle);

  const rearAxle = new THREE.Mesh(axleGeo, chassisMat);
  const rDiff = new THREE.Mesh(diffGeo, gunmetalMat);
  const rDiffCover = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 10, 8)), redAccentMat);
  rDiffCover.position.set(0, 0, 0.09);
  rearAxle.add(rDiff, rDiffCover);
  root.add(rearAxle);

  const shaftGeo = track(new THREE.CylinderGeometry(0.048, 0.048, 1, 8));
  const frontDriveshaft = new THREE.Mesh(shaftGeo, steelDarkMat);
  const rearDriveshaft = new THREE.Mesh(shaftGeo, steelDarkMat);
  const tieRod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, spec.trackHalfX * 1.72, 8)), chromeMat);
  tieRod.rotation.z = Math.PI / 2;
  root.add(frontDriveshaft, rearDriveshaft, tieRod);

  // 8. Detailed Articulated Mud-Terrain Wheels (3D tread lugs, rotors, red calipers, 8-bolt hubs & coilovers)
  const fullTireGeo = track(createTireGeometry(wRadius, wWidth));
  const treadLugsGeo = track(createTireTreadLugsGeometry(wRadius, wWidth, isMega));
  const rimR = wRadius * 0.54;
  const rimGeo = track(new THREE.CylinderGeometry(rimR, rimR, wWidth * 0.72, 16));
  rimGeo.rotateZ(Math.PI / 2);
  const beadlockGeo = track(new THREE.TorusGeometry(rimR * 0.92, 0.034, 8, 18));
  beadlockGeo.rotateY(Math.PI / 2);
  const hubGeo = track(new THREE.CylinderGeometry(0.115, 0.135, wWidth * 0.88, 12));
  hubGeo.rotateZ(Math.PI / 2);
  const rotorGeo = track(new THREE.CylinderGeometry(rimR * 0.74, rimR * 0.74, 0.035, 16));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.095, rimR * 0.36, rimR * 0.24));
  const strutGeo = track(new THREE.CylinderGeometry(0.038, 0.038, 1, 8));
  const coilGeo = track(createCoilSpringGeometry());
  const lugLeftGeo = track(createLugNutsGeometry(rimR, true, wWidth));
  const lugRightGeo = track(createLugNutsGeometry(rimR, false, wWidth));

  const wheelConfigs = [
    { x: -spec.trackHalfX, z: spec.frontZ, isFront: true, isLeft: true },
    { x: spec.trackHalfX, z: spec.frontZ, isFront: true, isLeft: false },
    { x: -spec.trackHalfX, z: spec.rearZ, isFront: false, isLeft: true },
    { x: spec.trackHalfX, z: spec.rearZ, isFront: false, isLeft: false },
  ];

  const wheels: WheelRig[] = wheelConfigs.map((cfg) => {
    const pivot = new THREE.Group();
    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);

    const tireMat = track(
      new THREE.MeshStandardMaterial({
        color: '#d6d6da',
        map: textures.tireAlbedo,
        normalMap: textures.tireNormal,
        normalScale: new THREE.Vector2(1.55, 1.55),
        roughnessMap: textures.tireRoughness,
        roughness: 0.92,
        metalness: 0.06,
      })
    );

    const tireMesh = new THREE.Mesh(fullTireGeo, tireMat);
    tireMesh.castShadow = true;
    tireMesh.receiveShadow = true;
    spinGroup.add(tireMesh);

    // Chunky 3D merged tire tread lugs (gives unmistakable silhouette up close!)
    const lugMesh = new THREE.Mesh(treadLugsGeo, tireMat);
    lugMesh.castShadow = true;
    spinGroup.add(lugMesh);

    const rimMesh = new THREE.Mesh(rimGeo, steelDarkMat);
    spinGroup.add(rimMesh);

    const beadlock = new THREE.Mesh(beadlockGeo, isTrophy ? blueAnodizedMat : chromeMat);
    beadlock.position.x = cfg.isLeft ? -wWidth * 0.36 : wWidth * 0.36;
    spinGroup.add(beadlock);

    // 8-bolt lug nuts + 12 beadlock ring bolts (merged per side)
    spinGroup.add(new THREE.Mesh(cfg.isLeft ? lugLeftGeo : lugRightGeo, chromeMat));

    spinGroup.add(new THREE.Mesh(hubGeo, cfg.isFront ? redAccentMat : gunmetalMat));

    // 6-spoke machined deep-dish alloy pattern
    const spokeGeo = track(new THREE.BoxGeometry(wWidth * 0.78, 0.068, rimR * 1.58));
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(spokeGeo, chromeMat);
      sp.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(sp);
    }

    // Steel disc brake rotor (spins with wheel) + painted red caliper (non-spinning, mounted to pivot)
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = cfg.isLeft ? wWidth * 0.14 : -wWidth * 0.14;
    spinGroup.add(rotor);

    const caliperMesh = new THREE.Mesh(caliperGeo, redAccentMat);
    caliperMesh.position.set(cfg.isLeft ? wWidth * 0.14 : -wWidth * 0.14, rimR * 0.42, cfg.isFront ? 0.14 : -0.14);
    pivot.add(caliperMesh);

    const mountLocal = new THREE.Vector3(cfg.x, spec.mountY + liftOffset, cfg.z);
    pivot.position.set(cfg.x, mountLocal.y - spec.restLen * 0.78, cfg.z);
    root.add(pivot);

    const strutMesh = new THREE.Mesh(strutGeo, chromeMat);
    const coilMesh = new THREE.Mesh(coilGeo, coilMat);
    root.add(strutMesh, coilMesh);

    return {
      pivot,
      spinGroup,
      tireMat,
      rimMesh,
      mountLocal,
      strutMesh,
      coilMesh,
      caliperMesh,
      isFront: cfg.isFront,
      isLeft: cfg.isLeft,
    };
  });

  // 9. Headlights
  const headlightLeft = new THREE.SpotLight('#fff0cf', 24, 42, Math.PI / 5.0, 0.52, 1.35);
  headlightLeft.position.set(-bodyWidth * 0.39, 0.2, frontNose - 0.05);
  headlightLeft.target.position.set(-0.9, -1.6, -20);
  bodyGroup.add(headlightLeft, headlightLeft.target);

  const headlightRight = new THREE.SpotLight('#fff0cf', 24, 42, Math.PI / 5.0, 0.52, 1.35);
  headlightRight.position.set(bodyWidth * 0.39, 0.2, frontNose - 0.05);
  headlightRight.target.position.set(0.9, -1.6, -20);
  bodyGroup.add(headlightRight, headlightRight.target);

  // Soft radial contact shadow
  const shadowGeo = track(new THREE.PlaneGeometry(bodyWidth * 1.92, bodyLen * 1.28));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow, transparent: true, depthWrite: false, opacity: 0.62,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.renderOrder = 1;

  // Winch cable
  const winchSegs = 16;
  const winchPositions = new Float32Array((winchSegs + 1) * 3);
  const winchGeo = track(new THREE.BufferGeometry());
  winchGeo.setAttribute('position', new THREE.BufferAttribute(winchPositions, 3));
  const winchLine = new THREE.Line(winchGeo, track(new THREE.LineBasicMaterial({ color: '#d8dee0' })));
  winchLine.visible = false;
  winchLine.frustumCulled = false;

  const liveryLayer = createLiveryLayer(
    bodyGroup,
    {
      spec,
      frontNose,
      rearTail,
      bodyWidth,
      isShort,
      isMega,
      isTrophy,
      isVan,
      isThar,
      isScorpio,
      isJeep,
      isRearSpare,
    },
    track
  );

  const _tireBase = new THREE.Color('#d6d6da');
  const _tireMud = new THREE.Color('#8f643c');

  return {
    spec,
    wheelRadius: wRadius,
    root,
    bodyGroup,
    wheels,
    frontAxle,
    rearAxle,
    frontDriveshaft,
    rearDriveshaft,
    tieRod,
    transferCasePos,
    steeringWheel,
    passengerGroup,
    passengerHead,
    driverHead,
    headlightLeft,
    headlightRight,
    headlightMats: [headlightMat, lightbarMat, haloMat],
    brakeLightMat,
    fairleadLocal,
    exhaustLocal,
    paintMat,
    bodyMudMat,
    contactShadow,
    winchLine,
    winchPositions,
    setMudCoverage(coverage: number) {
      const c = Math.max(0, Math.min(1, coverage));
      bodyMudMat.opacity = Math.max(0, c - 0.04) * 0.72;
      paintMat.roughness = 0.56 + c * 0.36;
      paintMat.clearcoat = Math.max(0.05, 0.92 - c * 0.78);
      liveryLayer.setMudCoverage(c);
      for (let i = 0; i < wheels.length; i++) {
        wheels[i].tireMat.color.copy(_tireBase).lerp(_tireMud, Math.min(1, Math.max(0, c - 0.04) * 1.1));
      }
    },
    setPaintColor(hex: string) {
      paintMat.color.set(hex);
    },
    setLivery(config: LiveryConfig) {
      liveryLayer.update(config);
    },
    setLights(headlightsOn: boolean, braking: boolean) {
      headlightLeft.intensity = headlightsOn ? 24 : 0;
      headlightRight.intensity = headlightsOn ? 24 : 0;
      headlightMat.emissiveIntensity = headlightsOn ? 2.5 : 0.2;
      haloMat.emissiveIntensity = headlightsOn ? 2.2 : 0.25;
      lightbarMat.emissiveIntensity = headlightsOn ? 1.95 : 0.1;
      brakeLightMat.emissiveIntensity = braking ? 3.4 : 0.4;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

function orientLink(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3): void {
  _tmpMid.addVectors(from, to).multiplyScalar(0.5);
  const len = Math.max(0.14, from.distanceTo(to));
  mesh.position.copy(_tmpMid);
  mesh.scale.set(1, len, 1);
  _tmpV1.subVectors(from, to).normalize();
  mesh.quaternion.setFromUnitVectors(_up, _tmpV1);
}

export function updateSuspensionVisuals(rig: VehicleRig): void {
  const fl = rig.wheels[0].pivot.position;
  const fr = rig.wheels[1].pivot.position;
  const rl = rig.wheels[2].pivot.position;
  const rr = rig.wheels[3].pivot.position;

  rig.frontAxle.position.set((fl.x + fr.x) * 0.5, (fl.y + fr.y) * 0.5, (fl.z + fr.z) * 0.5);
  rig.frontAxle.rotation.z = Math.atan2(fr.y - fl.y, fr.x - fl.x);

  rig.rearAxle.position.set((rl.x + rr.x) * 0.5, (rl.y + rr.y) * 0.5, (rl.z + rr.z) * 0.5);
  rig.rearAxle.rotation.z = Math.atan2(rr.y - rl.y, rr.x - rl.x);

  // Tie rod tracks front axle slightly ahead of centerline
  rig.tieRod.position.set(rig.frontAxle.position.x, rig.frontAxle.position.y - 0.04, rig.frontAxle.position.z - 0.16);
  rig.tieRod.rotation.z = Math.PI / 2 + rig.frontAxle.rotation.z;

  // Front & rear driveshafts span dynamically from transfer case to differential pumpkins
  _tmpV2.set(rig.transferCasePos.x + 0.10, rig.transferCasePos.y + rig.bodyGroup.position.y, rig.transferCasePos.z);
  orientLink(rig.frontDriveshaft, _tmpV2, _tmpV1.set(rig.frontAxle.position.x + 0.16, rig.frontAxle.position.y, rig.frontAxle.position.z));

  _tmpV2.set(rig.transferCasePos.x, rig.transferCasePos.y + rig.bodyGroup.position.y, rig.transferCasePos.z);
  orientLink(rig.rearDriveshaft, _tmpV2, rig.rearAxle.position);

  for (let i = 0; i < rig.wheels.length; i++) {
    const w = rig.wheels[i];
    const topX = w.mountLocal.x * 0.78;
    const topY = w.mountLocal.y + 0.10 + rig.bodyGroup.position.y;
    const topZ = w.mountLocal.z;
    const botX = w.pivot.position.x * 0.84;
    const botY = w.pivot.position.y;
    const botZ = w.pivot.position.z;

    _tmpV1.set(topX, topY, topZ);
    _tmpV2.set(botX, botY, botZ);
    _tmpMid.addVectors(_tmpV1, _tmpV2).multiplyScalar(0.5);
    const len = Math.max(0.18, _tmpV1.distanceTo(_tmpV2));
    _tmpV1.sub(_tmpV2).normalize();

    w.strutMesh.position.copy(_tmpMid);
    w.strutMesh.scale.set(1, len, 1);
    w.strutMesh.quaternion.setFromUnitVectors(_up, _tmpV1);

    w.coilMesh.position.copy(_tmpMid);
    w.coilMesh.scale.set(1, len, 1);
    w.coilMesh.quaternion.copy(w.strutMesh.quaternion);
  }
}
