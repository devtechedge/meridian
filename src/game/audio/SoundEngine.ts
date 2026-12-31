import { MaterialSurface, Vec3, WeaponClass } from '../types';
import {
  VoicePoolLimiter,
  computeAmbientDuckFactor,
  sanitizeMixerVolumes,
} from './audioMixer';
import type { OcclusionResult } from './occlusion';
import {
  playBlastTinnitusShelf,
  playRadioChatterBurst,
  playSupersonicBulletCrack,
} from './RadioChatterSynth';
import { TacticalEventAudio } from './TacticalEventAudio';

/**
 * Spatial procedural Web Audio synthesizer with:
 * - Separate master, SFX, ambient, UI, and voice gain buses behind a DynamicsCompressorNode limiter
 * - Asynchronous dual procedural stereo convolution reverbs (interior slapback / exterior port canyon)
 * - True HRTF 3D spatialization + distance air-absorption low-pass filters with automatic node cleanup
 * - Euclidean speed-of-sound delayed explosions & post-blast concussion ducking + tinnitus ring
 * - Supersonic bullet whiz Doppler crack, staggered brass casing bounce foley, cloth rustle,
 *   radio squelch bursts, metallic armor hitmarker, surface-matched footsteps, and queued callouts.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private concussionLP: BiquadFilterNode | null = null;
  private interiorReverb: ConvolverNode | null = null;
  private exteriorReverb: ConvolverNode | null = null;
  private interiorWetGain: GainNode | null = null;
  private exteriorWetGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private stormNode: AudioBufferSourceNode | null = null;
  private stormGain: GainNode | null = null;
  private stormStopTimer: ReturnType<typeof setTimeout> | null = null;
  private mapAmbientNode: AudioBufferSourceNode | null = null;
  private mapAmbientFilter: BiquadFilterNode | null = null;
  private mapAmbientGain: GainNode | null = null;
  private mapAmbientLfo: OscillatorNode | null = null;
  private mapAmbientLfoGain: GainNode | null = null;
  private reverbInitTimers: Array<ReturnType<typeof setTimeout>> = [];
  private tinnitusOsc: OscillatorNode | null = null;
  private tinnitusGain: GainNode | null = null;

  private masterVolume = 0.72;
  private sfxVolume = 0.85;
  private ambientVolume = 0.6;
  private uiVolume = 0.75;
  private voiceVolume = 0.85;
  private ambientDuckFactor = 1.0;
  private voiceEnabled = true;
  private voicePool = new VoicePoolLimiter(26);
  private eventAudio = new TacticalEventAudio();
  private heartAccum = 0;
  private concussionTimer = 0;
  private listenerPos: Vec3 = { x: 0, y: 1.6, z: 0 };
  private calloutQueue: Array<{ text: string; faction: 'helio' | 'brine' }> = [];
  private speakingCallout = false;
  private lastCalloutAtMs = 0;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.ambientGain = this.ctx.createGain();
        this.uiGain = this.ctx.createGain();
        this.voiceGain = this.ctx.createGain();

        this.concussionLP = this.ctx.createBiquadFilter();
        this.concussionLP.type = 'lowpass';
        this.concussionLP.frequency.value = 19500;
        this.concussionLP.Q.value = 0.65;

        // Dynamics limiter prevents clipping during stacked explosions and sustained gunfire
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -10;
        this.compressor.knee.value = 14;
        this.compressor.ratio.value = 8;
        this.compressor.attack.value = 0.004;
        this.compressor.release.value = 0.14;

        this.masterGain.gain.value = this.masterVolume;
        this.sfxGain.gain.value = this.sfxVolume;
        this.ambientGain.gain.value = this.ambientVolume;
        this.uiGain.gain.value = this.uiVolume;
        this.voiceGain.gain.value = this.voiceVolume;

        this.interiorWetGain = this.ctx.createGain();
        this.interiorWetGain.gain.value = 0.08;
        this.exteriorWetGain = this.ctx.createGain();
        this.exteriorWetGain.gain.value = 0.22;

        // Dry buses
        this.sfxGain.connect(this.concussionLP);
        this.ambientGain.connect(this.concussionLP);
        this.voiceGain.connect(this.masterGain);
        this.uiGain.connect(this.masterGain);

        this.interiorWetGain.connect(this.concussionLP);
        this.exteriorWetGain.connect(this.concussionLP);

        this.concussionLP.connect(this.compressor);
        this.compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this.createNoiseBuffer();

        // Defer impulse-response synthesis across ticks to eliminate first-click main-thread stutter
        const ctxRef = this.ctx;
        this.reverbInitTimers.push(
          setTimeout(() => {
            if (!this.ctx || this.ctx !== ctxRef || !this.sfxGain || !this.interiorWetGain) return;
            const irNode = ctxRef.createConvolver();
            irNode.buffer = this.buildImpulseResponse(0.42, 3.8, true);
            this.sfxGain.connect(irNode);
            irNode.connect(this.interiorWetGain);
            this.interiorReverb = irNode;
          }, 0)
        );
        this.reverbInitTimers.push(
          setTimeout(() => {
            if (!this.ctx || this.ctx !== ctxRef || !this.sfxGain || !this.exteriorWetGain) return;
            const erNode = ctxRef.createConvolver();
            erNode.buffer = this.buildImpulseResponse(1.18, 2.7, false);
            this.sfxGain.connect(erNode);
            erNode.connect(this.exteriorWetGain);
            this.exteriorReverb = erNode;
          }, 25)
        );

        // Persistent silent tinnitus ring node modulated on close blasts
        this.tinnitusOsc = this.ctx.createOscillator();
        this.tinnitusOsc.type = 'sine';
        this.tinnitusOsc.frequency.value = 4680;
        this.tinnitusGain = this.ctx.createGain();
        this.tinnitusGain.gain.value = 0;
        this.tinnitusOsc.connect(this.tinnitusGain);
        this.tinnitusGain.connect(this.masterGain);
        this.tinnitusOsc.start();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Audio unavailable
    }
  }

  public setVolumes(
    master: number,
    sfx: number,
    voiceCallouts: boolean,
    ambient = this.ambientVolume,
    ui = this.uiVolume,
    voice = this.voiceVolume
  ): void {
    const clean = sanitizeMixerVolumes({ master, sfx, ambient, ui, voice });
    this.masterVolume = clean.master;
    this.sfxVolume = clean.sfx;
    this.ambientVolume = clean.ambient;
    this.uiVolume = clean.ui;
    this.voiceVolume = clean.voice;
    this.voiceEnabled = voiceCallouts;

    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(this.masterVolume, now, 0.03);
    this.sfxGain?.gain.setTargetAtTime(this.sfxVolume, now, 0.03);
    this.ambientGain?.gain.setTargetAtTime(this.ambientVolume * this.ambientDuckFactor, now, 0.05);
    this.uiGain?.gain.setTargetAtTime(this.uiVolume, now, 0.03);
    this.voiceGain?.gain.setTargetAtTime(this.voiceVolume, now, 0.03);
    if (this.stormGain) {
      this.stormGain.gain.setTargetAtTime(
        this.ambientVolume > 0.01 ? 0.11 * this.ambientDuckFactor : 0,
        now,
        0.08
      );
    }
  }

  public setCombatIntensity(intensity01: number): void {
    const nextDuck = computeAmbientDuckFactor(intensity01);
    if (Math.abs(nextDuck - this.ambientDuckFactor) < 0.02) return;
    this.ambientDuckFactor = nextDuck;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.ambientGain?.gain.setTargetAtTime(this.ambientVolume * nextDuck, now, 0.18);
    if (this.stormGain) {
      this.stormGain.gain.setTargetAtTime(this.ambientVolume > 0.01 ? 0.11 * nextDuck : 0, now, 0.18);
    }
  }

  private autoDisconnect(
    source: AudioScheduledSourceNode,
    nodes: AudioNode[],
    releaseVoice = false
  ): void {
    source.onended = () => {
      if (releaseVoice) this.voicePool.release();
      for (let i = 0; i < nodes.length; i++) {
        try {
          nodes[i].disconnect();
        } catch {
          // Node already disconnected
        }
      }
      try {
        source.disconnect();
      } catch {
        // Ignore
      }
    };
  }

  public playThunder(intensity = 0.8, pan = 0): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    if (this.ambientVolume <= 0.01) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.1, Math.min(1, intensity)) * 0.55;
    let outNode: AudioNode = this.ambientGain;
    let panner: StereoPannerNode | null = null;
    if (typeof this.ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      panner.connect(this.ambientGain);
      outNode = panner;
    }

    // Initial high-energy crack routed via ambientGain -> concussionLP
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(920, now);
    hp.frequency.exponentialRampToValueAtTime(140, now + 0.55);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(vol * 0.65, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    crack.connect(hp);
    hp.connect(cg);
    cg.connect(outNode);
    this.autoDisconnect(crack, [hp, cg]);
    crack.start(now);
    crack.stop(now + 0.7);

    // Distant sub-bass rolling tail
    const rumble = this.ctx.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(185, now);
    lp.frequency.exponentialRampToValueAtTime(52, now + 2.6);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.001, now);
    rg.gain.linearRampToValueAtTime(vol * 0.9, now + 0.14);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 2.9);
    rumble.connect(lp);
    lp.connect(rg);
    rg.connect(outNode);
    this.autoDisconnect(rumble, panner ? [lp, rg, panner] : [lp, rg]);
    rumble.start(now);
    rumble.stop(now + 3.0);
  }

  private buildImpulseResponse(durationSec: number, decay: number, indoor: boolean): AudioBuffer {
    const ctx = this.ctx!;
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * durationSec);
    const ir = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        let sample = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
        if (indoor && (i === Math.floor(sr * 0.018) || i === Math.floor(sr * 0.036))) {
          sample += ch === 0 ? 0.45 : -0.35;
        } else if (!indoor && i === Math.floor(sr * 0.14)) {
          sample += 0.25;
        }
        data[i] = sample;
      }
    }
    return ir;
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

  public updateListener(pos: Vec3, forward: Vec3, up: Vec3 = { x: 0, y: 1, z: 0 }): void {
    this.listenerPos.x = pos.x;
    this.listenerPos.y = pos.y;
    this.listenerPos.z = pos.z;
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = up.x;
      l.upY.value = up.y;
      l.upZ.value = up.z;
    } else if (typeof l.setPosition === 'function') {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  public setEnvironmentBlend(indoor: boolean): void {
    if (!this.ctx || !this.interiorWetGain || !this.exteriorWetGain) return;
    const now = this.ctx.currentTime;
    this.interiorWetGain.gain.setTargetAtTime(indoor ? 0.34 : 0.05, now, 0.2);
    this.exteriorWetGain.gain.setTargetAtTime(indoor ? 0.06 : 0.24, now, 0.2);
  }

  private makePanner(worldPos?: Vec3): { node: AudioNode; panner: PannerNode | null } | null {
    if (!this.ctx || !this.sfxGain) return null;
    if (!worldPos) return { node: this.sfxGain, panner: null };
    try {
      const p = this.ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 4.5;
      p.maxDistance = 85;
      p.rolloffFactor = 1.15;
      p.positionX.value = worldPos.x;
      p.positionY.value = worldPos.y;
      p.positionZ.value = worldPos.z;
      p.connect(this.sfxGain);
      return { node: p, panner: p };
    } catch {
      return { node: this.sfxGain, panner: null };
    }
  }

  public triggerConcussion(intensity = 0.75): void {
    if (!this.ctx || !this.concussionLP || !this.tinnitusGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const amt = Math.max(0.2, Math.min(1, intensity));
    this.concussionTimer = Math.max(this.concussionTimer, 2.2 * amt);
    this.concussionLP.frequency.cancelScheduledValues(now);
    this.concussionLP.frequency.setValueAtTime(340, now);
    this.concussionLP.frequency.exponentialRampToValueAtTime(19500, now + 2.8 * amt);
    this.tinnitusGain.gain.cancelScheduledValues(now);
    this.tinnitusGain.gain.setValueAtTime(0.08 * amt, now);
    this.tinnitusGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.9 * amt);
  }

  public updateStress(dt: number, lowHpRatio: number, holdingBreath: boolean): void {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    if (this.concussionTimer > 0) this.concussionTimer = Math.max(0, this.concussionTimer - dt);
    // Subtle ambient bed ducking when health drops below ~40% (lowHpRatio > 0.25)
    if (this.ambientGain) {
      const lowHpDuck = lowHpRatio > 0.2 ? Math.max(0.45, 1 - lowHpRatio * 0.55) : 1.0;
      const targetAmbient = this.ambientVolume * this.ambientDuckFactor * lowHpDuck;
      this.ambientGain.gain.setTargetAtTime(targetAmbient, this.ctx.currentTime, 0.14);
    }
    const stress = Math.max(lowHpRatio, holdingBreath ? 0.35 : 0);
    if (stress < 0.25) {
      this.heartAccum = 0;
      return;
    }
    const interval = Math.max(0.46, 0.92 - stress * 0.42);
    this.heartAccum += dt;
    if (this.heartAccum >= interval) {
      this.heartAccum = 0;
      const now = this.ctx.currentTime;
      for (const offset of [0, 0.17]) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(offset === 0 ? 58 : 49, now + offset);
        osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.14);
        const peak = (offset === 0 ? 0.18 : 0.12) * stress;
        g.gain.setValueAtTime(peak, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
        osc.connect(g);
        g.connect(this.masterGain);
        this.autoDisconnect(osc, [g]);
        osc.start(now + offset);
        osc.stop(now + offset + 0.18);
      }
    }
  }

  public playGunshot(
    weaponClass: WeaponClass,
    suppressed: boolean,
    indoor: boolean,
    distanceFactor = 1.0,
    worldPos?: Vec3,
    occlusion?: OcclusionResult
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    // Always let first-person shots play; voice-limit distant AI shots
    const mustPlay = distanceFactor >= 0.9;
    const acquiredVoice = this.voicePool.tryAcquire();
    if (!mustPlay && !acquiredVoice) return;
    const now = this.ctx.currentTime;
    const occGain = occlusion ? occlusion.gainScale : 1.0;
    const vol = Math.max(0.05, Math.min(1, distanceFactor * occGain));
    const jitter = 0.93 + Math.random() * 0.14;
    const panWrap = this.makePanner(worldPos);
    const dest = panWrap?.node ?? this.sfxGain;

    // Distance air-absorption low-pass combined with ray-vs-AABB cover occlusion
    const airLP = this.ctx.createBiquadFilter();
    airLP.type = 'lowpass';
    const distCutoff = 1800 + Math.max(0.05, Math.min(1, distanceFactor)) * 16500;
    airLP.frequency.value = occlusion ? Math.min(distCutoff, occlusion.lowPassHz) : distCutoff;
    airLP.connect(dest);

    const cleanupNodes: AudioNode[] = panWrap?.panner ? [airLP, panWrap.panner] : [airLP];

    // 1. Sub punch + mechanical chamber thump
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    const baseFreq =
      weaponClass === 'SG'
        ? 105
        : weaponClass === 'SR'
          ? 122
          : weaponClass === 'LMG'
            ? 142
            : weaponClass === 'SMG'
              ? 198
              : weaponClass === 'PISTOL'
                ? 216
                : 158;
    osc.type = suppressed ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(baseFreq * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + (weaponClass === 'SR' ? 0.19 : 0.095));
    oscGain.gain.setValueAtTime(
      (suppressed ? 0.24 : weaponClass === 'SG' || weaponClass === 'SR' ? 0.6 : 0.42) * vol,
      now
    );
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (weaponClass === 'SR' ? 0.23 : 0.12));
    osc.connect(oscGain);
    oscGain.connect(airLP);
    this.autoDisconnect(osc, [oscGain]);
    osc.start(now);
    osc.stop(now + 0.25);

    // 2. Filtered noise supersonic muzzle crack
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = suppressed ? 'lowpass' : 'bandpass';
    filter.frequency.value = suppressed
      ? 920 * jitter
      : (weaponClass === 'SG' ? 1050 : weaponClass === 'SMG' ? 2380 : 1750) * jitter;
    filter.Q.value = suppressed ? 1.2 : 0.68;

    const nGain = this.ctx.createGain();
    const tailDur = suppressed
      ? 0.085
      : weaponClass === 'SR'
        ? 0.36
        : weaponClass === 'SG'
          ? 0.29
          : indoor
            ? 0.22
            : 0.14;
    nGain.gain.setValueAtTime((suppressed ? 0.18 : weaponClass === 'SG' ? 0.56 : 0.4) * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + tailDur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(airLP);

    const hasSlap = indoor && !suppressed && distanceFactor > 0.3;
    const noiseEndsAfterSlap = !hasSlap || tailDur + 0.02 >= 0.36;
    this.autoDisconnect(
      noise,
      noiseEndsAfterSlap ? [filter, nGain, ...cleanupNodes] : [filter, nGain],
      acquiredVoice
    );
    noise.start(now);
    noise.stop(now + tailDur + 0.02);

    // 3. Crisp mechanical bolt carrier clack on first-person shots
    if (distanceFactor > 0.9) {
      const bolt = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bolt.type = 'square';
      bolt.frequency.setValueAtTime(980 * jitter, now + 0.032);
      bolt.frequency.exponentialRampToValueAtTime(420, now + 0.056);
      bGain.gain.setValueAtTime(0.045, now + 0.032);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      bolt.connect(bGain);
      bGain.connect(this.sfxGain);
      this.autoDisconnect(bolt, [bGain]);
      bolt.start(now + 0.032);
      bolt.stop(now + 0.065);
    }

    // 4. Indoor concrete slapback tail
    if (hasSlap) {
      const slap = this.ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const sFilter = this.ctx.createBiquadFilter();
      sFilter.type = 'lowpass';
      sFilter.frequency.value = 640;
      const sGain = this.ctx.createGain();
      sGain.gain.setValueAtTime(0.001, now + 0.048);
      sGain.gain.linearRampToValueAtTime(0.12 * vol, now + 0.07);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      slap.connect(sFilter);
      sFilter.connect(sGain);
      sGain.connect(airLP);
      this.autoDisconnect(slap, noiseEndsAfterSlap ? [sFilter, sGain] : [sFilter, sGain, ...cleanupNodes]);
      slap.start(now + 0.048);
      slap.stop(now + 0.36);
    }
  }

  public playBulletWhiz(proximity = 0.7, worldPos?: Vec3): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    if (!this.voicePool.tryAcquire()) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.15, Math.min(1, proximity));
    const panWrap = this.makePanner(worldPos);
    const dest = panWrap?.node ?? this.sfxGain;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(4200, now);
    bp.frequency.exponentialRampToValueAtTime(680, now + 0.14);
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24 * vol, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    noise.connect(bp);
    bp.connect(g);
    g.connect(dest);
    this.autoDisconnect(noise, panWrap?.panner ? [bp, g, panWrap.panner] : [bp, g], true);
    noise.start(now);
    noise.stop(now + 0.16);
  }

  public playCasingClink(surface: MaterialSurface = 'concrete', delaySec = 0.42): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!this.voicePool.tryAcquire()) return;
    const now = this.ctx.currentTime + delaySec;
    const baseFreq = surface === 'metal' ? 4200 : surface === 'wood' ? 1900 : 3100;
    for (let bounce = 0; bounce < 2; bounce++) {
      const t = now + bounce * 0.11;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * (0.94 + Math.random() * 0.14) * (bounce === 0 ? 1 : 0.92), t);
      g.gain.setValueAtTime(bounce === 0 ? 0.045 : 0.022, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
      osc.connect(g);
      g.connect(this.sfxGain);
      this.autoDisconnect(osc, [g], bounce === 1);
      osc.start(t);
      osc.stop(t + 0.048);
    }
  }

  public playClothRustle(strength = 0.04): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    bp.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    n.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    this.autoDisconnect(n, [bp, g]);
    n.start(now);
    n.stop(now + 0.13);
  }

  public playSlideScrape(surface: MaterialSurface = 'concrete'): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(surface === 'metal' ? 1650 : 780, now);
    bp.frequency.exponentialRampToValueAtTime(surface === 'metal' ? 920 : 320, now + 0.36);
    bp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    n.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    this.autoDisconnect(n, [bp, g]);
    n.start(now);
    n.stop(now + 0.4);
  }

  public playAdsRustle(): void {
    this.playClothRustle(0.028);
  }

  public playHitmarker(kind: 'hit' | 'kill' | 'headshot' | 'armor'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (kind === 'headshot') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1680, now);
      osc.frequency.exponentialRampToValueAtTime(2420, now + 0.045);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      this.autoDisconnect(osc, [gain]);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (kind === 'kill') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.09);
      gain.gain.setValueAtTime(0.26, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      this.autoDisconnect(osc, [gain]);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === 'armor') {
      // Distinct metallic ceramic/plate ping (dual detuned partials)
      for (const freq of [1180, 1745]) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.07);
        gain.gain.setValueAtTime(freq === 1180 ? 0.13 : 0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.078);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        this.autoDisconnect(osc, [gain]);
        osc.start(now);
        osc.stop(now + 0.085);
      }
    } else {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1240, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.032);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      this.autoDisconnect(osc, [gain]);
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
    this.autoDisconnect(osc, [gain]);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playWeaponReloadStage(weaponClass: WeaponClass, stage: 'out' | 'in' | 'bolt'): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const isHeavy = weaponClass === 'LMG' || weaponClass === 'SR';
    const isShotgun = weaponClass === 'SG';
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = stage === 'bolt' && (isHeavy || isShotgun) ? 'sawtooth' : 'triangle';

    if (stage === 'out') {
      const f0 = weaponClass === 'SMG' || weaponClass === 'PISTOL' ? 540 : isHeavy ? 290 : 420;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.42, now + (isHeavy ? 0.11 : 0.065));
      gain.gain.setValueAtTime(isHeavy ? 0.19 : 0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.12 : 0.08));
      osc.connect(gain);
      gain.connect(this.sfxGain);
      this.autoDisconnect(osc, [gain]);
      osc.start(now);
      osc.stop(now + 0.14);
      return;
    }

    if (stage === 'in') {
      const f0 = weaponClass === 'LMG' ? 210 : isShotgun ? 340 : 280;
      const f1 = weaponClass === 'SMG' || weaponClass === 'PISTOL' ? 840 : isHeavy ? 520 : 640;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.06);
      gain.gain.setValueAtTime(isHeavy ? 0.2 : 0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      this.autoDisconnect(osc, [gain]);
      osc.start(now);
      osc.stop(now + 0.12);
      return;
    }

    // Bolt / rack / pump / belt latch stage
    const rackStart = isShotgun ? 580 : weaponClass === 'SR' ? 860 : weaponClass === 'LMG' ? 420 : 760;
    const rackEnd = isShotgun ? 210 : weaponClass === 'SR' ? 280 : 320;
    osc.frequency.setValueAtTime(rackStart, now);
    osc.frequency.exponentialRampToValueAtTime(rackEnd, now + (isShotgun ? 0.12 : 0.09));
    gain.gain.setValueAtTime(isShotgun || isHeavy ? 0.2 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isShotgun ? 0.14 : 0.1));
    osc.connect(gain);
    gain.connect(this.sfxGain);
    this.autoDisconnect(osc, [gain]);
    osc.start(now);
    osc.stop(now + 0.15);

    if ((isShotgun || weaponClass === 'SR') && this.noiseBuffer) {
      const scrape = this.ctx.createBufferSource();
      scrape.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isShotgun ? 1850 : 2600, now);
      bp.Q.value = 2.6;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.09, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      scrape.connect(bp);
      bp.connect(sg);
      sg.connect(this.sfxGain);
      this.autoDisconnect(scrape, [bp, sg]);
      scrape.start(now);
      scrape.stop(now + 0.1);
    }
  }

  public playFootstep(
    surface: MaterialSurface,
    sprinting: boolean,
    wet = false,
    worldPos?: Vec3,
    occlusion?: OcclusionResult
  ): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const isRemote = Boolean(worldPos);
    const acquiredVoice = isRemote ? this.voicePool.tryAcquire() : false;
    if (isRemote && !acquiredVoice) return;
    const now = this.ctx.currentTime;
    const panWrap = this.makePanner(worldPos);
    const dest = panWrap?.node ?? this.sfxGain;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = wet
      ? 1850
      : surface === 'glass'
        ? 2900
        : surface === 'asphalt'
          ? 640
          : surface === 'metal'
            ? 1420
            : surface === 'wood'
              ? 520
              : surface === 'tile'
                ? 920
                : 390;
    filter.frequency.value = occlusion ? Math.min(baseFreq, occlusion.lowPassHz * 0.85) : baseFreq;
    filter.Q.value = wet ? 1.8 : surface === 'metal' ? 3.2 : 1.1;
    const occGain = occlusion ? occlusion.gainScale : 1.0;
    const gain = this.ctx.createGain();
    const peak = (sprinting ? 0.1 : 0.052) * (wet ? 1.25 : 1) * occGain * (isRemote ? 0.85 : 1.0);
    gain.gain.setValueAtTime(Math.max(0.004, peak), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (wet ? 0.095 : 0.068));
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    this.autoDisconnect(
      noise,
      panWrap?.panner ? [filter, gain, panWrap.panner] : [filter, gain],
      acquiredVoice
    );
    noise.start(now);
    noise.stop(now + 0.11);
  }

  public playExplosion(distanceFactor = 1.0, worldPos?: Vec3, occlusion?: OcclusionResult): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    let delay = 0;
    if (worldPos) {
      const dist = Math.hypot(
        worldPos.x - this.listenerPos.x,
        worldPos.y - this.listenerPos.y,
        worldPos.z - this.listenerPos.z
      );
      delay = Math.min(1.5, dist / 343);
    } else {
      delay = Math.max(0, (1 - Math.max(0, Math.min(1, distanceFactor))) * 0.25);
    }
    const now = this.ctx.currentTime + delay;
    const occGain = occlusion ? occlusion.gainScale : 1.0;
    const vol = Math.max(0.1, Math.min(1, distanceFactor * occGain));
    const panWrap = this.makePanner(worldPos);
    const dest = panWrap?.node ?? this.sfxGain;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const baseExpCutoff = 620 * (0.45 + vol * 0.55);
    lp.frequency.setValueAtTime(
      occlusion ? Math.min(baseExpCutoff, Math.max(240, occlusion.lowPassHz * 0.5)) : baseExpCutoff,
      now
    );
    lp.frequency.exponentialRampToValueAtTime(85, now + 0.95);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.75 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    noise.connect(lp);
    lp.connect(g);
    g.connect(dest);
    this.autoDisconnect(noise, panWrap?.panner ? [lp, g, panWrap.panner] : [lp, g]);
    noise.start(now);
    noise.stop(now + 1.15);

    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(88, now);
    boom.frequency.exponentialRampToValueAtTime(22, now + 0.58);
    bg.gain.setValueAtTime(0.68 * vol, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    boom.connect(bg);
    bg.connect(dest);
    this.autoDisconnect(boom, [bg]);
    boom.start(now);
    boom.stop(now + 0.64);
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
    this.autoDisconnect(noise, [hp, g]);
    noise.start(now);
    noise.stop(now + 0.3);
  }

  public playStaticSurgeThunder(): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer || this.ctx.state !== 'running') return;
    if (this.ambientVolume > 0.01) {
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
      g.connect(this.ambientGain);
      this.autoDisconnect(noise, [bp, g]);
      noise.start(now);
      noise.stop(now + 1.55);
      this.startStormBed();
    }
  }

  public startStormBed(): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer || this.stormNode) return;
    if (this.ambientVolume <= 0.01) return;
    if (this.stormStopTimer) {
      clearTimeout(this.stormStopTimer);
      this.stormStopTimer = null;
    }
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
    g.connect(this.ambientGain);
    this.autoDisconnect(src, [lp, g]);
    src.start();
    this.stormNode = src;
    this.stormGain = g;
  }

  public startMapAmbient(mapId: string): void {
    this.stopMapAmbient();
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer || this.ambientVolume <= 0.01) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();

      if (mapId === 'breakwater') {
        // Coastal surf swell
        filter.type = 'bandpass';
        filter.frequency.value = 340;
        filter.Q.value = 0.65;
        gain.gain.value = 0.048;
        lfo.frequency.value = 0.14;
        lfoGain.gain.value = 0.025;
      } else if (mapId === 'relay') {
        // High-voltage transformer hum + wind air
        filter.type = 'lowpass';
        filter.frequency.value = 260;
        gain.gain.value = 0.032;
        lfo.frequency.value = 0.32;
        lfoGain.gain.value = 0.012;
      } else if (mapId === 'iron_crossing') {
        // Subway ventilation rumble
        filter.type = 'lowpass';
        filter.frequency.value = 180;
        gain.gain.value = 0.042;
        lfo.frequency.value = 0.22;
        lfoGain.gain.value = 0.015;
      } else {
        // Drydock harbor wind & gantry air
        filter.type = 'bandpass';
        filter.frequency.value = 460;
        filter.Q.value = 0.5;
        gain.gain.value = 0.03;
        lfo.frequency.value = 0.18;
        lfoGain.gain.value = 0.014;
      }

      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ambientGain);
      src.start();
      lfo.start();

      this.mapAmbientNode = src;
      this.mapAmbientFilter = filter;
      this.mapAmbientGain = gain;
      this.mapAmbientLfo = lfo;
      this.mapAmbientLfoGain = lfoGain;
    } catch {
      // Ambient optional
    }
  }

  public stopMapAmbient(): void {
    try {
      this.mapAmbientNode?.stop();
      this.mapAmbientNode?.disconnect();
      this.mapAmbientLfo?.stop();
      this.mapAmbientLfo?.disconnect();
      this.mapAmbientFilter?.disconnect();
      this.mapAmbientGain?.disconnect();
      this.mapAmbientLfoGain?.disconnect();
    } catch {
      // Already stopped
    }
    this.mapAmbientNode = null;
    this.mapAmbientFilter = null;
    this.mapAmbientGain = null;
    this.mapAmbientLfo = null;
    this.mapAmbientLfoGain = null;
  }

  public stopStormBed(): void {
    if (this.stormStopTimer) {
      clearTimeout(this.stormStopTimer);
      this.stormStopTimer = null;
    }
    if (this.stormNode && this.stormGain && this.ctx) {
      this.stormGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.stormGain.gain.setValueAtTime(this.stormGain.gain.value, this.ctx.currentTime);
      this.stormGain.gain.linearRampToValueAtTime(0.001, this.ctx.currentTime + 0.5);
      const node = this.stormNode;
      this.stormNode = null;
      this.stormGain = null;
      this.stormStopTimer = setTimeout(() => {
        this.stormStopTimer = null;
        try {
          node.stop();
          node.disconnect();
        } catch {
          // Already stopped
        }
      }, 600);
    }
  }

  public playUiCue(kind: 'hover' | 'confirm' | 'streak'): void {
    if (!this.ctx || !this.uiGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = kind === 'streak' ? 'sawtooth' : 'sine';
    let stopAt = now + 0.05;
    if (kind === 'hover') {
      osc.frequency.setValueAtTime(820, now);
      g.gain.setValueAtTime(0.035, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      stopAt = now + 0.05;
    } else if (kind === 'confirm') {
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.06);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      stopAt = now + 0.105;
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(780, now + 0.08);
      osc.frequency.setValueAtTime(1040, now + 0.16);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      stopAt = now + 0.36;
    }
    osc.connect(g);
    g.connect(this.uiGain);
    this.autoDisconnect(osc, [g]);
    osc.start(now);
    osc.stop(stopAt);
  }

  private pumpCalloutQueue(): void {
    if (this.speakingCallout || this.calloutQueue.length === 0) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.calloutQueue = [];
      return;
    }
    const next = this.calloutQueue.shift()!;
    this.speakingCallout = true;
    try {
      if (this.ctx && this.voiceGain && this.noiseBuffer && this.ctx.state === 'running') {
        const now = this.ctx.currentTime;
        const sq = this.ctx.createBufferSource();
        sq.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = next.faction === 'helio' ? 1950 : 1580;
        bp.Q.value = 2.8;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.065, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        sq.connect(bp);
        bp.connect(g);
        g.connect(this.voiceGain);
        this.autoDisconnect(sq, [bp, g]);
        sq.start(now);
        sq.stop(now + 0.08);
      }
      const utter = new SpeechSynthesisUtterance(next.text);
      utter.rate = next.faction === 'helio' ? 1.15 : 1.04;
      utter.pitch = next.faction === 'helio' ? 0.92 : 0.78;
      utter.volume = Math.min(1, this.masterVolume * this.voiceVolume * 0.7);
      const finish = () => {
        this.speakingCallout = false;
        this.pumpCalloutQueue();
      };
      utter.onend = finish;
      utter.onerror = finish;
      window.speechSynthesis.speak(utter);
    } catch {
      this.speakingCallout = false;
    }
  }

  public speakCallout(text: string, faction: 'helio' | 'brine' = 'helio'): void {
    if (!this.voiceEnabled || this.voiceVolume <= 0.01) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const nowMs = Date.now();
    if (nowMs - this.lastCalloutAtMs < 650 && this.calloutQueue.length >= 2) return;
    this.lastCalloutAtMs = nowMs;
    if (this.calloutQueue.length >= 3) this.calloutQueue.shift();
    this.calloutQueue.push({ text, faction });
    this.pumpCalloutQueue();
  }

  public playRadioChatter(seed = 1): void {
    if (!this.ctx || !this.sfxGain) return;
    if (this.ctx.state !== 'running') return;
    playRadioChatterBurst(this.ctx, this.sfxGain, this.sfxVolume * 0.85, seed);
  }

  public playSupersonicCrack(pan = 0): void {
    if (!this.ctx || !this.sfxGain) return;
    if (this.ctx.state !== 'running') return;
    playSupersonicBulletCrack(this.ctx, this.sfxGain, this.sfxVolume * 0.85, pan);
  }

  public playBlastTinnitus(intensity = 0.65): void {
    if (!this.ctx || !this.sfxGain) return;
    if (this.ctx.state !== 'running') return;
    playBlastTinnitusShelf(this.ctx, this.sfxGain, this.sfxVolume, intensity);
  }

  public playBarrelHiss(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playBarrelHiss(this.ctx, this.sfxGain);
  }

  public playJunctionArcBuzz(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playJunctionArcBuzz(this.ctx, this.sfxGain);
  }

  public playBlastDoorSlide(opening: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playBlastDoorSlide(this.ctx, this.sfxGain, opening);
  }

  public playArmorCrack(shattered: boolean): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playArmorCrack(this.ctx, this.sfxGain, shattered);
  }

  public playC4Beep(urgency: number): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playC4Beep(this.ctx, this.sfxGain, urgency);
  }

  public playTrainHornDoppler(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playTrainHornDoppler(this.ctx, this.sfxGain);
  }

  public playCraneKlaxon(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playCraneKlaxon(this.ctx, this.sfxGain);
  }

  public playRicochetPing(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playRicochetPing(this.ctx, this.sfxGain);
  }

  public playGlassCreak(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    this.eventAudio.playGlassCreak(this.ctx, this.sfxGain);
  }

  public dispose(): void {
    this.stopMapAmbient();
    for (const t of this.reverbInitTimers) clearTimeout(t);
    this.reverbInitTimers = [];
    if (this.stormStopTimer) {
      clearTimeout(this.stormStopTimer);
      this.stormStopTimer = null;
    }
    if (this.stormNode) {
      try {
        this.stormNode.stop();
        this.stormNode.disconnect();
      } catch {
        // Already stopped
      }
      this.stormNode = null;
    }
    if (this.stormGain) {
      try {
        this.stormGain.disconnect();
      } catch {
        // Ignore
      }
      this.stormGain = null;
    }
    if (this.tinnitusOsc) {
      try {
        this.tinnitusOsc.stop();
        this.tinnitusOsc.disconnect();
      } catch {
        // Ignore
      }
      this.tinnitusOsc = null;
    }
    this.calloutQueue = [];
    this.speakingCallout = false;
    this.voicePool.reset();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore
    }
    this.interiorReverb?.disconnect();
    this.exteriorReverb?.disconnect();
    this.interiorWetGain?.disconnect();
    this.exteriorWetGain?.disconnect();
    this.sfxGain?.disconnect();
    this.ambientGain?.disconnect();
    this.uiGain?.disconnect();
    this.voiceGain?.disconnect();
    this.concussionLP?.disconnect();
    this.compressor?.disconnect();
    this.masterGain?.disconnect();
    this.tinnitusGain?.disconnect();

    this.interiorReverb = null;
    this.exteriorReverb = null;
    this.interiorWetGain = null;
    this.exteriorWetGain = null;
    this.sfxGain = null;
    this.ambientGain = null;
    this.uiGain = null;
    this.voiceGain = null;
    this.concussionLP = null;
    this.compressor = null;
    this.masterGain = null;
    this.tinnitusGain = null;
    this.noiseBuffer = null;

    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
