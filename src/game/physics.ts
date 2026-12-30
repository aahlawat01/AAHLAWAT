import * as THREE from 'three';
import type { ColliderObstacle, DriveMode, InputState, SurfaceType, WinchAnchor } from './types';
import { OffroadTerrain } from './terrain';
import { VEHICLES, type VehicleSpec } from './vehicles';
import type { ParticleKind } from './particles';

export interface WheelSimState {
  name: 'FL' | 'FR' | 'RL' | 'RR';
  mountLocal: THREE.Vector3;
  isFront: boolean;
  isLeft: boolean;
  grounded: boolean;
  compression: number;
  prevCompression: number;
  springLen: number;
  spinAngle: number;
  angularVel: number;
  slip: number;
  mudDepth: number;
  waterDepth: number;
  sink: number;
  surface: SurfaceType;
  worldContact: THREE.Vector3;
  worldHub: THREE.Vector3;
}

export interface PhysicsTuning {
  tireScale: number;
  liftOffset: number;
  suspensionStiffness: number;
  enginePower: number;
  mudGrip: number;
  gravityScale: number;
}

const _q = new THREE.Quaternion();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _r = new THREE.Vector3();
const _velAtPt = new THREE.Vector3();
const _angAcc = new THREE.Vector3();
const _linForce = new THREE.Vector3();
const _torque = new THREE.Vector3();
const _groundN = new THREE.Vector3();
const _wheelFwd = new THREE.Vector3();
const _wheelRight = new THREE.Vector3();
const _steerQuat = new THREE.Quaternion();
const _dq = new THREE.Quaternion();

const BASE_GRAVITY = 9.81;

export class OffroadPhysics {
  public spec: VehicleSpec = VEHICLES[0];
  public tuning: PhysicsTuning = {
    tireScale: 1.0,
    liftOffset: 0.0,
    suspensionStiffness: 1.0,
    enginePower: 1.0,
    mudGrip: 1.0,
    gravityScale: 1.0,
  };

  public readonly pos = new THREE.Vector3();
  public readonly vel = new THREE.Vector3();
  public readonly quat = new THREE.Quaternion();
  public readonly angVel = new THREE.Vector3();

  public steerAngle = 0;
  public driveMode: DriveMode = '4WD';
  public diffLock = false;
  public rpm = 860;
  public gear = 1;
  public throttleSmooth = 0;
  public brakeSmooth = 0;
  public speedMps = 0;
  public forwardSpeed = 0;
  public pitchDeg = 0;
  public rollDeg = 0;
  public mudCoverage = 0.04;
  public dominantSurface: SurfaceType = 'dirt';
  public dominantMudDepth = 0;
  public dominantWaterDepth = 0;
  public stuckTimer = 0;
  public flippedTimer = 0;
  public airTime = 0;

  public candidateAnchor: WinchAnchor | null = null;
  public attachedAnchor: WinchAnchor | null = null;
  public winchReeling = false;
  public winchDistance = 0;
  public winchUses = 0;

  public passPitch = 0;
  public passRoll = 0;
  private passPitchVel = 0;
  private passRollVel = 0;
  private prevVel = new THREE.Vector3();
  public passengerReaction = '';
  private reactionTimer = 0;
  public passengerSway = 0;

  public maxTiltDeg = 0;
  public mudTimeSec = 0;
  public lastImpactStrength = 0;
  public cameraShake = 0;

