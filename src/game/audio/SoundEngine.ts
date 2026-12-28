import { MaterialSurface, WeaponClass } from '../types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private stormNode: AudioBufferSourceNode | null = null;
  private stormGain: GainNode | null = null;
  private masterVolume = 0.72;
  private sfxVolume = 0.85;
  private voiceEnabled = true;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.masterGain.gain.value = this.masterVolume;
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.createNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Audio unavailable
    }
  }

  public setVolumes(master: number, sfx: number, voiceCallouts: boolean): void {
    this.masterVolume = Math.max(0, Math.min(1, master));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    this.voiceEnabled = voiceCallouts;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.03);
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public playGunshot(
    weaponClass: WeaponClass,
    suppressed: boolean,
    indoor: boolean,
    distanceFactor = 1.0
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.05, Math.min(1, distanceFactor));
    const jitter = 0.94 + Math.random() * 0.12;

    // 1. Sub punch oscillator
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    const baseFreq =
      weaponClass === 'SG'
        ? 110
        : weaponClass === 'SR'
          ? 125
          : weaponClass === 'LMG'
            ? 145
            : weaponClass === 'SMG'
              ? 195
              : weaponClass === 'PISTOL'
                ? 210
                : 155;
    osc.type = suppressed ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(baseFreq * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (weaponClass === 'SR' ? 0.18 : 0.09));
    oscGain.gain.setValueAtTime((suppressed ? 0.22 : weaponClass === 'SG' || weaponClass === 'SR' ? 0.58 : 0.4) * vol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (weaponClass === 'SR' ? 0.22 : 0.11));
    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);

    // 2. Filtered noise crack
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = suppressed ? 'lowpass' : 'bandpass';
    filter.frequency.value = suppressed
      ? 950 * jitter
      : (weaponClass === 'SG' ? 1100 : weaponClass === 'SMG' ? 2300 : 1700) * jitter;
    filter.Q.value = suppressed ? 1.2 : 0.7;

    const nGain = this.ctx.createGain();
    const tailDur = suppressed ? 0.08 : weaponClass === 'SR' ? 0.34 : weaponClass === 'SG' ? 0.28 : indoor ? 0.22 : 0.14;
    nGain.gain.setValueAtTime((suppressed ? 0.18 : weaponClass === 'SG' ? 0.55 : 0.38) * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + tailDur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + tailDur + 0.02);

    // 3. Indoor slapback tail
    if (indoor && !suppressed && distanceFactor > 0.35) {
      const slap = this.ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const sFilter = this.ctx.createBiquadFilter();
      sFilter.type = 'lowpass';
      sFilter.frequency.value = 680;
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.001, now + 0.05);
      sGain.gain.linearRampToValueAtTime(0.11 * vol, now + 0.07);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      slap.connect(sFilter);
      sFilter.connect(sGain);
      sGain.connect(this.sfxGain);
      slap.start(now + 0.05);
      slap.stop(now + 0.34);
    }
  }

  public playHitmarker(kind: 'hit' | 'kill' | 'headshot' | 'armor'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (kind === 'headshot') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1680, now);
      osc.frequency.exponentialRampToValueAtTime(2420, now + 0.045);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (kind === 'kill') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
      gain.gain.setValueAtTime(0.26, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.12);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(kind === 'armor' ? 680 : 1240, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.032);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.045);
    }
  }

  public playReloadClick(stage: 'out' | 'in' | 'bolt'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    if (stage === 'out') {
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.06);
    } else if (stage === 'in') {
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.05);
    } else {
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.08);
    }
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playFootstep(surface: MaterialSurface, sprinting: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value =
      surface === 'metal' ? 1400 : surface === 'wood' ? 520 : surface === 'tile' ? 920 : 380;
    filter.Q.value = surface === 'metal' ? 3.2 : 1.1;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(sprinting ? 0.095 : 0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.07);
  }

  public playExplosion(distanceFactor = 1.0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.1, Math.min(1, distanceFactor));

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.75 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    noise.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 1.1);

    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(88, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    bg.gain.setValueAtTime(0.65 * vol, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    boom.connect(bg);
    bg.connect(this.sfxGain);
    boom.start(now);
    boom.stop(now + 0.62);
  }

  public playGlassShatter(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    noise.connect(hp);
    hp.connect(g);
    g.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 0.3);
  }

  public playStaticSurgeThunder(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(140, now + 1.4);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    noise.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + 1.55);
    this.startStormBed();
  }

  public startStormBed(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.stormNode) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 240;
    const g = this.ctx.createGain();
    g.gain.value = 0.0;
    g.gain.linearRampToValueAtTime(0.11, this.ctx.currentTime + 1.2);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    src.start();
    this.stormNode = src;
    this.stormGain = g;
  }

  public stopStormBed(): void {
    if (this.stormNode && this.stormGain && this.ctx) {
      this.stormGain.gain.linearRampToValueAtTime(0.001, this.ctx.currentTime + 0.5);
      const node = this.stormNode;
      setTimeout(() => {
        try {
          node.stop();
          node.disconnect();
        } catch {
          // Already stopped
        }
      }, 600);
      this.stormNode = null;
      this.stormGain = null;
    }
  }

  public playUiCue(kind: 'hover' | 'confirm' | 'streak'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = kind === 'streak' ? 'sawtooth' : 'sine';
    if (kind === 'hover') {
      osc.frequency.setValueAtTime(820, now);
      g.gain.setValueAtTime(0.035, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    } else if (kind === 'confirm') {
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.06);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(780, now + 0.08);
      osc.frequency.setValueAtTime(1040, now + 0.16);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    }
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public speakCallout(text: string): void {
    if (!this.voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.15;
      utter.pitch = 0.85;
      utter.volume = Math.min(1, this.masterVolume * 0.65);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {
      // Speech blocked in sandbox
    }
  }

  public dispose(): void {
    this.stopStormBed();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
