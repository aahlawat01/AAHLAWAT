import * as THREE from 'three';

export type ParticleKind = 'mud' | 'water' | 'dust' | 'exhaust';

interface ClodItem {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface SpriteItem {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
  grow: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
}

const MAX_CLODS = 110;
const MAX_SPRITES = 220;
const AMBIENT_COUNT = 160;

/**
 * Low-draw-call GPU particle system (only 3 draw calls total for 490 simultaneous particles!):
 * 1. InstancedMesh mud clods & pebbles (solid rotating debris thrown by spinning tires)
 * 2. Points soft sprites for water spray, rising dust plumes, and diesel exhaust smoke
 * 3. Points ambient forest/island dust motes drifting around the vehicle
 */
export class OffroadParticleSystem {
  public readonly group = new THREE.Group();

  // Solid rotating mud clods (1 draw call)
  private readonly clodInst: THREE.InstancedMesh;
  private readonly clods: ClodItem[];
  private clodCursor = 0;
  private readonly clodDummy = new THREE.Object3D();

  // Soft billowing sprites: water spray, dirt dust, exhaust (1 draw call)
  private readonly spritePoints: THREE.Points;
  private readonly spritePos: Float32Array;
  private readonly spriteCol: Float32Array;
  private readonly sprites: SpriteItem[];
  private spriteCursor = 0;

