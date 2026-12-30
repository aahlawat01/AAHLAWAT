export class OffroadAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Engine oscillators
  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;

  // Low-range transfer case whine
  private whineOsc: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;

  // Mud/water churn noise
  private mudGain: GainNode | null = null;
  private mudFilter: BiquadFilterNode | null = null;

  // Winch motor
  private winchOsc: OscillatorNode | null = null;
  private winchGain: GainNode | null = null;

  private muted = false;
  private volume = 0.85;
  private initialized = false;
  private lastImpactTime = 0;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.48;
      this.masterGain.connect(this.ctx.destination);

      // Engine rumble (rugged inline/V8 offroad rig)
      this.engFilter = this.ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 180;
      this.engFilter.Q.value = 1.6;

      this.engGain = this.ctx.createGain();
      this.engGain.gain.value = 0.08;

      this.engOsc1 = this.ctx.createOscillator();
      this.engOsc1.type = 'sawtooth';
      this.engOsc1.frequency.value = 44;

      this.engOsc2 = this.ctx.createOscillator();
      this.engOsc2.type = 'triangle';
      this.engOsc2.frequency.value = 22;

      this.engOsc1.connect(this.engFilter);
      this.engOsc2.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.masterGain);
      this.engOsc1.start();
      this.engOsc2.start();

      // Low-range transfer case whine
      this.whineOsc = this.ctx.createOscillator();
      this.whineOsc.type = 'sine';
      this.whineOsc.frequency.value = 260;
      this.whineGain = this.ctx.createGain();
      this.whineGain.gain.value = 0;
      this.whineOsc.connect(this.whineGain);
      this.whineGain.connect(this.masterGain);
      this.whineOsc.start();

      // Filtered white noise buffer for mud squelch / water splash
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      this.mudFilter = this.ctx.createBiquadFilter();
      this.mudFilter.type = 'bandpass';
      this.mudFilter.frequency.value = 480;
      this.mudFilter.Q.value = 1.1;

      this.mudGain = this.ctx.createGain();
      this.mudGain.gain.value = 0;

      noiseSrc.connect(this.mudFilter);
      this.mudFilter.connect(this.mudGain);
      this.mudGain.connect(this.masterGain);
      noiseSrc.start();

      // Winch electric motor whine
      this.winchOsc = this.ctx.createOscillator();
      this.winchOsc.type = 'sawtooth';
      this.winchOsc.frequency.value = 190;
      const wFilt = this.ctx.createBiquadFilter();
      wFilt.type = 'bandpass';
      wFilt.frequency.value = 520;
      this.winchGain = this.ctx.createGain();
      this.winchGain.gain.value = 0;
      this.winchOsc.connect(wFilt);
      wFilt.connect(this.winchGain);
      this.winchGain.connect(this.masterGain);
      this.winchOsc.start();

      this.initialized = true;
    } catch {
      // Audio unavailable
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume * 0.48, this.ctx.currentTime, 0.04);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.48, this.ctx.currentTime, 0.04);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(params: {
    active: boolean;
    rpm: number;
    throttle: number;
    isLowRange: boolean;
    speedMps: number;
    mudSlip: number;
    waterDepth: number;
    winchReeling: boolean;
  }): void {
    if (!this.initialized || !this.ctx || !this.engOsc1 || !this.engOsc2 || !this.engFilter || !this.engGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const normRpm = Math.max(0, Math.min(1, (params.rpm - 800) / 5500));

    if (!params.active) {
      this.engGain.gain.setTargetAtTime(0.03, now, 0.12);
      this.engOsc1.frequency.setTargetAtTime(34, now, 0.1);
      this.engOsc2.frequency.setTargetAtTime(17, now, 0.1);
      this.mudGain?.gain.setTargetAtTime(0, now, 0.08);
      this.whineGain?.gain.setTargetAtTime(0, now, 0.08);
      this.winchGain?.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const baseFreq = 36 + normRpm * 98;
    this.engOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engOsc2.frequency.setTargetAtTime(baseFreq * 0.505, now, 0.04);
    this.engFilter.frequency.setTargetAtTime(160 + normRpm * 580 + params.throttle * 260, now, 0.05);
    this.engGain.gain.setTargetAtTime(0.09 + params.throttle * 0.13 + normRpm * 0.07, now, 0.05);

    if (this.whineOsc && this.whineGain) {
      const targetWhine = params.isLowRange ? Math.min(0.045, Math.abs(params.speedMps) * 0.008) : 0;
      this.whineOsc.frequency.setTargetAtTime(220 + Math.abs(params.speedMps) * 42, now, 0.06);
      this.whineGain.gain.setTargetAtTime(targetWhine, now, 0.06);
    }

    if (this.mudGain && this.mudFilter) {
      const mudLevel = Math.min(0.24, params.mudSlip * 0.18 + (params.waterDepth > 0.05 ? Math.min(0.16, Math.abs(params.speedMps) * 0.035) : 0));
      const freq = params.waterDepth > 0.06 ? 920 : 320 + params.mudSlip * 340;
      this.mudFilter.frequency.setTargetAtTime(freq, now, 0.06);
      this.mudGain.gain.setTargetAtTime(mudLevel, now, 0.06);
    }

    if (this.winchOsc && this.winchGain) {
      this.winchOsc.frequency.setTargetAtTime(params.winchReeling ? 210 + Math.sin(now * 24) * 8 : 170, now, 0.05);
      this.winchGain.gain.setTargetAtTime(params.winchReeling ? 0.075 : 0, now, 0.04);
    }
  }

  public playImpact(strength: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastImpactTime < 0.14) return;
    this.lastImpactTime = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const clamped = Math.min(1, Math.max(0.15, strength));
    osc.frequency.setValueAtTime(95 + clamped * 45, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.16);
    gain.gain.setValueAtTime(0.22 * clamped, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playWinchLatch(attached: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(attached ? 310 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(attached ? 680 : 120, now + 0.09);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playCheckpoint(isFinish: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isFinish ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + (isFinish ? 0.45 : 0.25));
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + (isFinish ? 0.48 : 0.28));
    });
  }

  public dispose(): void {
    try {
      this.engOsc1?.stop();
      this.engOsc2?.stop();
      this.whineOsc?.stop();
      this.winchOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.initialized = false;
  }
}
