import { EnemyType, WeaponId } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private ready(): { ctx: AudioContext; out: AudioNode; noise: AudioBuffer } | null {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return { ctx: this.ctx, out: this.masterGain, noise: this.noiseBuffer };
  }

  private playNoise(
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    gainVal: number,
    delay = 0,
    q = 1
  ): void {
    const r = this.ready();
    if (!r) return;
    const t = r.ctx.currentTime + delay;
    const src = r.ctx.createBufferSource();
    src.buffer = r.noise;

    const filter = r.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);

    const gain = r.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(r.out);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  private playTone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainVal: number,
    delay = 0
  ): void {
    const r = this.ready();
    if (!r) return;
    const t = r.ctx.currentTime + delay;
    const osc = r.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);

    const gain = r.ctx.createGain();
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(gain);
    gain.connect(r.out);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  public playShot(weapon: WeaponId): void {
    this.unlock();
    switch (weapon) {
      case 'pistol':
        this.playTone('triangle', 260, 68, 0.09, 0.42);
        this.playNoise(0.11, 'bandpass', 2400, 750, 0.36, 0, 1.1);
        this.playTone('sine', 950, 420, 0.035, 0.12);
        break;
      case 'shotgun':
        this.playTone('sawtooth', 120, 34, 0.24, 0.58);
        this.playNoise(0.32, 'lowpass', 3200, 280, 0.65, 0, 0.7);
        // Pump action clack
        this.playNoise(0.06, 'bandpass', 1800, 900, 0.22, 0.28, 2.2);
        this.playNoise(0.06, 'bandpass', 2400, 1300, 0.24, 0.38, 2.5);
        break;
      case 'rifle':
        this.playTone('sawtooth', 210, 58, 0.1, 0.38);
        this.playNoise(0.13, 'bandpass', 2800, 600, 0.44, 0, 0.9);
        this.playTone('square', 640, 180, 0.04, 0.12);
        break;
      case 'lmg':
        this.playTone('sawtooth', 148, 42, 0.11, 0.45);
        this.playNoise(0.15, 'lowpass', 2200, 420, 0.5, 0, 0.8);
        this.playTone('triangle', 480, 190, 0.045, 0.16);
        break;
      case 'sniper':
        this.playTone('sawtooth', 310, 36, 0.34, 0.62);
        this.playNoise(0.42, 'highpass', 1200, 220, 0.58, 0, 0.6);
        this.playNoise(0.18, 'lowpass', 900, 140, 0.55, 0.02, 0.8);
        // Bolt cycle
        this.playTone('square', 1100, 720, 0.04, 0.12, 0.38);
        this.playTone('square', 840, 1280, 0.04, 0.12, 0.52);
        break;
    }
  }

  public playReload(weapon: WeaponId): void {
    this.unlock();
    const dur = weapon === 'lmg' ? 0.12 : 0.07;
    this.playNoise(dur, 'bandpass', 1400, 800, 0.2, 0.05, 3);
    this.playTone('square', 420, 280, 0.05, 0.12, 0.05);
    this.playNoise(0.08, 'bandpass', 2200, 1400, 0.24, 0.55, 2.5);
    this.playTone('triangle', 540, 780, 0.06, 0.16, 0.58);
  }

  public playEmptyClick(): void {
    this.unlock();
    this.playTone('square', 920, 480, 0.03, 0.16);
  }

  public playHitMarker(isHeadshot: boolean): void {
    this.unlock();
    if (isHeadshot) {
      this.playTone('sine', 1650, 2200, 0.07, 0.28);
      this.playTone('triangle', 980, 1420, 0.09, 0.22, 0.02);
    } else {
      this.playTone('triangle', 760, 440, 0.045, 0.2);
    }
  }

  public playKillConfirm(): void {
    this.unlock();
    this.playTone('sine', 520, 780, 0.09, 0.2);
    this.playTone('sine', 780, 1040, 0.12, 0.18, 0.05);
  }

  public playEnemyShot(type: EnemyType): void {
    if (type === 'heavy') {
      this.playTone('sawtooth', 160, 62, 0.18, 0.22);
      this.playNoise(0.16, 'lowpass', 1200, 300, 0.18);
    } else {
      this.playTone('square', 420, 140, 0.11, 0.14);
      this.playNoise(0.08, 'bandpass', 1600, 700, 0.12);
    }
  }

  public playEnemyDestroy(): void {
    this.playTone('sawtooth', 180, 40, 0.35, 0.35);
    this.playNoise(0.36, 'lowpass', 1800, 180, 0.38);
  }

  public playPlayerHit(): void {
    this.playTone('sine', 130, 52, 0.14, 0.4);
    this.playNoise(0.12, 'lowpass', 900, 240, 0.28);
  }

  public playPickup(kind: 'health' | 'armor' | 'ammo'): void {
    if (kind === 'health') {
      this.playTone('sine', 440, 660, 0.1, 0.22);
      this.playTone('sine', 660, 880, 0.14, 0.22, 0.07);
    } else if (kind === 'armor') {
      this.playTone('triangle', 360, 540, 0.1, 0.22);
      this.playTone('triangle', 540, 760, 0.14, 0.22, 0.07);
    } else {
      this.playNoise(0.06, 'bandpass', 2200, 1400, 0.18, 0, 2);
      this.playTone('square', 520, 780, 0.08, 0.16, 0.04);
    }
  }

  public playWaveBanner(): void {
    this.playTone('triangle', 330, 440, 0.16, 0.22);
    this.playTone('triangle', 440, 660, 0.24, 0.24, 0.12);
  }

  public playWeaponUnlock(): void {
    this.playTone('sine', 523.25, 659.25, 0.14, 0.24);
    this.playTone('sine', 659.25, 783.99, 0.14, 0.24, 0.11);
    this.playTone('sine', 783.99, 1046.5, 0.28, 0.26, 0.22);
  }

  public playJump(): void {
    this.playTone('sine', 140, 230, 0.09, 0.12);
  }

  public playSwitch(): void {
    this.playNoise(0.045, 'bandpass', 2400, 1400, 0.14, 0, 2);
  }

  public playGrenadePin(): void {
    this.unlock();
    this.playTone('triangle', 1420, 2100, 0.045, 0.18);
    this.playNoise(0.055, 'bandpass', 2800, 1600, 0.16, 0.03, 2.2);
  }

  public playGrenadeBounce(intensity = 0.7): void {
    const g = Math.max(0.04, Math.min(0.24, 0.22 * intensity));
    this.playTone('triangle', 680, 310, 0.05, g);
    this.playNoise(0.035, 'bandpass', 1800, 900, g * 0.7, 0, 2.8);
  }

  public playGrenadeExplosion(distFactor = 1): void {
    this.unlock();
    const scale = Math.max(0.18, Math.min(1.1, distFactor));
    this.playTone('sine', 98, 22, 0.58, 0.85 * scale);
    this.playTone('sawtooth', 145, 28, 0.38, 0.5 * scale);
    this.playNoise(0.88, 'lowpass', 2600, 110, 0.88 * scale, 0, 0.65);
    this.playNoise(0.2, 'bandpass', 3200, 820, 0.44 * scale, 0.01, 1.1);
  }
}