  // Ambient floating golden dust / mist motes (1 draw call)
  private readonly ambientPoints: THREE.Points;
  private readonly ambientPos: Float32Array;
  private readonly ambientBase: Float32Array;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(softSpriteTex: THREE.Texture) {
    // 1. Mud clods & pebbles InstancedMesh
    const clodGeo = new THREE.DodecahedronGeometry(0.11, 0);
    const clodMat = new THREE.MeshStandardMaterial({
      color: '#3f2917',
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    });
    this.clodInst = new THREE.InstancedMesh(clodGeo, clodMat, MAX_CLODS);
    this.clodInst.frustumCulled = false;
    this.clodInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.clods = Array.from({ length: MAX_CLODS }, () => ({
      active: false,
      px: 0, py: -100, pz: 0,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      life: 0, maxLife: 1,
      scale: 0.001,
    }));
    for (let i = 0; i < MAX_CLODS; i++) {
      this.clodDummy.position.set(0, -100, 0);
      this.clodDummy.scale.setScalar(0.0001);
      this.clodDummy.updateMatrix();
      this.clodInst.setMatrixAt(i, this.clodDummy.matrix);
    }
    this.clodInst.instanceMatrix.needsUpdate = true;
    this.group.add(this.clodInst);
    this.disposables.push(clodGeo, clodMat);

    // 2. Soft Sprites Points (dust plumes, water spray, exhaust)
    this.spritePos = new Float32Array(MAX_SPRITES * 3);
    this.spriteCol = new Float32Array(MAX_SPRITES * 3);
    this.sprites = Array.from({ length: MAX_SPRITES }, () => ({
      active: false,
      px: 0, py: -100, pz: 0,
      vx: 0, vy: 0, vz: 0,
      life: 0, maxLife: 1,
      baseScale: 1, grow: 1, gravity: 0,
      r: 0.5, g: 0.5, b: 0.5,
    }));
    for (let i = 0; i < MAX_SPRITES; i++) {
      this.spritePos[i * 3 + 1] = -100;
    }
    const spriteGeo = new THREE.BufferGeometry();
    spriteGeo.setAttribute('position', new THREE.BufferAttribute(this.spritePos, 3));
    spriteGeo.setAttribute('color', new THREE.BufferAttribute(this.spriteCol, 3));
    const spriteMat = new THREE.PointsMaterial({
      size: 1.35,
      map: softSpriteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.spritePoints = new THREE.Points(spriteGeo, spriteMat);
    this.spritePoints.frustumCulled = false;
    this.spritePoints.renderOrder = 3;
    this.group.add(this.spritePoints);
    this.disposables.push(spriteGeo, spriteMat);

    // 3. Ambient Forest / Island Pollen & Mist Motes
    this.ambientPos = new Float32Array(AMBIENT_COUNT * 3);
    this.ambientBase = new Float32Array(AMBIENT_COUNT * 3);
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const ox = (Math.random() - 0.5) * 44;
      const oy = Math.random() * 14 - 1.5;
      const oz = (Math.random() - 0.5) * 44;
      this.ambientBase[i * 3] = ox;
      this.ambientBase[i * 3 + 1] = oy;
      this.ambientBase[i * 3 + 2] = oz;
      this.ambientPos[i * 3] = ox;
      this.ambientPos[i * 3 + 1] = oy;
      this.ambientPos[i * 3 + 2] = oz;
    }
    const ambGeo = new THREE.BufferGeometry();
    ambGeo.setAttribute('position', new THREE.BufferAttribute(this.ambientPos, 3));
    const ambMat = new THREE.PointsMaterial({
      size: 0.24,
      map: softSpriteTex,
      color: '#efe6cc',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.ambientPoints = new THREE.Points(ambGeo, ambMat);
    this.ambientPoints.frustumCulled = false;
    this.group.add(this.ambientPoints);
    this.disposables.push(ambGeo, ambMat);
  }

  public spawnWheelEffect(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    kind: ParticleKind,
    intensity: number
  ): void {
    if (kind === 'mud') {
      // Rotating dark mud clod chunk
      const c = this.clods[this.clodCursor];
      this.clodCursor = (this.clodCursor + 1) % MAX_CLODS;
      c.active = true;
      c.px = x;
      c.py = y;
      c.pz = z;
      c.vx = vx;
      c.vy = vy;
      c.vz = vz;
      c.rx = Math.random() * Math.PI;
      c.ry = Math.random() * Math.PI;
      c.rz = Math.random() * Math.PI;
      c.life = 0;
      c.maxLife = 0.55 + Math.random() * 0.45;
      c.scale = 0.55 + intensity * 0.95;

      // Accompany clod with a misty brown mud spray puff
      this.emitSprite(x, y + 0.08, z, vx * 0.45, vy * 0.42, vz * 0.45, 0.42, 0.31, 0.19, 0.5 + intensity * 0.35, 3.8);
    } else if (kind === 'water') {
      this.emitSprite(x, y + 0.1, z, vx * 0.65, vy * 0.72, vz * 0.65, 0.78, 0.87, 0.90, 0.48 + intensity * 0.38, 6.2);
      // Secondary white droplet puff
      if (intensity > 0.35) {
        this.emitSprite(
          x + (Math.random() - 0.5) * 0.25,
          y + 0.2,
          z + (Math.random() - 0.5) * 0.25,
          vx * 0.4 + (Math.random() - 0.5) * 1.1,
          vy * 0.9,
          vz * 0.4 + (Math.random() - 0.5) * 1.1,
          0.92, 0.96, 0.97, 0.4 + Math.random() * 0.2, 5.5
        );
      }
    } else if (kind === 'dust') {
      // Soft rising tan trail dust plume
      this.emitSprite(
        x + (Math.random() - 0.5) * 0.3,
        y + 0.12,
        z + (Math.random() - 0.5) * 0.3,
        vx * 0.28 + (Math.random() - 0.5) * 0.7,
        0.55 + Math.random() * 0.75 + intensity * 0.45,
        vz * 0.28 + (Math.random() - 0.5) * 0.7,
        0.64, 0.56, 0.44, 0.85 + Math.random() * 0.5, -0.45
      );
    }
  }

  public spawnExhaust(x: number, y: number, z: number, intensity: number): void {
    const shade = 0.38 - intensity * 0.14;
    this.emitSprite(
      x,
      y,
      z,
      (Math.random() - 0.5) * 0.32,
      0.85 + Math.random() * 0.45 + intensity * 0.4,
      (Math.random() - 0.5) * 0.32 + 0.3,
      shade, shade + 0.01, shade + 0.02,
      0.65 + Math.random() * 0.45,
      -0.6
    );
  }

  private emitSprite(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    r: number, g: number, b: number,
    maxLife: number,
    gravity: number
  ): void {
    const s = this.sprites[this.spriteCursor];
    const i3 = this.spriteCursor * 3;
    this.spriteCursor = (this.spriteCursor + 1) % MAX_SPRITES;
    s.active = true;
    s.px = x;
    s.py = y;
    s.pz = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.life = 0;
    s.maxLife = maxLife;
    s.gravity = gravity;
    s.r = r;
    s.g = g;
    s.b = b;
    s.baseScale = 1;
    s.grow = 1;
    this.spritePos[i3] = x;
    this.spritePos[i3 + 1] = y;
    this.spritePos[i3 + 2] = z;
    this.spriteCol[i3] = r;
    this.spriteCol[i3 + 1] = g;
    this.spriteCol[i3 + 2] = b;
  }

  public update(dt: number, elapsed: number, focusX: number, focusY: number, focusZ: number): void {
    // 1. Update solid mud clods
    let clodsDirty = false;
    for (let i = 0; i < MAX_CLODS; i++) {
      const c = this.clods[i];
      if (!c.active) continue;
      clodsDirty = true;
      c.life += dt;
      if (c.life >= c.maxLife) {
        c.active = false;
        this.clodDummy.position.set(0, -100, 0);
        this.clodDummy.scale.setScalar(0.0001);
        this.clodDummy.updateMatrix();
        this.clodInst.setMatrixAt(i, this.clodDummy.matrix);
        continue;
      }
      c.vy -= 12.8 * dt;
      c.px += c.vx * dt;
      c.py += c.vy * dt;
      c.pz += c.vz * dt;
      c.rx += 5.5 * dt;
      c.ry += 4.2 * dt;
      const t = c.life / c.maxLife;
      this.clodDummy.position.set(c.px, c.py, c.pz);
      this.clodDummy.rotation.set(c.rx, c.ry, c.rz);
      this.clodDummy.scale.setScalar(c.scale * (1 - t * 0.72));
      this.clodDummy.updateMatrix();
      this.clodInst.setMatrixAt(i, this.clodDummy.matrix);
    }
    if (clodsDirty) {
      this.clodInst.instanceMatrix.needsUpdate = true;
    }

    // 2. Update soft sprite plumes
    let spritesDirty = false;
    for (let i = 0; i < MAX_SPRITES; i++) {
      const s = this.sprites[i];
      if (!s.active) continue;
      spritesDirty = true;
      const i3 = i * 3;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        this.spritePos[i3 + 1] = -100;
        continue;
      }
      s.vy -= s.gravity * dt;
      s.vx *= 0.985;
      s.vz *= 0.985;
      s.px += s.vx * dt;
      s.py += s.vy * dt;
      s.pz += s.vz * dt;
      const fade = 1 - s.life / s.maxLife;
      this.spritePos[i3] = s.px;
      this.spritePos[i3 + 1] = s.py;
      this.spritePos[i3 + 2] = s.pz;
      this.spriteCol[i3] = s.r * fade;
      this.spriteCol[i3 + 1] = s.g * fade;
      this.spriteCol[i3 + 2] = s.b * fade;
    }
    if (spritesDirty) {
      this.spritePoints.geometry.attributes.position.needsUpdate = true;
      this.spritePoints.geometry.attributes.color.needsUpdate = true;
    }

    // 3. Slowly drift ambient dust/mist motes around the player vehicle
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const i3 = i * 3;
      const bx = this.ambientBase[i3];
      const by = this.ambientBase[i3 + 1];
      const bz = this.ambientBase[i3 + 2];
      // Wrap relative to focus position so motes follow infinitely
      const wx = focusX + ((((bx - focusX + elapsed * 0.45) % 44) + 66) % 44) - 22;
      const wy = focusY + by + Math.sin(elapsed * 0.65 + i * 0.7) * 0.6;
      const wz = focusZ + ((((bz - focusZ + elapsed * 0.2) % 44) + 66) % 44) - 22;
      this.ambientPos[i3] = wx;
      this.ambientPos[i3 + 1] = wy;
      this.ambientPos[i3 + 2] = wz;
    }
    this.ambientPoints.geometry.attributes.position.needsUpdate = true;
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