  public readonly wheels: WheelSimState[] = [
    {
      name: 'FL', mountLocal: new THREE.Vector3(-1.04, -0.14, -1.42), isFront: true, isLeft: true,
      grounded: false, compression: 0, prevCompression: 0, springLen: 0.62, spinAngle: 0, angularVel: 0,
      slip: 0, mudDepth: 0, waterDepth: 0, sink: 0, surface: 'dirt',
      worldContact: new THREE.Vector3(), worldHub: new THREE.Vector3(),
    },
    {
      name: 'FR', mountLocal: new THREE.Vector3(1.04, -0.14, -1.42), isFront: true, isLeft: false,
      grounded: false, compression: 0, prevCompression: 0, springLen: 0.62, spinAngle: 0, angularVel: 0,
      slip: 0, mudDepth: 0, waterDepth: 0, sink: 0, surface: 'dirt',
      worldContact: new THREE.Vector3(), worldHub: new THREE.Vector3(),
    },
    {
      name: 'RL', mountLocal: new THREE.Vector3(-1.04, -0.14, 1.32), isFront: false, isLeft: true,
      grounded: false, compression: 0, prevCompression: 0, springLen: 0.62, spinAngle: 0, angularVel: 0,
      slip: 0, mudDepth: 0, waterDepth: 0, sink: 0, surface: 'dirt',
      worldContact: new THREE.Vector3(), worldHub: new THREE.Vector3(),
    },
    {
      name: 'RR', mountLocal: new THREE.Vector3(1.04, -0.14, 1.32), isFront: false, isLeft: false,
      grounded: false, compression: 0, prevCompression: 0, springLen: 0.62, spinAngle: 0, angularVel: 0,
      slip: 0, mudDepth: 0, waterDepth: 0, sink: 0, surface: 'dirt',
      worldContact: new THREE.Vector3(), worldHub: new THREE.Vector3(),
    },
  ];

  public onImpact?: (strength: number) => void;
  public onWheelSplash?: (x: number, y: number, z: number, vx: number, vy: number, vz: number, kind: ParticleKind, intensity: number) => void;
  public onWinchEvent?: (attached: boolean) => void;

  public applyVehicleConfig(spec: VehicleSpec, tuning: PhysicsTuning): void {
    this.spec = spec;
    this.tuning = { ...tuning };
    const mountY = spec.mountY + tuning.liftOffset;
    this.wheels[0].mountLocal.set(-spec.trackHalfX, mountY, spec.frontZ);
    this.wheels[1].mountLocal.set(spec.trackHalfX, mountY, spec.frontZ);
    this.wheels[2].mountLocal.set(-spec.trackHalfX, mountY, spec.rearZ);
    this.wheels[3].mountLocal.set(spec.trackHalfX, mountY, spec.rearZ);
  }

  public resetAt(x: number, y: number, z: number, yaw: number, keepStats = false): void {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.prevVel.set(0, 0, 0);
    this.angVel.set(0, 0, 0);
    this.quat.setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
    this.steerAngle = 0;
    this.rpm = 860;
    this.gear = 1;
    this.throttleSmooth = 0;
    this.brakeSmooth = 0;
    this.speedMps = 0;
    this.forwardSpeed = 0;
    this.stuckTimer = 0;
    this.flippedTimer = 0;
    this.attachedAnchor = null;
    this.winchReeling = false;
    this.passPitch = 0;
    this.passRoll = 0;
    this.passPitchVel = 0;
    this.passRollVel = 0;
    this.passengerReaction = '';
    this.reactionTimer = 0;
    this.cameraShake = 0;
    if (!keepStats) {
      this.mudCoverage = 0.04;
      this.maxTiltDeg = 0;
      this.mudTimeSec = 0;
      this.winchUses = 0;
    }
    this.wheels.forEach((w) => {
      w.grounded = true;
      w.compression = 0.42;
      w.prevCompression = 0.42;
      w.springLen = this.spec.restLen - 0.14;
      w.angularVel = 0;
      w.slip = 0;
      w.sink = 0;
    });
  }

  public cycleDriveMode(): DriveMode {
    if (this.driveMode === '2WD') this.driveMode = '4WD';
    else if (this.driveMode === '4WD') this.driveMode = '4L';
    else this.driveMode = '2WD';
    return this.driveMode;
  }

  public toggleDiffLock(): boolean {
    this.diffLock = !this.diffLock;
    return this.diffLock;
  }

  public toggleWinch(): boolean {
    if (this.attachedAnchor) {
      this.attachedAnchor = null;
      this.winchReeling = false;
      this.onWinchEvent?.(false);
      return false;
    }
    if (this.candidateAnchor) {
      this.attachedAnchor = this.candidateAnchor;
      this.winchUses += 1;
      this.onWinchEvent?.(true);
      this.setReaction('Winch latched!', 1.5);
      return true;
    }
    return false;
  }

  private setReaction(msg: string, duration = 1.6): void {
    this.passengerReaction = msg;
    this.reactionTimer = duration;
  }

