import { KillcamEntitySnap, KillcamFrame, KillcamShotEvent } from '../types';

/**
 * Circular ring buffer recording entity states and shots at 30 Hz across the last 8 seconds.
 * Enables authentic rolling-buffer Killcams and Final Match Killcam replay.
 */
export class KillcamBuffer {
  private readonly capacity: number;
  private frames: KillcamFrame[] = [];
  private pendingShots: KillcamShotEvent[] = [];
  private writeIndex = 0;
  private count = 0;

  constructor(maxSeconds = 8, sampleHz = 30) {
    this.capacity = Math.max(30, Math.round(maxSeconds * sampleHz));
  }

  public clear(): void {
    this.frames = [];
    this.pendingShots = [];
    this.writeIndex = 0;
    this.count = 0;
  }

  public recordShot(shot: KillcamShotEvent): void {
    this.pendingShots.push(shot);
  }

  public pushFrame(t: number, entities: KillcamEntitySnap[]): void {
    const frame: KillcamFrame = {
      t,
      entities: entities.map((e) => ({ ...e })),
      shots: this.pendingShots.length > 0 ? this.pendingShots.splice(0) : [],
    };

    if (this.frames.length < this.capacity) {
      this.frames.push(frame);
      this.count = this.frames.length;
    } else {
      this.frames[this.writeIndex] = frame;
      this.writeIndex = (this.writeIndex + 1) % this.capacity;
    }
  }

  public getSize(): number {
    return this.count;
  }

  /**
   * Returns ordered frames from oldest to newest within [nowT - windowSec, nowT].
   */
  public getRecentFrames(windowSec: number): KillcamFrame[] {
    if (this.count === 0) return [];
    const ordered: KillcamFrame[] = [];
    const start = this.frames.length < this.capacity ? 0 : this.writeIndex;
    for (let i = 0; i < this.count; i++) {
      ordered.push(this.frames[(start + i) % this.frames.length]);
    }
    const latestT = ordered[ordered.length - 1].t;
    const minT = latestT - windowSec;
    return ordered.filter((f) => f.t >= minT);
  }

  public sampleAt(frames: KillcamFrame[], targetT: number): {
    frameA: KillcamFrame;
    frameB: KillcamFrame;
    alpha: number;
  } | null {
    if (frames.length === 0) return null;
    if (frames.length === 1 || targetT <= frames[0].t) {
      return { frameA: frames[0], frameB: frames[0], alpha: 0 };
    }
    const last = frames[frames.length - 1];
    if (targetT >= last.t) {
      return { frameA: last, frameB: last, alpha: 0 };
    }
    for (let i = 0; i < frames.length - 1; i++) {
      const a = frames[i];
      const b = frames[i + 1];
      if (targetT >= a.t && targetT <= b.t) {
        const span = Math.max(1e-5, b.t - a.t);
        return { frameA: a, frameB: b, alpha: (targetT - a.t) / span };
      }
    }
    return { frameA: last, frameB: last, alpha: 0 };
  }
}
