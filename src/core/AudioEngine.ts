export type BugleCall = 'charge' | 'assemble' | 'victory' | 'retreat';
export type ImpactKind = 'water' | 'wood' | 'iron_ricochet' | 'polvorin' | 'dirt';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambienceStopFn: (() => void) | null = null;
  private muted = false;
  private volume = 0.72;

  public unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.buildNoiseBuffer(this.ctx, 2.5);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  private buildNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private distGain(distance: number, refDist: number): number {
    return Math.min(1.0, refDist / Math.max(refDist, distance));
  }

  public playRifleShot(distance = 0, isComblain = true): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const atten = this.distGain(distance, 18);
    if (atten < 0.03) return;

    // 1. Sharp crack
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = isComblain ? 1800 : 1550;
    hp.Q.value = 0.8;
    const gCrack = this.ctx.createGain();
    gCrack.gain.setValueAtTime(0.65 * atten, now);
    gCrack.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    crack.connect(hp).connect(gCrack).connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.18);

    // 2. Black-powder body + cliff echo tail
    const boom = this.ctx.createBufferSource();
    boom.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.48);
    const gBoom = this.ctx.createGain();
    gBoom.gain.setValueAtTime(0.5 * atten, now);
    gBoom.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    boom.connect(lp).connect(gBoom).connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.7);
  }

  public playReloadClick(step: 'open' | 'insert' | 'close'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const freq = step === 'open' ? 740 : step === 'insert' ? 1120 : 520;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playBayonetWhoosh(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(1200, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bp).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.24);
  }

  public playCannonBoom(caliber: 'light' | 'medium' | 'heavy300', distance = 0): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const ref = caliber === 'heavy300' ? 140 : 80;
    const atten = this.distGain(distance, ref);
    if (atten < 0.03) return;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(caliber === 'heavy300' ? 78 : 105, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.65);
    const gSub = this.ctx.createGain();
    gSub.gain.setValueAtTime((caliber === 'heavy300' ? 0.85 : 0.6) * atten, now);
    gSub.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    sub.connect(gSub).connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.75);

    const blast = this.ctx.createBufferSource();
    blast.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    lp.frequency.exponentialRampToValueAtTime(110, now + 1.5);
    const gBlast = this.ctx.createGain();
    gBlast.gain.setValueAtTime(0.75 * atten, now);
    gBlast.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    blast.connect(lp).connect(gBlast).connect(this.masterGain);
    blast.start(now);
    blast.stop(now + 1.7);
  }

  public playExplosion(kind: ImpactKind, distance = 0): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const atten = this.distGain(distance, kind === 'polvorin' ? 110 : 75);
    if (atten < 0.02) return;

    if (kind === 'iron_ricochet') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.35);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 5.0;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.45 * atten, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
      osc.connect(bp).connect(g).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.4);
      return;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = kind === 'water' ? 'bandpass' : 'lowpass';
    filt.frequency.setValueAtTime(kind === 'water' ? 900 : kind === 'polvorin' ? 680 : 1200, now);
    filt.frequency.exponentialRampToValueAtTime(kind === 'water' ? 280 : 90, now + 1.2);
    const g = this.ctx.createGain();
    const dur = kind === 'polvorin' ? 1.85 : kind === 'water' ? 0.9 : 1.05;
    g.gain.setValueAtTime((kind === 'polvorin' ? 0.95 : 0.65) * atten, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filt).connect(g).connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  public playBugleCall(call: BugleCall): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const seq: Record<BugleCall, [number, number, number][]> = {
      charge: [
        [523.25, 0.0, 0.14],
        [659.25, 0.15, 0.14],
        [783.99, 0.30, 0.16],
        [1046.5, 0.48, 0.38],
        [783.99, 0.88, 0.14],
        [1046.5, 1.04, 0.55],
      ],
      assemble: [
        [523.25, 0.0, 0.18],
        [659.25, 0.20, 0.18],
        [523.25, 0.40, 0.18],
        [783.99, 0.60, 0.45],
      ],
      victory: [
        [523.25, 0.0, 0.16],
        [659.25, 0.18, 0.16],
        [783.99, 0.36, 0.22],
        [1046.5, 0.60, 0.22],
        [783.99, 0.84, 0.16],
        [1046.5, 1.02, 0.72],
      ],
      retreat: [
        [783.99, 0.0, 0.24],
        [659.25, 0.26, 0.24],
        [523.25, 0.52, 0.55],
      ],
    };

    for (const [freq, offset, dur] of seq[call]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + offset);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 2100;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(0.14, now + offset + 0.03);
      g.gain.setValueAtTime(0.12, now + offset + dur * 0.75);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(filt).connect(g).connect(this.masterGain);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    }
  }

  public startAmbience(mode: 'ocean' | 'arica_wind'): void {
    this.stopAmbience();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = mode === 'ocean' ? 320 : 460;

    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = mode === 'ocean' ? 0.16 : 0.09;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = mode === 'ocean' ? 140 : 190;
    lfo.connect(lfoGain).connect(filt.frequency);

    const g = this.ctx.createGain();
    g.gain.value = mode === 'ocean' ? 0.12 : 0.08;

    src.connect(filt).connect(g).connect(this.masterGain);
    src.start();
    lfo.start();

    this.ambienceStopFn = () => {
      try {
        src.stop();
        lfo.stop();
        src.disconnect();
        lfo.disconnect();
      } catch {
        // already stopped
      }
    };
  }

  public stopAmbience(): void {
    if (this.ambienceStopFn) {
      this.ambienceStopFn();
      this.ambienceStopFn = null;
    }
  }

  public dispose(): void {
    this.stopAmbience();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