  public updateCandidateAnchor(anchors: WinchAnchor[]): void {
    if (this.attachedAnchor) {
      this.candidateAnchor = this.attachedAnchor;
      return;
    }
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    let best: WinchAnchor | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const dx = a.x - this.pos.x;
      const dz = a.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.5 || dist > 26) continue;
      const dot = (dx * _fwd.x + dz * _fwd.z) / dist;
      if (dot < 0.28) continue;
      const score = dist * (1.5 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }
    this.candidateAnchor = best;
  }

  public step(
    dt: number,
    input: InputState,
    terrain: OffroadTerrain,
    colliders: ColliderObstacle[],
    anchors: WinchAnchor[],
    isPlaying: boolean
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    this.lastImpactStrength = 0;
    this.cameraShake = Math.max(0, this.cameraShake - clampedDt * 2.8);
    if (this.reactionTimer > 0) {
      this.reactionTimer -= clampedDt;
      if (this.reactionTimer <= 0) this.passengerReaction = '';
    }

    this.updateCandidateAnchor(anchors);

    const subSteps = 2;
    const subDt = clampedDt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this.subStep(subDt, input, terrain, colliders, isPlaying);
    }

    if (isPlaying) {
      const tilt = Math.max(Math.abs(this.pitchDeg), Math.abs(this.rollDeg));
      if (tilt > this.maxTiltDeg) this.maxTiltDeg = tilt;
      if (this.dominantSurface === 'mud' && this.speedMps > 0.2) {
        this.mudTimeSec += clampedDt;
      }
    }

    const accX = (this.vel.x - this.prevVel.x) / Math.max(0.008, clampedDt);
    const accY = (this.vel.y - this.prevVel.y) / Math.max(0.008, clampedDt);
    const accZ = (this.vel.z - this.prevVel.z) / Math.max(0.008, clampedDt);
    this.prevVel.copy(this.vel);

    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    _right.set(1, 0, 0).applyQuaternion(this.quat);
    const localLongAcc = accX * _fwd.x + accZ * _fwd.z;
    const localLatAcc = accX * _right.x + accZ * _right.z;

    const targetPassPitch = THREE.MathUtils.clamp(-localLongAcc * 0.032 - THREE.MathUtils.degToRad(this.pitchDeg) * 0.4, -0.52, 0.52);
    const targetPassRoll = THREE.MathUtils.clamp(localLatAcc * 0.036 + THREE.MathUtils.degToRad(this.rollDeg) * 0.45, -0.55, 0.55);

    const kPass = 34;
    const dPass = 6.2;
    this.passPitchVel += (kPass * (targetPassPitch - this.passPitch) - dPass * this.passPitchVel) * clampedDt;
    this.passRollVel += (kPass * (targetPassRoll - this.passRoll) - dPass * this.passRollVel) * clampedDt;
    this.passPitch += this.passPitchVel * clampedDt;
    this.passRoll += this.passRollVel * clampedDt;
    this.passengerSway = THREE.MathUtils.clamp(Math.hypot(this.passPitch, this.passRoll) * 1.9, 0, 1);

    if (isPlaying && this.reactionTimer <= 0) {
      if (accY > 14) {
        this.setReaction('Whoa—easy on the bumps!', 1.5);
      } else if (Math.abs(this.pitchDeg) >= 39) {
        this.setReaction('Too steep! 40° climb limit', 1.6);
      } else if (Math.abs(this.rollDeg) > 26) {
        this.setReaction('Easy! We are leaning hard!', 1.4);
      } else if (this.stuckTimer > 2.4 && !this.attachedAnchor) {
        this.setReaction(this.candidateAnchor ? 'Try 4L + Lock or Winch (E)' : 'Try 4L + Diff Lock (G / L)', 1.8);
      }
    }

    terrain.flushRutTexture(clampedDt);
  }

  private subStep(
    dt: number,
    input: InputState,
    terrain: OffroadTerrain,
    colliders: ColliderObstacle[],
    isPlaying: boolean
  ): void {
    const sp = this.spec;
    const tn = this.tuning;
    const mass = sp.mass;
    const invMass = 1 / mass;
    const massRatio = mass / 1850;
    const invIX = 1 / (2900 * massRatio);
    const invIY = 1 / (3600 * massRatio);
    const invIZ = 1 / (1250 * massRatio);
    const gravity = BASE_GRAVITY * tn.gravityScale;
    const wheelR = sp.wheelRadius * tn.tireScale;
    const restLen = sp.restLen;
    const maxTravel = sp.maxTravel;
    const minLen = restLen - maxTravel;
    const springK = sp.springK * tn.suspensionStiffness;
    const damperC = sp.damperC * (0.7 + tn.suspensionStiffness * 0.3);
    const antiRollK = sp.antiRollK * tn.suspensionStiffness;

    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    _right.set(1, 0, 0).applyQuaternion(this.quat);
    _up.set(0, 1, 0).applyQuaternion(this.quat);

    const speedFactor = THREE.MathUtils.clamp(1 - Math.abs(this.forwardSpeed) * 0.025, 0.45, 1.0);
    const maxSteer = sp.steerMax * speedFactor;
    const steerInput = isPlaying ? (input.left ? 1 : 0) - (input.right ? 1 : 0) : 0;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerInput * maxSteer, steerInput !== 0 ? 7.2 : 9.5, dt);

    const fwdIn = isPlaying && input.forward ? 1 : 0;
    const bwdIn = isPlaying && input.backward ? 1 : 0;
    const handbrake = isPlaying && input.handbrake;

    this.forwardSpeed = this.vel.dot(_fwd);
    this.speedMps = this.vel.length();

    let throttleCmd = 0;
    let brakeCmd = 0;
    let reversing = false;

    if (fwdIn) {
      if (this.forwardSpeed < -1.0) brakeCmd = 1;
      else throttleCmd = 1;
    } else if (bwdIn) {
      if (this.forwardSpeed > 1.0) brakeCmd = 1;
      else {
        throttleCmd = 0.85;
        reversing = true;
      }
    }
    if (handbrake) brakeCmd = 1;

    this.throttleSmooth = THREE.MathUtils.damp(this.throttleSmooth, throttleCmd, 8, dt);
    this.brakeSmooth = THREE.MathUtils.damp(this.brakeSmooth, brakeCmd, 12, dt);

    const absSpd = Math.abs(this.forwardSpeed);
    const isLow = this.driveMode === '4L';
    const powerScale = tn.enginePower;
    const maxSpeed = (isLow ? sp.maxSpeed4l : this.driveMode === '4WD' ? sp.maxSpeed4wd : sp.maxSpeed2wd) * (0.85 + powerScale * 0.15);

    if (reversing) {
      this.gear = -1;
    } else {
      const ratios = isLow ? [4.0, 7.5, 11.0, 14.0, 17.0] : [7.0, 13.0, 20.0, 27.0, 35.0];
      let g = 1;
      for (let i = 0; i < ratios.length; i++) {
        if (absSpd > ratios[i]) g = Math.min(6, i + 2);
      }
      this.gear = g;
    }

    const gearTopSpd = isLow ? 4.4 + Math.max(0, this.gear - 1) * 3.1 : 7.6 + Math.max(0, this.gear - 1) * 6.8;
    const targetRpm = reversing
      ? 920 + Math.min(4800, absSpd * 380 + this.throttleSmooth * 1800)
      : 860 + THREE.MathUtils.clamp((absSpd / Math.max(4, gearTopSpd)) * 4300 + this.throttleSmooth * 1150, 0, 5800);
    this.rpm = THREE.MathUtils.damp(this.rpm, targetRpm, 7.5, dt);

    const baseDriveForce = (isLow ? sp.driveForce4l : this.driveMode === '4WD' ? sp.driveForce4wd : sp.driveForce2wd) * powerScale;
    const speedTaper = THREE.MathUtils.clamp(1 - Math.pow(absSpd / maxSpeed, 2.2), 0.14, 1);

    // 40-degree pitch climb limit: smoothly taper uphill torque from 33° down to 0 at 40°
    const curPitchDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(_fwd.y, -1, 1)));
    let climbFactor = 1.0;
    if (!reversing && curPitchDeg > 33) {
      climbFactor = curPitchDeg >= 40 ? 0.0 : THREE.MathUtils.clamp((40 - curPitchDeg) / 7, 0, 1);
    } else if (reversing && curPitchDeg < -33) {
      climbFactor = curPitchDeg <= -40 ? 0.0 : THREE.MathUtils.clamp((40 + curPitchDeg) / 7, 0, 1);
    }
    const totalEngineForce = (reversing ? -0.78 : 1.0) * this.throttleSmooth * baseDriveForce * speedTaper * climbFactor;

    _linForce.set(0, -mass * gravity, 0);
    _torque.set(0, 0, 0);

    const aeroDrag = 10.5 * this.speedMps;
    _linForce.x -= this.vel.x * aeroDrag;
    _linForce.z -= this.vel.z * aeroDrag;

    let groundedCount = 0;
    let mudSum = 0;
    let waterMax = 0;
    let maxSlip = 0;
    let primarySurf: SurfaceType = 'dirt';
    let deepestMud = 0;

    const compressions: number[] = [0, 0, 0, 0];
    const wheelGrips: number[] = [1, 1, 1, 1];
    const wheelDrags: number[] = [0, 0, 0, 0];

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      _v1.copy(w.mountLocal).applyQuaternion(this.quat).add(this.pos);
      const surf = terrain.getSurfaceInfo(_v1.x, _v1.z);
      w.surface = surf.surface;
      w.mudDepth = surf.mudDepth;
      w.waterDepth = surf.waterDepth;
      wheelGrips[i] = surf.grip;
      wheelDrags[i] = surf.drag;

      const targetSink = surf.surface === 'mud' ? (0.06 + surf.mudDepth * 0.19) * sp.mudSinkFactor : 0;
      w.sink = THREE.MathUtils.damp(w.sink, targetSink, 6, dt);
      const groundY = surf.height - w.sink;

      const distToGround = _v1.y - groundY;
      const hubHeightFromGround = distToGround - wheelR;

      w.prevCompression = w.compression;
      if (hubHeightFromGround <= restLen) {
        w.grounded = true;
        groundedCount++;
        const len = Math.max(minLen, hubHeightFromGround);
        w.springLen = len;
        const compDist = restLen - len;
        w.compression = THREE.MathUtils.clamp(compDist / maxTravel, 0, 1);
        compressions[i] = compDist;

        w.worldHub.copy(_v1).addScaledVector(_up, -len);
        w.worldContact.set(_v1.x, groundY, _v1.z);

        const compVel = ((w.compression - w.prevCompression) * maxTravel) / Math.max(0.001, dt);
        const fSpring = Math.max(0, springK * compDist + damperC * compVel);

        terrain.getGroundNormal(w.worldContact.x, w.worldContact.z, _groundN);
        _v2.copy(_up).multiplyScalar(0.62).addScaledVector(_groundN, 0.38).normalize().multiplyScalar(fSpring);
        _linForce.add(_v2);

        _r.copy(w.worldContact).sub(this.pos);
        _v3.crossVectors(_r, _v2);
        _torque.add(_v3);

        if (surf.mudDepth > deepestMud) {
          deepestMud = surf.mudDepth;
          primarySurf = surf.surface;
        } else if (groundedCount === 1) {
          primarySurf = surf.surface;
        }
        mudSum += surf.mudDepth;
        if (surf.waterDepth > waterMax) waterMax = surf.waterDepth;
      } else {
        w.grounded = false;
        w.springLen = THREE.MathUtils.damp(w.springLen, restLen, 14, dt);
        w.compression = THREE.MathUtils.damp(w.compression, 0, 14, dt);
        w.worldHub.copy(_v1).addScaledVector(_up, -w.springLen);
        w.slip = THREE.MathUtils.damp(w.slip, Math.abs(this.throttleSmooth) * 0.4, 8, dt);
      }
    }

    for (const [a, b] of [[0, 1], [2, 3]] as const) {
      if (this.wheels[a].grounded || this.wheels[b].grounded) {
        const diff = compressions[a] - compressions[b];
        const arbForce = diff * antiRollK;
        for (const [idx, sign] of [[a, 1], [b, -1]] as const) {
          if (!this.wheels[idx].grounded) continue;
          _v2.copy(_up).multiplyScalar(arbForce * sign);
          _r.copy(this.wheels[idx].worldContact).sub(this.pos);
          _v3.crossVectors(_r, _v2);
          _torque.add(_v3);
        }
      }
    }

    const drivenMask = this.driveMode === '2WD' ? [false, false, true, true] : [true, true, true, true];
    const drivenCount = this.driveMode === '2WD' ? 2 : 4;
    const frontAvgGrip = (wheelGrips[0] + wheelGrips[1]) * 0.5;
    const rearAvgGrip = (wheelGrips[2] + wheelGrips[3]) * 0.5;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      if (!w.grounded) {
        if (drivenMask[i]) {
          w.angularVel = THREE.MathUtils.damp(w.angularVel, (reversing ? -1 : 1) * this.throttleSmooth * 18, 5, dt);
          w.spinAngle += w.angularVel * dt;
        }
        continue;
      }

      if (w.isFront) {
        _steerQuat.setFromAxisAngle(_up, this.steerAngle);
        _wheelFwd.copy(_fwd).applyQuaternion(_steerQuat).normalize();
        _wheelRight.copy(_right).applyQuaternion(_steerQuat).normalize();
      } else {
        _wheelFwd.copy(_fwd);
        _wheelRight.copy(_right);
      }

      _r.copy(w.worldContact).sub(this.pos);
      _v2.crossVectors(this.angVel, _r);
      _velAtPt.copy(this.vel).add(_v2);

      const vLong = _velAtPt.dot(_wheelFwd);
      const vLat = _velAtPt.dot(_wheelRight);

      let effGrip = wheelGrips[i] * tn.mudGrip;
      if (w.surface === 'mud' || w.surface === 'water') {
        effGrip *= sp.mudGripBonus;
      }
      if (this.diffLock) {
        const axleGrip = w.isFront ? frontAvgGrip : rearAvgGrip;
        effGrip = Math.max(effGrip, axleGrip * 1.16 * tn.mudGrip);
      }
      if (isLow) effGrip *= 1.15;

      const normalLoad = mass * gravity * 0.25 * (0.65 + w.compression * 0.85);
      const maxTraction = normalLoad * effGrip * 1.18;

      let fLong = 0;
      if (drivenMask[i]) {
        const reqForce = totalEngineForce / drivenCount;
        const diffPenalty = !this.diffLock && w.surface === 'mud' && w.mudDepth > 0.45 ? 0.52 : 1.0;
        const clampedDrive = THREE.MathUtils.clamp(reqForce * diffPenalty, -maxTraction, maxTraction);
        fLong += clampedDrive;

        const slipRatio = Math.max(0, (Math.abs(reqForce) - maxTraction * 0.65) / Math.max(1000, maxTraction));
        w.slip = THREE.MathUtils.clamp(slipRatio + (w.surface === 'mud' && this.throttleSmooth > 0.2 ? 0.35 : 0), 0, 1);
      } else {
        w.slip = 0;
      }

      if (this.brakeSmooth > 0.01) {
        const lockFactor = handbrake && !w.isFront ? 1.4 : 1.0;
        const brakeMag = sp.brakeForce * this.brakeSmooth * lockFactor;
        const oppose = -Math.sign(vLong) * Math.min(Math.abs(vLong) * 3200, brakeMag);
        fLong += THREE.MathUtils.clamp(oppose, -maxTraction, maxTraction);
      }

      const dragForce = -vLong * (240 + wheelDrags[i] * 5200 * (w.surface === 'mud' ? sp.mudSinkFactor : 1));
      fLong += dragForce;

      const latStiffness = (w.surface === 'mud' ? 2800 : w.surface === 'water' ? 3600 : 6200) * effGrip;
      const fLat = THREE.MathUtils.clamp(-vLat * latStiffness, -maxTraction * 1.15, maxTraction * 1.15);

      _v3.copy(_wheelFwd).multiplyScalar(fLong).addScaledVector(_wheelRight, fLat);
      _linForce.add(_v3);

      _r.y *= 0.42;
      _v2.crossVectors(_r, _v3);
      _torque.add(_v2);

      const rollOmega = vLong / wheelR;
      const slipSpin = drivenMask[i] ? (reversing ? -1 : 1) * this.throttleSmooth * w.slip * 15 : 0;
      w.angularVel = THREE.MathUtils.damp(w.angularVel, rollOmega + slipSpin, 12, dt);
      w.spinAngle += w.angularVel * dt;

      if (w.slip > maxSlip) maxSlip = w.slip;

      const wheelSpeed = Math.abs(vLong) + w.slip * 5.0;
      if (wheelSpeed > 0.45 && (w.mudDepth > 0.14 || w.waterDepth > 0.04)) {
        terrain.carveRut(w.worldContact.x, w.worldContact.z, (0.002 + w.slip * 0.0045) * w.mudDepth, w.mudDepth, w.slip);
        if (Math.random() < Math.min(0.75, wheelSpeed * 0.08 + w.slip * 0.42)) {
          const isWater = w.waterDepth > 0.05 && w.surface === 'water';
          const dirSign = reversing ? 1 : -1;
          const ejectSpeed = 1.6 + wheelSpeed * 0.42 + w.slip * 2.8;
          this.onWheelSplash?.(
            w.worldContact.x + (Math.random() - 0.5) * 0.25,
            w.worldContact.y + 0.14,
            w.worldContact.z + (Math.random() - 0.5) * 0.25,
            _wheelFwd.x * dirSign * ejectSpeed + (Math.random() - 0.5) * 1.4,
            1.4 + Math.random() * 1.8 + w.slip * 1.6,
            _wheelFwd.z * dirSign * ejectSpeed + (Math.random() - 0.5) * 1.4,
            isWater ? 'water' : 'mud',
            Math.min(1, w.slip * 0.6 + wheelSpeed * 0.07)
          );
        }
      } else if (wheelSpeed > 3.2 && Math.random() < Math.min(0.45, wheelSpeed * 0.032 + w.slip * 0.28)) {
        const dirSign = reversing ? 1 : -1;
        this.onWheelSplash?.(
          w.worldContact.x + (Math.random() - 0.5) * 0.3,
          w.worldContact.y + 0.12,
          w.worldContact.z + (Math.random() - 0.5) * 0.3,
          _wheelFwd.x * dirSign * (wheelSpeed * 0.22) + (Math.random() - 0.5) * 0.9,
          0.65 + Math.random() * 0.55,
          _wheelFwd.z * dirSign * (wheelSpeed * 0.22) + (Math.random() - 0.5) * 0.9,
          'dust',
          Math.min(1, wheelSpeed * 0.06)
        );
      }
    }

    const avgMud = groundedCount > 0 ? mudSum / groundedCount : 0;
    if (avgMud > 0.15 && this.speedMps > 0.3) {
      this.mudCoverage = Math.min(1, this.mudCoverage + (avgMud * 0.035 + maxSlip * 0.025) * dt);
    } else if (waterMax > 0.08 && this.speedMps > 1.2) {
      this.mudCoverage = Math.max(0.18, this.mudCoverage - 0.04 * dt);
    }

    this.dominantSurface = primarySurf;
    this.dominantMudDepth = deepestMud;
    this.dominantWaterDepth = waterMax;

    if (this.attachedAnchor) {
      _v1.set(0, -0.09, -2.4).applyQuaternion(this.quat).add(this.pos);
      const dx = this.attachedAnchor.x - _v1.x;
      const dy = this.attachedAnchor.y - _v1.y;
      const dz = this.attachedAnchor.z - _v1.z;
      const dist = Math.hypot(dx, dy, dz) || 1;
      this.winchDistance = dist;
      this.winchReeling = isPlaying && input.reelWinch;

      if (dist > 34) {
        this.attachedAnchor = null;
        this.winchReeling = false;
        this.onWinchEvent?.(false);
      } else if (this.winchReeling && dist > 2.8) {
        _v2.set(dx / dist, Math.max(-0.15, dy / dist), dz / dist).multiplyScalar(sp.winchPull);
        _linForce.add(_v2);
        _r.copy(_v1).sub(this.pos);
        _v3.crossVectors(_r, _v2).multiplyScalar(0.35);
        _torque.add(_v3);
      } else if (dist <= 3.1 && this.winchReeling) {
        this.attachedAnchor = null;
        this.winchReeling = false;
        this.onWinchEvent?.(false);
      }
    } else {
      this.winchReeling = false;
      this.winchDistance = this.candidateAnchor
        ? Math.hypot(this.candidateAnchor.x - this.pos.x, this.candidateAnchor.z - this.pos.z)
        : 0;
    }

    const bodyGround = terrain.getSurfaceInfo(this.pos.x, this.pos.z).height;
    const minBodyY = bodyGround + sp.chassisHalfHeight;
    if (this.pos.y < minBodyY) {
      const pen = minBodyY - this.pos.y;
      this.pos.y += pen * 0.65;
      if (this.vel.y < -1.8) {
        const str = Math.min(1, (-this.vel.y - 1.5) / 8);
        this.lastImpactStrength = Math.max(this.lastImpactStrength, str);
        this.cameraShake = Math.max(this.cameraShake, str * 0.35);
        this.onImpact?.(str);
      }
      if (this.vel.y < 0) this.vel.y *= -0.15;
      this.vel.x *= 1 - Math.min(0.4, pen * 2.2) * dt * 8;
      this.vel.z *= 1 - Math.min(0.4, pen * 2.2) * dt * 8;
    }

    this.vel.addScaledVector(_linForce, invMass * dt);
    if (this.vel.lengthSq() > 62 * 62) this.vel.setLength(62);
    this.pos.addScaledVector(this.vel, dt);

    _q.copy(this.quat).invert();
    _angAcc.copy(_torque).applyQuaternion(_q);
    _angAcc.x *= invIX;
    _angAcc.y *= invIY;
    _angAcc.z *= invIZ;
    _angAcc.applyQuaternion(this.quat);
    this.angVel.addScaledVector(_angAcc, dt);

    const dampXZ = Math.exp(-3.4 * dt);
    const dampY = Math.exp(-4.2 * dt);
    this.angVel.applyQuaternion(_q);
    this.angVel.x *= dampXZ;
    this.angVel.y *= dampY;
    this.angVel.z *= dampXZ;
    this.angVel.clampLength(0, 3.2);
    this.angVel.applyQuaternion(this.quat);

    _dq.set(this.angVel.x * dt * 0.5, this.angVel.y * dt * 0.5, this.angVel.z * dt * 0.5, 0);
    _dq.multiply(this.quat);
    this.quat.x += _dq.x;
    this.quat.y += _dq.y;
    this.quat.z += _dq.z;
    this.quat.w += _dq.w;
    this.quat.normalize();

    _up.set(0, 1, 0).applyQuaternion(this.quat);
    if (_up.y < 0.25) this.flippedTimer += dt;
    else this.flippedTimer = Math.max(0, this.flippedTimer - dt * 2);

    if (isPlaying && this.throttleSmooth > 0.5 && absSpd < 0.55 && (this.dominantSurface === 'mud' || this.dominantWaterDepth > 0.15)) {
      this.stuckTimer += dt;
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt * 1.4);
    }

    if (groundedCount === 0) this.airTime += dt;
    else {
      if (this.airTime > 0.55) {
        const str = Math.min(1, this.airTime * 0.7);
        this.cameraShake = Math.max(this.cameraShake, str * 0.4);
        this.onImpact?.(str);
      }
      this.airTime = 0;
    }

    const truckR = sp.trackHalfX * 1.22;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (this.pos.y - 0.6 > c.topY) continue;
      const dx = this.pos.x - c.x;
      const dz = this.pos.z - c.z;
      const minD = truckR + c.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minD * minD && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const nz = dz / d;
        const overlap = minD - d;
        this.pos.x += nx * overlap;
        this.pos.z += nz * overlap;
        const vn = this.vel.x * nx + this.vel.z * nz;
        if (vn < 0) {
          this.vel.x -= nx * vn * 1.32;
          this.vel.z -= nz * vn * 1.32;
          if (-vn > 1.8) {
            const str = Math.min(1, (-vn - 1.5) / 9);
            this.cameraShake = Math.max(this.cameraShake, str * 0.42);
            this.onImpact?.(str);
          }
        }
      }
    }

    const { cx, cz, half } = terrain.getBounds();
    if (this.pos.x < cx - half) { this.pos.x = cx - half; if (this.vel.x < 0) this.vel.x = 0; }
    if (this.pos.x > cx + half) { this.pos.x = cx + half; if (this.vel.x > 0) this.vel.x = 0; }
    if (this.pos.z < cz - half) { this.pos.z = cz - half; if (this.vel.z < 0) this.vel.z = 0; }
    if (this.pos.z > cz + half) { this.pos.z = cz + half; if (this.vel.z > 0) this.vel.z = 0; }

    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    _right.set(1, 0, 0).applyQuaternion(this.quat);
    this.pitchDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(_fwd.y, -1, 1)));
    this.rollDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(_right.y, -1, 1)));
  }
}
