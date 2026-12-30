import * as THREE from 'three';

function hash2D(x: number, y: number, seed = 1337): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const wrap = (n: number) => ((n % period) + period) % period;

  const a = hash2D(wrap(xi), wrap(yi), seed);
  const b = hash2D(wrap(xi + 1), wrap(yi), seed);
  const c = hash2D(wrap(xi), wrap(yi + 1), seed);
  const d = hash2D(wrap(xi + 1), wrap(yi + 1), seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbmTile(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(u * freq, v * freq, freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Convert a tileable heightfield Float32Array (0..1) into a true tangent-space RGB normal map canvas.
 * Follows OpenGL (+Y up) convention expected by Three.js TangentSpaceNormalMap and Blender.
 */
function buildNormalCanvas(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sobel 3x3 gradient filter for clean bevels & crisp micro-relief
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = dY * strength; // OpenGL +Y up
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, Math.max(0, Math.round((nx * 0.5 + 0.5) * 255)));
      img.data[idx + 1] = Math.min(255, Math.max(0, Math.round((ny * 0.5 + 0.5) * 255)));
      img.data[idx + 2] = Math.min(255, Math.max(0, Math.round((nz * 0.5 + 0.5) * 255)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export interface ProceduralTextureSet {
  // Terrain full PBR set
  terrainDetail: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  terrainAo: THREE.CanvasTexture;
  // Mud-terrain tire PBR set
  tireAlbedo: THREE.CanvasTexture;
  tireNormal: THREE.CanvasTexture;
  tireRoughness: THREE.CanvasTexture;
  // Painted / weathered offroad body micro-grain PBR
  paintNormal: THREE.CanvasTexture;
  paintRoughness: THREE.CanvasTexture;
  // Weathered wood split-log PBR set
  woodAlbedo: THREE.CanvasTexture;
  woodNormal: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  // Pine bark PBR set
  barkAlbedo: THREE.CanvasTexture;
  barkNormal: THREE.CanvasTexture;
  // Mossy granite rock PBR set
  rockAlbedo: THREE.CanvasTexture;
  rockNormal: THREE.CanvasTexture;
  rockRoughness: THREE.CanvasTexture;
  // Water & wet rut ripple normal
  waterNormal: THREE.CanvasTexture;
  // Utilities & sky HDRI
  contactShadow: THREE.CanvasTexture;
  skyEquirect: THREE.CanvasTexture;
  mudParticle: THREE.CanvasTexture;
  // Alpha-cutout botanical foliage textures
  pineBranch: THREE.CanvasTexture;
  leafCluster: THREE.CanvasTexture;
  fernFrond: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.max(1, Math.min(16, maxAnisotropy || 8));
  const created: THREE.Texture[] = [];

  const track = <T extends THREE.Texture>(tex: T, srgb: boolean, repeatX = 1, repeatY = 1): T => {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = aniso;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  // 1. High-Res Terrain PBR Set (512x512 Albedo Detail + Normal + Roughness + AO)
  const tSize = 512;
  const tHeight = new Float32Array(tSize * tSize);
  const detCanvas = document.createElement('canvas');
  detCanvas.width = tSize;
  detCanvas.height = tSize;
  const detCtx = detCanvas.getContext('2d')!;
  const detImg = detCtx.createImageData(tSize, tSize);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = tSize;
  roughCanvas.height = tSize;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(tSize, tSize);

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = tSize;
  aoCanvas.height = tSize;
  const aoCtx = aoCanvas.getContext('2d')!;
  const aoImg = aoCtx.createImageData(tSize, tSize);

  for (let y = 0; y < tSize; y++) {
    const v = y / tSize;
    for (let x = 0; x < tSize; x++) {
      const u = x / tSize;
      const n1 = fbmTile(u, v, 6, 4, 17);
      const n2 = fbmTile(u, v, 18, 3, 91);
      const grit = hash2D(x, y, 313);
      // Embedded gravel stones & organic soil clods
      const pebble = n2 > 0.69 ? Math.pow((n2 - 0.69) / 0.31, 1.35) : 0;
      const hollow = n1 < 0.38 ? (0.38 - n1) / 0.38 : 0;
      const h = Math.min(1, Math.max(0, n1 * 0.56 + n2 * 0.28 + pebble * 0.32 + grit * 0.05));
      tHeight[y * tSize + x] = h;

      const idx = (y * tSize + x) * 4;
      // Albedo multiplier keeps vertex-color biome blend accurate while adding pebble & crease detail
      const grain = 0.72 + n1 * 0.30 + pebble * 0.24 - hollow * 0.14 + (grit - 0.5) * 0.06;
      const col = Math.min(255, Math.max(0, Math.round(grain * 240)));
      detImg.data[idx] = col;
      detImg.data[idx + 1] = Math.min(255, Math.round(col * 0.99));
      detImg.data[idx + 2] = Math.min(255, Math.round(col * 0.95));
      detImg.data[idx + 3] = 255;

      // Glossy damp hollows (low roughness ~0.32) vs matte dry crests/pebbles (~0.90)
      const rVal = Math.min(255, Math.max(68, Math.round((0.88 - hollow * 0.52 + pebble * 0.08) * 255)));
      roughImg.data[idx] = rVal;
      roughImg.data[idx + 1] = rVal;
      roughImg.data[idx + 2] = rVal;
      roughImg.data[idx + 3] = 255;

      // Crevice AO darkens mud ruts & gaps around stones
      const aoVal = Math.min(255, Math.max(120, Math.round((0.68 + h * 0.34 - hollow * 0.18) * 255)));
      aoImg.data[idx] = aoVal;
      aoImg.data[idx + 1] = aoVal;
      aoImg.data[idx + 2] = aoVal;
      aoImg.data[idx + 3] = 255;
    }
  }
  detCtx.putImageData(detImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  const terrainDetail = track(new THREE.CanvasTexture(detCanvas), true, 48, 48);
  const terrainNormal = track(new THREE.CanvasTexture(buildNormalCanvas(tHeight, tSize, 2.2)), false, 48, 48);
  const terrainRoughness = track(new THREE.CanvasTexture(roughCanvas), false, 48, 48);
  const terrainAo = track(new THREE.CanvasTexture(aoCanvas), false, 48, 48);

  // 2. Mud-Terrain Tire Tread PBR Set (512x512 crisp chevron lugs + mud grooves)
  const tireS = 512;
  const tireH = new Float32Array(tireS * tireS);
  const tireC = document.createElement('canvas');
  tireC.width = tireS;
  tireC.height = tireS;
  const tCtx = tireC.getContext('2d')!;
  tCtx.fillStyle = '#333438';
  tCtx.fillRect(0, 0, tireS, tireS);

  const tireR = document.createElement('canvas');
  tireR.width = tireS;
  tireR.height = tireS;
  const trCtx = tireR.getContext('2d')!;
  trCtx.fillStyle = '#dcdcdc'; // matte vulcanized rubber grooves
  trCtx.fillRect(0, 0, tireS, tireS);

  const tireMask = document.createElement('canvas');
  tireMask.width = tireS;
  tireMask.height = tireS;
  const tmCtx = tireMask.getContext('2d')!;
  tmCtx.fillStyle = '#1a1a1a';
  tmCtx.fillRect(0, 0, tireS, tireS);

  const rows = 18;
  for (let i = 0; i < rows; i++) {
    const y = (i / rows) * tireS;
    const h = (tireS / rows) * 0.56;
    const off = (i % 2) * 14;
    // Left, center staggered, right heavy shoulder lugs
    tCtx.fillStyle = '#52545a';
    tCtx.fillRect(16, y + 4, 148, h);
    tCtx.fillRect(184, y + off * 0.65 + 4, 142, h * 0.86);
    tCtx.fillRect(346, y + 4, 150, h);
    // Subtle siping slit inside each lug
    tCtx.fillStyle = '#242528';
    tCtx.fillRect(42, y + h * 0.48, 96, 3);
    tCtx.fillRect(374, y + h * 0.48, 96, 3);
    // Subtle dusty soil packed inside tread voids
    tCtx.fillStyle = '#634830';
    tCtx.fillRect(0, y + h + 4, tireS, 5);

    // Slightly smoother raised rubber lug face for subtle sheen
    trCtx.fillStyle = '#a8a8a8';
    trCtx.fillRect(16, y + 4, 148, h);
    trCtx.fillRect(184, y + off * 0.65 + 4, 142, h * 0.86);
    trCtx.fillRect(346, y + 4, 150, h);
    // Wet mud voids slightly glossier
    trCtx.fillStyle = '#626262';
    trCtx.fillRect(0, y + h + 4, tireS, 5);

    tmCtx.fillStyle = '#f2f2f2';
    tmCtx.fillRect(16, y + 4, 148, h);
    tmCtx.fillRect(184, y + off * 0.65 + 4, 142, h * 0.86);
    tmCtx.fillRect(346, y + 4, 150, h);
    tmCtx.fillStyle = '#252525';
    tmCtx.fillRect(42, y + h * 0.48, 96, 3);
    tmCtx.fillRect(374, y + h * 0.48, 96, 3);
  }
  const tmData = tmCtx.getImageData(0, 0, tireS, tireS).data;
  for (let i = 0; i < tireS * tireS; i++) {
    tireH[i] = tmData[i * 4] / 255;
  }
  const tireAlbedo = track(new THREE.CanvasTexture(tireC), true, 1, 3);
  const tireNormal = track(new THREE.CanvasTexture(buildNormalCanvas(tireH, tireS, 3.0)), false, 1, 3);
  const tireRoughness = track(new THREE.CanvasTexture(tireR), false, 1, 3);

  // 3. Vehicle Body Paint Micro-Grain & Trail Scratches PBR
  const pSize = 256;
  const pH = new Float32Array(pSize * pSize);
  const pRC = document.createElement('canvas');
  pRC.width = pSize;
  pRC.height = pSize;
  const pRCtx = pRC.getContext('2d')!;
  const pRImg = pRCtx.createImageData(pSize, pSize);
  for (let y = 0; y < pSize; y++) {
    for (let x = 0; x < pSize; x++) {
      const peel = fbmTile(x / pSize, y / pSize, 16, 2, 709);
      const streak = fbmTile(x / pSize, y / pSize * 0.25, 24, 2, 733);
      const scratch = streak > 0.78 ? (streak - 0.78) * 2.8 : 0;
      pH[y * pSize + x] = peel * 0.16 - scratch * 0.4;
      const idx = (y * pSize + x) * 4;
      // Clearcoat orange-peel variation + matte fine branch scratches
      const rv = Math.min(255, Math.max(45, Math.round((0.36 + peel * 0.18 + scratch * 0.42) * 255)));
      pRImg.data[idx] = rv;
      pRImg.data[idx + 1] = rv;
      pRImg.data[idx + 2] = rv;
      pRImg.data[idx + 3] = 255;
    }
  }
  pRCtx.putImageData(pRImg, 0, 0);
  const paintNormal = track(new THREE.CanvasTexture(buildNormalCanvas(pH, pSize, 1.3)), false, 2, 2);
  const paintRoughness = track(new THREE.CanvasTexture(pRC), false, 2, 2);

  // 4. Weathered Split-Log Wood PBR Set (512x512)
  const wSize = 512;
  const wHeight = new Float32Array(wSize * wSize);
  const woodC = document.createElement('canvas');
  woodC.width = wSize;
  woodC.height = wSize;
  const wCtx = woodC.getContext('2d')!;
  const wImg = wCtx.createImageData(wSize, wSize);

  const woodRC = document.createElement('canvas');
  woodRC.width = wSize;
  woodRC.height = wSize;
  const wrCtx = woodRC.getContext('2d')!;
  const wrImg = wrCtx.createImageData(wSize, wSize);

  for (let y = 0; y < wSize; y++) {
    const v = y / wSize;
    for (let x = 0; x < wSize; x++) {
      const u = x / wSize;
      const grain = fbmTile(u * 0.5, v, 14, 4, 211);
      const fiber = Math.sin(u * Math.PI * 16 + grain * 5.2) * 0.5 + 0.5;
      const seam = (x % 128) < 4 || (x % 128) > 125 ? 1 : 0;
      const h = seam ? 0.08 : 0.35 + fiber * 0.38 + grain * 0.24;
      wHeight[y * wSize + x] = h;

      const shade = seam ? 0.28 : 0.62 + fiber * 0.26 + grain * 0.22;
      const idx = (y * wSize + x) * 4;
      wImg.data[idx] = Math.min(255, Math.round(122 * shade));
      wImg.data[idx + 1] = Math.min(255, Math.round(92 * shade));
      wImg.data[idx + 2] = Math.min(255, Math.round(62 * shade));
      wImg.data[idx + 3] = 255;

      // Damp plank tops reflect slightly more than deep bark seams
      const rv = Math.min(255, Math.max(95, Math.round((0.88 - fiber * 0.22 + seam * 0.14) * 255)));
      wrImg.data[idx] = rv;
      wrImg.data[idx + 1] = rv;
      wrImg.data[idx + 2] = rv;
      wrImg.data[idx + 3] = 255;
    }
  }
  wCtx.putImageData(wImg, 0, 0);
  wrCtx.putImageData(wrImg, 0, 0);
  const woodAlbedo = track(new THREE.CanvasTexture(woodC), true, 1, 1);
  const woodNormal = track(new THREE.CanvasTexture(buildNormalCanvas(wHeight, wSize, 2.8)), false, 1, 1);
  const woodRoughness = track(new THREE.CanvasTexture(woodRC), false, 1, 1);

  // 5. Pine Bark PBR Set (256x256)
  const bSize = 256;
  const bHeight = new Float32Array(bSize * bSize);
  const barkC = document.createElement('canvas');
  barkC.width = bSize;
  barkC.height = bSize;
  const bCtx = barkC.getContext('2d')!;
  const bImg = bCtx.createImageData(bSize, bSize);
  for (let y = 0; y < bSize; y++) {
    for (let x = 0; x < bSize; x++) {
      const n = fbmTile(x / bSize, y / bSize, 10, 4, 307);
      const ridge = Math.abs(Math.sin((x / bSize) * Math.PI * 11 + n * 3.8));
      const h = ridge * 0.72 + n * 0.28;
      bHeight[y * bSize + x] = h;
      const v = 0.45 + h * 0.62;
      const idx = (y * bSize + x) * 4;
      bImg.data[idx] = Math.min(255, Math.round(92 * v));
      bImg.data[idx + 1] = Math.min(255, Math.round(67 * v));
      bImg.data[idx + 2] = Math.min(255, Math.round(47 * v));
      bImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  const barkAlbedo = track(new THREE.CanvasTexture(barkC), true, 1, 3);
  const barkNormal = track(new THREE.CanvasTexture(buildNormalCanvas(bHeight, bSize, 3.2)), false, 1, 3);

  // 6. Mossy Granite Rock PBR Set (256x256)
  const rSize = 256;
  const rHeight = new Float32Array(rSize * rSize);
  const rockC = document.createElement('canvas');
  rockC.width = rSize;
  rockC.height = rSize;
  const rCtx = rockC.getContext('2d')!;
  const rImg = rCtx.createImageData(rSize, rSize);

  const rockRC = document.createElement('canvas');
  rockRC.width = rSize;
  rockRC.height = rSize;
  const rrCtx = rockRC.getContext('2d')!;
  const rrImg = rrCtx.createImageData(rSize, rSize);

  for (let y = 0; y < rSize; y++) {
    for (let x = 0; x < rSize; x++) {
      const n1 = fbmTile(x / rSize, y / rSize, 6, 4, 419);
      const n2 = fbmTile(x / rSize, y / rSize, 16, 3, 461);
      const crack = n2 < 0.25 ? (0.25 - n2) * 3.0 : 0;
      const moss = n1 > 0.62 ? Math.min(1, (n1 - 0.62) * 2.5) : 0;
      rHeight[y * rSize + x] = Math.max(0, n1 * 0.62 + n2 * 0.38 - crack * 0.45);
      const base = (92 + n1 * 72 + n2 * 24) * (1 - crack * 0.45);
      const idx = (y * rSize + x) * 4;
      rImg.data[idx] = Math.min(255, Math.round(base * (1 - moss * 0.38) + 46 * moss));
      rImg.data[idx + 1] = Math.min(255, Math.round(base * (1 - moss * 0.16) + 84 * moss));
      rImg.data[idx + 2] = Math.min(255, Math.round((base * 0.96) * (1 - moss * 0.42) + 42 * moss));
      rImg.data[idx + 3] = 255;

      // Wet granite slightly shinier than velvety green moss
      const rv = Math.min(255, Math.max(105, Math.round((0.58 + moss * 0.34 + crack * 0.25) * 255)));
      rrImg.data[idx] = rv;
      rrImg.data[idx + 1] = rv;
      rrImg.data[idx + 2] = rv;
      rrImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  rrCtx.putImageData(rrImg, 0, 0);
  const rockAlbedo = track(new THREE.CanvasTexture(rockC), true, 1, 1);
  const rockNormal = track(new THREE.CanvasTexture(buildNormalCanvas(rHeight, rSize, 3.0)), false, 1, 1);
  const rockRoughness = track(new THREE.CanvasTexture(rockRC), false, 1, 1);

  // 7. Crisp Animated Water Ripple Tangent-Space Normal Map (512x512)
  const watS = 512;
  const watH = new Float32Array(watS * watS);
  for (let y = 0; y < watS; y++) {
    const v = y / watS;
    for (let x = 0; x < watS; x++) {
      const u = x / watS;
      const w1 = Math.sin(u * Math.PI * 10 + v * Math.PI * 4) * 0.22;
      const w2 = Math.cos(v * Math.PI * 14 - u * Math.PI * 6) * 0.22;
      const w3 = fbmTile(u, v, 8, 4, 557) * 0.56;
      watH[y * watS + x] = (w1 + w2) * 0.5 + 0.5 + (w3 - 0.5) * 0.85;
    }
  }
  const waterNormal = track(new THREE.CanvasTexture(buildNormalCanvas(watH, watS, 2.1)), false, 6, 6);

  // 8. Soft Radial Contact Shadow
  const shC = document.createElement('canvas');
  shC.width = 128;
  shC.height = 128;
  const shCtx = shC.getContext('2d')!;
  const shGrad = shCtx.createRadialGradient(64, 64, 16, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(6, 8, 5, 0.78)');
  shGrad.addColorStop(0.55, 'rgba(6, 8, 5, 0.36)');
  shGrad.addColorStop(1, 'rgba(6, 8, 5, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;
  created.push(contactShadow);

  // 9. Soft Mud/Splash Particle Sprite
  const pC = document.createElement('canvas');
  pC.width = 64;
  pC.height = 64;
  const pCtx = pC.getContext('2d')!;
  const pGrad = pCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  pGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  pGrad.addColorStop(0.55, 'rgba(255,255,255,0.55)');
  pGrad.addColorStop(1, 'rgba(255,255,255,0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 64, 64);
  const mudParticle = new THREE.CanvasTexture(pC);
  mudParticle.colorSpace = THREE.SRGBColorSpace;
  mudParticle.needsUpdate = true;
  created.push(mudParticle);

  // 10. Rich High-Dynamic-Range-Style Equirectangular Sky Dome (also drives PMREM Reflections!)
  const skyC = document.createElement('canvas');
  skyC.width = 1024;
  skyC.height = 512;
  const skCtx = skyC.getContext('2d')!;
  const skGrad = skCtx.createLinearGradient(0, 0, 0, 512);
  skGrad.addColorStop(0.0, '#36506b');
  skGrad.addColorStop(0.24, '#5a7b94');
  skGrad.addColorStop(0.45, '#b6bfc0');
  skGrad.addColorStop(0.505, '#ebd8b8');
  skGrad.addColorStop(0.56, '#93907f');
  skGrad.addColorStop(0.75, '#3b4432');
  skGrad.addColorStop(1.0, '#1e241b');
  skCtx.fillStyle = skGrad;
  skCtx.fillRect(0, 0, 1024, 512);

  // Layered cloud deck with sunlit warm undersides
  for (let i = 0; i < 64; i++) {
    const cx = hash2D(i, 1, 901) * 1024;
    const cy = 48 + hash2D(i, 2, 901) * 175;
    const rw = 80 + hash2D(i, 3, 901) * 185;
    const rh = 12 + hash2D(i, 4, 901) * 32;
    const g = skCtx.createRadialGradient(cx, cy, 8, cx, cy, rw);
    g.addColorStop(0, i % 3 === 0 ? 'rgba(255, 240, 210, 0.30)' : 'rgba(232, 238, 240, 0.22)');
    g.addColorStop(1, 'rgba(232, 238, 240, 0)');
    skCtx.save();
    skCtx.translate(cx, cy);
    skCtx.scale(1, rh / rw);
    skCtx.fillStyle = g;
    skCtx.beginPath();
    skCtx.arc(0, 0, rw, 0, Math.PI * 2);
    skCtx.fill();
    skCtx.restore();
  }
  // Crisp solar disc glow matching directional key light azimuth
  const sunGlow = skCtx.createRadialGradient(690, 206, 6, 690, 206, 220);
  sunGlow.addColorStop(0, 'rgba(255, 248, 224, 0.95)');
  sunGlow.addColorStop(0.12, 'rgba(255, 228, 172, 0.62)');
  sunGlow.addColorStop(0.45, 'rgba(242, 196, 134, 0.22)');
  sunGlow.addColorStop(1, 'rgba(242, 196, 134, 0)');
  skCtx.fillStyle = sunGlow;
  skCtx.fillRect(0, 0, 1024, 512);

  // Subtle distant mountain silhouette horizon ring
  skCtx.fillStyle = 'rgba(54, 64, 56, 0.42)';
  skCtx.beginPath();
  skCtx.moveTo(0, 512);
  for (let x = 0; x <= 1024; x += 8) {
    const ridge = Math.sin(x * 0.014) * 14 + Math.cos(x * 0.037) * 9 + Math.sin(x * 0.08) * 3;
    skCtx.lineTo(x, 260 + ridge);
  }
  skCtx.lineTo(1024, 512);
  skCtx.closePath();
  skCtx.fill();

  const skyEquirect = new THREE.CanvasTexture(skyC);
  skyEquirect.colorSpace = THREE.SRGBColorSpace;
  skyEquirect.mapping = THREE.EquirectangularReflectionMapping;
  skyEquirect.anisotropy = aniso;
  skyEquirect.needsUpdate = true;
  created.push(skyEquirect);

  // 11. Alpha-Cutout Pine Needle Branch Spray (256x256, tinted by instanceColor)
  const pineC = document.createElement('canvas');
  pineC.width = 256;
  pineC.height = 256;
  const pnCtx = pineC.getContext('2d')!;
  pnCtx.clearRect(0, 0, 256, 256);

  // Main woody twig radiating upward from bottom-center (128, 252) -> tip (128, 16)
  pnCtx.strokeStyle = '#6c5844';
  pnCtx.lineCap = 'round';
  pnCtx.lineWidth = 7;
  pnCtx.beginPath();
  pnCtx.moveTo(128, 252);
  pnCtx.quadraticCurveTo(126, 130, 128, 22);
  pnCtx.stroke();

  const drawNeedleFan = (
    cx: number,
    cy: number,
    baseAngle: number,
    fanLen: number,
    count: number,
    toneOffset: number,
    seed: number
  ) => {
    for (let i = 0; i < count; i++) {
      const f = i / Math.max(1, count - 1);
      const a = baseAngle + (f - 0.5) * 1.45 + (hash2D(i, seed, 61) - 0.5) * 0.22;
      const len = fanLen * (0.58 + (1 - Math.abs(f - 0.5) * 1.6) * 0.42 + hash2D(seed, i, 73) * 0.16);
      const shade = Math.min(255, Math.max(145, Math.round(192 + toneOffset + hash2D(i, seed, 89) * 58)));
      const r = Math.round(shade * 0.90);
      const g = shade;
      const b = Math.round(shade * 0.84);
      pnCtx.strokeStyle = `rgb(${r},${g},${b})`;
      pnCtx.lineWidth = 2.6 + hash2D(i, seed, 97) * 1.6;
      pnCtx.beginPath();
      pnCtx.moveTo(cx, cy);
      pnCtx.quadraticCurveTo(
        cx + Math.cos(a) * len * 0.55,
        cy + Math.sin(a) * len * 0.55 - 3,
        cx + Math.cos(a) * len,
        cy + Math.sin(a) * len + 4
      );
      pnCtx.stroke();
    }
  };

  // Secondary lateral twigs & dense overlapping pine needle plumes
  const lateralTwigs = [
    { y: 218, side: -1, len: 74, ang: -2.42 },
    { y: 216, side: 1, len: 74, ang: -0.72 },
    { y: 184, side: -1, len: 92, ang: -2.38 },
    { y: 182, side: 1, len: 92, ang: -0.76 },
    { y: 146, side: -1, len: 86, ang: -2.30 },
    { y: 144, side: 1, len: 86, ang: -0.84 },
    { y: 108, side: -1, len: 68, ang: -2.22 },
    { y: 106, side: 1, len: 68, ang: -0.92 },
    { y: 74, side: -1, len: 48, ang: -2.14 },
    { y: 72, side: 1, len: 48, ang: -1.00 },
  ];
  // First pass: slightly darker inner volume needles
  lateralTwigs.forEach((tw, idx) => {
    const ex = 128 + Math.cos(tw.ang) * tw.len;
    const ey = tw.y + Math.sin(tw.ang) * tw.len;
    pnCtx.strokeStyle = '#604d3a';
    pnCtx.lineWidth = 4.2;
    pnCtx.beginPath();
    pnCtx.moveTo(128, tw.y);
    pnCtx.lineTo(ex, ey);
    pnCtx.stroke();
    for (let t = 0.2; t <= 1.0; t += 0.2) {
      const px = 128 + (ex - 128) * t;
      const py = tw.y + (ey - tw.y) * t;
      drawNeedleFan(px, py, tw.ang, 32 * (1.12 - t * 0.28), 11, -18 + t * 32, idx * 17 + Math.round(t * 10));
    }
  });
  // Central backbone & sunlit tip tuft
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const py = 222 - t * 188;
    drawNeedleFan(128, py, -Math.PI / 2, 42 * (1.05 - t * 0.35), 14, -10 + t * 34, 400 + i * 13);
  }
  drawNeedleFan(128, 34, -Math.PI / 2, 26, 12, 32, 777);

  const pineBranch = new THREE.CanvasTexture(pineC);
  pineBranch.colorSpace = THREE.SRGBColorSpace;
  pineBranch.wrapS = THREE.ClampToEdgeWrapping;
  pineBranch.wrapT = THREE.ClampToEdgeWrapping;
  pineBranch.anisotropy = aniso;
  pineBranch.generateMipmaps = true;
  pineBranch.minFilter = THREE.LinearMipmapLinearFilter;
  pineBranch.magFilter = THREE.LinearFilter;
  pineBranch.needsUpdate = true;
  created.push(pineBranch);

  // 12. Alpha-Cutout Broadleaf Spray Cluster (256x256, tinted by instanceColor)
  const leafC = document.createElement('canvas');
  leafC.width = 256;
  leafC.height = 256;
  const lfCtx = leafC.getContext('2d')!;
  lfCtx.clearRect(0, 0, 256, 256);

  // Subtle branching twig skeleton
  lfCtx.strokeStyle = '#6c5742';
  lfCtx.lineCap = 'round';
  lfCtx.lineWidth = 4.5;
  lfCtx.beginPath();
  lfCtx.moveTo(128, 238);
  lfCtx.lineTo(128, 72);
  lfCtx.moveTo(128, 178);
  lfCtx.lineTo(68, 118);
  lfCtx.moveTo(128, 168);
  lfCtx.lineTo(188, 112);
  lfCtx.moveTo(128, 120);
  lfCtx.lineTo(82, 68);
  lfCtx.moveTo(128, 116);
  lfCtx.lineTo(174, 66);
  lfCtx.stroke();

  // Layered ovate broadleaf blades (darker shaded inner leaves, brighter sunlit crown tips)
  const leafCount = 72;
  for (let i = 0; i < leafCount; i++) {
    const ring = i / leafCount;
    const ang = hash2D(i, 1, 503) * Math.PI * 2;
    const rad = Math.pow(hash2D(i, 2, 503), 0.62) * 96;
    const lx = 128 + Math.cos(ang) * rad;
    const ly = 124 + Math.sin(ang) * rad * 0.9;
    const leafLen = 19 + hash2D(i, 3, 503) * 18;
    const leafW = leafLen * (0.46 + hash2D(i, 4, 503) * 0.22);
    const lRot = Math.atan2(ly - 134, lx - 128) + (hash2D(i, 5, 503) - 0.5) * 1.1;
    const bright = 152 + ring * 82 + (1 - ly / 256) * 24 + (hash2D(i, 6, 503) - 0.5) * 28;
    const cVal = Math.min(255, Math.max(132, Math.round(bright)));
    lfCtx.save();
    lfCtx.translate(lx, ly);
    lfCtx.rotate(lRot);
    lfCtx.fillStyle = `rgb(${Math.round(cVal * 0.95)},${cVal},${Math.round(cVal * 0.88)})`;
    lfCtx.beginPath();
    lfCtx.moveTo(-leafLen * 0.2, 0);
    lfCtx.quadraticCurveTo(leafLen * 0.3, -leafW, leafLen, 0);
    lfCtx.quadraticCurveTo(leafLen * 0.3, leafW, -leafLen * 0.2, 0);
    lfCtx.fill();
    // Subtle leaf mid-vein highlight
    lfCtx.strokeStyle = `rgba(255,255,245,0.28)`;
    lfCtx.lineWidth = 1.2;
    lfCtx.beginPath();
    lfCtx.moveTo(-leafLen * 0.1, 0);
    lfCtx.lineTo(leafLen * 0.82, 0);
    lfCtx.stroke();
    lfCtx.restore();
  }

  const leafCluster = new THREE.CanvasTexture(leafC);
  leafCluster.colorSpace = THREE.SRGBColorSpace;
  leafCluster.wrapS = THREE.ClampToEdgeWrapping;
  leafCluster.wrapT = THREE.ClampToEdgeWrapping;
  leafCluster.anisotropy = aniso;
  leafCluster.generateMipmaps = true;
  leafCluster.minFilter = THREE.LinearMipmapLinearFilter;
  leafCluster.magFilter = THREE.LinearFilter;
  leafCluster.needsUpdate = true;
  created.push(leafCluster);

  // 13. Alpha-Cutout Fern & Tall Grass Frond Clump (256x256, tinted by instanceColor)
  const fernC = document.createElement('canvas');
  fernC.width = 256;
  fernC.height = 256;
  const fnCtx = fernC.getContext('2d')!;
  fnCtx.clearRect(0, 0, 256, 256);

  const fronds = [
    { bx: 124, tilt: -0.68, h: 196, w: 30 },
    { bx: 132, tilt: 0.68, h: 196, w: 30 },
    { bx: 118, tilt: -0.34, h: 228, w: 34 },
    { bx: 138, tilt: 0.34, h: 228, w: 34 },
    { bx: 128, tilt: 0.02, h: 242, w: 36 },
  ];
  fronds.forEach((fr, fi) => {
    const steps = 15;
    let px = fr.bx;
    let py = 254;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const curveX = fr.bx + Math.sin(t * 1.35) * fr.tilt * 108;
      const curveY = 254 - t * fr.h;
      fnCtx.strokeStyle = 'rgb(168, 186, 148)';
      fnCtx.lineWidth = Math.max(1.8, 5.2 * (1 - t * 0.7));
      fnCtx.beginPath();
      fnCtx.moveTo(px, py);
      fnCtx.lineTo(curveX, curveY);
      fnCtx.stroke();

      // Paired serrated pinnae along each frond stem
      const pinnaLen = fr.w * Math.sin(t * Math.PI * 0.92 + 0.14) * (1.12 - t * 0.25);
      const tangent = Math.atan2(curveY - py, curveX - px);
      const cVal = Math.min(255, Math.round(166 + t * 76 + (fi % 2) * 14));
      fnCtx.fillStyle = `rgb(${Math.round(cVal * 0.91)},${cVal},${Math.round(cVal * 0.80)})`;
      [-1, 1].forEach((side) => {
        const pa = tangent + side * 1.12;
        fnCtx.save();
        fnCtx.translate(curveX, curveY);
        fnCtx.rotate(pa);
        fnCtx.beginPath();
        fnCtx.moveTo(0, 0);
        fnCtx.quadraticCurveTo(pinnaLen * 0.45, -5.5 * (1 - t * 0.35), pinnaLen, 0);
        fnCtx.quadraticCurveTo(pinnaLen * 0.45, 5.5 * (1 - t * 0.35), 0, 0);
        fnCtx.fill();
        fnCtx.restore();
      });
      px = curveX;
      py = curveY;
    }
  });
  // Extra slender wild grass blades around base
  for (let b = 0; b < 18; b++) {
    const bx = 66 + (b / 17) * 124;
    const h = 68 + hash2D(b, 9, 811) * 96;
    const sway = (hash2D(b, 4, 811) - 0.5) * 62 + (bx - 128) * 0.38;
    const cVal = Math.min(255, Math.round(150 + hash2D(b, 7, 811) * 90));
    fnCtx.strokeStyle = `rgb(${Math.round(cVal * 0.93)},${cVal},${Math.round(cVal * 0.78)})`;
    fnCtx.lineWidth = 3.2;
    fnCtx.lineCap = 'round';
    fnCtx.beginPath();
    fnCtx.moveTo(bx, 255);
    fnCtx.quadraticCurveTo(bx + sway * 0.4, 255 - h * 0.55, bx + sway, 255 - h);
    fnCtx.stroke();
  }

  const fernFrond = new THREE.CanvasTexture(fernC);
  fernFrond.colorSpace = THREE.SRGBColorSpace;
  fernFrond.wrapS = THREE.ClampToEdgeWrapping;
  fernFrond.wrapT = THREE.ClampToEdgeWrapping;
  fernFrond.anisotropy = aniso;
  fernFrond.generateMipmaps = true;
  fernFrond.minFilter = THREE.LinearMipmapLinearFilter;
  fernFrond.magFilter = THREE.LinearFilter;
  fernFrond.needsUpdate = true;
  created.push(fernFrond);

  return {
    terrainDetail,
    terrainNormal,
    terrainRoughness,
    terrainAo,
    tireAlbedo,
    tireNormal,
    tireRoughness,
    paintNormal,
    paintRoughness,
    woodAlbedo,
    woodNormal,
    woodRoughness,
    barkAlbedo,
    barkNormal,
    rockAlbedo,
    rockNormal,
    rockRoughness,
    waterNormal,
    contactShadow,
    skyEquirect,
    mudParticle,
    pineBranch,
    leafCluster,
    fernFrond,
    dispose: () => {
      for (const tex of created) tex.dispose();
    },
  };
}
