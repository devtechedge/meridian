import { FactionId, KillcamFrame, KillcamHUDState } from '../types';

export interface KillcamStartInfo {
  frames: KillcamFrame[];
  isFinal: boolean;
  killerId: string;
  killerName: string;
  killerFaction: FactionId;
  weaponName: string;
  isHeadshot: boolean;
  playbackRate?: number;
}

/**
 * Pure KillcamDirector managing playback window, slow-motion clock,
 * shot event deduplication, and immutable HUD snapshot generation.
 */
export class KillcamDirector {
  public frames: KillcamFrame[] = [];
  public t = 0;
  public duration = 4.5;
  public rate = 0.75;
  public isFinal = false;
  public killerId = '';
  public killerName = '';
  public killerFaction: FactionId = 'brine';
  public weaponName = '';
  public isHeadshot = false;
  public playedShots = new Set<number>();

  public start(info: KillcamStartInfo): boolean {
    if (info.frames.length < 2) return false;
    this.frames = info.frames;
    this.t = info.frames[0].t;
    const lastT = info.frames[info.frames.length - 1].t;
    this.duration = Math.max(0.5, lastT - this.t);
    this.rate = info.playbackRate ?? (info.isFinal ? 0.55 : 0.75);
    this.isFinal = info.isFinal;
    this.killerId = info.killerId;
    this.killerName = info.killerName;
    this.killerFaction = info.killerFaction;
    this.weaponName = info.weaponName;
    this.isHeadshot = info.isHeadshot;
    this.playedShots.clear();
    return true;
  }

  public advance(dt: number): { done: boolean; currentT: number; frame: KillcamFrame | null } {
    if (this.frames.length < 2) {
      return { done: true, currentT: 0, frame: null };
    }
    this.t += Math.max(0, dt) * this.rate;
    const lastT = this.frames[this.frames.length - 1].t;
    if (this.t >= lastT) {
      return { done: true, currentT: lastT, frame: this.frames[this.frames.length - 1] };
    }
    let idx = 0;
    for (let i = 0; i < this.frames.length - 1; i++) {
      if (this.frames[i].t <= this.t && this.t <= this.frames[i + 1].t) {
        idx = i;
        break;
      }
    }
    return { done: false, currentT: this.t, frame: this.frames[idx] };
  }

  public clear(): void {
    this.frames = [];
    this.t = 0;
    this.playedShots.clear();
  }

  public getHudState(): KillcamHUDState {
    const lastT = this.frames[this.frames.length - 1]?.t ?? 0;
    return {
      active: true,
      isFinal: this.isFinal,
      killerName: this.killerName,
      killerFaction: this.killerFaction,
      weaponName: this.weaponName,
      isHeadshot: this.isHeadshot,
      timeRemaining: Math.max(0, lastT - this.t),
      duration: this.duration,
      playbackRate: this.rate,
      canSkip: !this.isFinal,
    };
  }
}
