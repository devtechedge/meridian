export interface MixerVolumes {
  master: number;
  sfx: number;
  ambient: number;
  ui: number;
  voice: number;
}

export function clampVolume(v: number, fallback = 0.75): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(0, Math.min(1, v));
}

export function sanitizeMixerVolumes(input: Partial<MixerVolumes>): MixerVolumes {
  return {
    master: clampVolume(input.master ?? 0.72, 0.72),
    sfx: clampVolume(input.sfx ?? 0.85, 0.85),
    ambient: clampVolume(input.ambient ?? 0.6, 0.6),
    ui: clampVolume(input.ui ?? 0.75, 0.75),
    voice: clampVolume(input.voice ?? 0.85, 0.85),
  };
}

/**
 * Pure combat-intensity ambient ducking multiplier so loud gunfights carve space
 * out of the rain/wind storm bed without clipping.
 */
export function computeAmbientDuckFactor(combatIntensity01: number): number {
  const intensity = Math.max(0, Math.min(1, Number.isFinite(combatIntensity01) ? combatIntensity01 : 0));
  return Math.round((1.0 - intensity * 0.42) * 1000) / 1000;
}

/**
 * Pure voice-limiter tracking active overlapping Web Audio one-shot sources so
 * chaotic 36-infected waves never exhaust audio voices or clip.
 */
export class VoicePoolLimiter {
  private active = 0;
  private readonly maxVoices: number;

  constructor(maxVoices = 24) {
    this.maxVoices = Math.max(4, maxVoices);
  }

  public tryAcquire(): boolean {
    if (this.active >= this.maxVoices) return false;
    this.active++;
    return true;
  }

  public release(): void {
    this.active = Math.max(0, this.active - 1);
  }

  public getActiveCount(): number {
    return this.active;
  }

  public reset(): void {
    this.active = 0;
  }
}
