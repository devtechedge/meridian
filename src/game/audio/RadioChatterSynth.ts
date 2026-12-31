/**
 * Procedural tactical radio chatter & supersonic bullet crack DSP synthesizer.
 * Zero external audio assets; pure Web Audio API oscillators, bandpass filters, and noise bursts.
 */
export function playRadioChatterBurst(
  ctx: AudioContext,
  destination: AudioNode,
  volume: number,
  seed: number
): void {
  if (volume <= 0.01) return;
  const now = ctx.currentTime;

  // Opening squelch chirp
  const beep = ctx.createOscillator();
  const beepGain = ctx.createGain();
  beep.type = 'sine';
  beep.frequency.setValueAtTime(1680 + (seed % 3) * 140, now);
  beep.frequency.exponentialRampToValueAtTime(1240, now + 0.04);
  beepGain.gain.setValueAtTime(0.0001, now);
  beepGain.gain.linearRampToValueAtTime(0.07 * volume, now + 0.006);
  beepGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
  beep.connect(beepGain).connect(destination);
  beep.start(now);
  beep.stop(now + 0.06);

  // Bandpass-filtered cadence mimicking muffled voice radio syllables
  const syllables = 3 + (Math.abs(Math.floor(seed * 7)) % 3);
  const dur = syllables * 0.09 + 0.06;
  const bufLen = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufLen; i++) {
    const t = i / ctx.sampleRate;
    const gate = Math.sin(t * Math.PI * (syllables / dur) * 2) > -0.15 ? 1 : 0.12;
    data[i] = (Math.random() * 2 - 1) * gate;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1150, now + 0.04);
  bp.Q.setValueAtTime(3.2, now + 0.04);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now + 0.03);
  g.gain.linearRampToValueAtTime(0.06 * volume, now + 0.055);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04 + dur);

  noise.connect(bp).connect(g).connect(destination);
  noise.start(now + 0.03);
  noise.stop(now + 0.06 + dur);
}

export function playSupersonicBulletCrack(
  ctx: AudioContext,
  destination: AudioNode,
  volume: number,
  pan: number
): void {
  if (volume <= 0.01) return;
  const now = ctx.currentTime;

  const len = Math.floor(ctx.sampleRate * 0.085);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const env = Math.exp(-i / (ctx.sampleRate * 0.012));
    data[i] = (Math.random() * 2 - 1) * env;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(2200, now);

  const p = ctx.createStereoPanner();
  p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.24 * volume, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

  src.connect(hp).connect(p).connect(g).connect(destination);
  src.start(now);
  src.stop(now + 0.09);
}

export function playBlastTinnitusShelf(
  ctx: AudioContext,
  destination: AudioNode,
  volume: number,
  intensity: number
): void {
  if (volume <= 0.01 || intensity <= 0.15) return;
  const now = ctx.currentTime;
  const dur = 1.6 + intensity * 2.2;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(3420, now);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.045 * volume * intensity, now + 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(g).connect(destination);
  osc.start(now);
  osc.stop(now + dur + 0.05);
}
