/**
 * Synthesizes procedural Web Audio SFX for multi-stage destruction, blast doors,
 * armor breaks, C4 beeps, freight train Doppler horns, crane klaxons, and glass creaks.
 */
export class TacticalEventAudio {
  public playBarrelHiss(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    const dur = 0.65;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3400, now);
    hp.Q.setValueAtTime(2.6, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(hp).connect(g).connect(dest);
    src.start(now);
    src.stop(now + dur);
  }

  public playJunctionArcBuzz(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.55);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(980, now);
    bp.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(bp).connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  public playBlastDoorSlide(ctx: AudioContext, dest: AudioNode, opening: boolean): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 95 : 135, now);
    osc.frequency.linearRampToValueAtTime(opening ? 148 : 82, now + 0.42);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(lp).connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playArmorCrack(ctx: AudioContext, dest: AudioNode, shattered: boolean): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = shattered ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(shattered ? 920 : 1280, now);
    osc.frequency.exponentialRampToValueAtTime(shattered ? 140 : 420, now + (shattered ? 0.22 : 0.1));
    const g = ctx.createGain();
    g.gain.setValueAtTime(shattered ? 0.24 : 0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (shattered ? 0.25 : 0.12));
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + (shattered ? 0.26 : 0.13));
  }

  public playC4Beep(ctx: AudioContext, dest: AudioNode, urgency = 0): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const freq = 1480 + Math.min(1, Math.max(0, urgency)) * 780;
    osc.frequency.setValueAtTime(freq, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playTrainHornDoppler(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    const dur = 1.65;
    for (const base of [146.8, 185.0, 220.0]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base * 1.07, now);
      osc.frequency.linearRampToValueAtTime(base * 0.92, now + dur);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(640, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.075, now + 0.25);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(lp).connect(g).connect(dest);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  public playCraneKlaxon(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.42;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.linearRampToValueAtTime(340, t + 0.34);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(lp).connect(g).connect(dest);
      osc.start(t);
      osc.stop(t + 0.38);
    }
  }

  public playRicochetPing(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startF = 2400 + Math.random() * 1400;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(620 + Math.random() * 240, now + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  public playGlassCreak(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2200, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g).connect(dest);
    osc.start(now);
    osc.stop(now + 0.16);
  }
}
