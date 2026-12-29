import { KillcamEntitySnap, KillcamFrame, KillcamShotEvent } from '../types';

const MAX_PENDING_SHOTS = 128;

function cloneEntitySnap(src: KillcamEntitySnap, dst?: KillcamEntitySnap): KillcamEntitySnap {
  if (!dst) {
    return {
      id: src.id,
      x: src.x,
      y: src.y,
      z: src.z,
      yaw: src.yaw,
      pitch: src.pitch,
      stance: src.stance,
      alive: src.alive,
      faction: src.faction,
      weaponId: src.weaponId,
      camMode: src.camMode,
      lean: src.lean,
      firing: src.firing,
      hpRatio: src.hpRatio,
      isInfected: src.isInfected,
    };
  }
  dst.id = src.id;
  dst.x = src.x;
  dst.y = src.y;
  dst.z = src.z;
  dst.yaw = src.yaw;
  dst.pitch = src.pitch;
  dst.stance = src.stance;
  dst.alive = src.alive;
  dst.faction = src.faction;
  dst.weaponId = src.weaponId;
  dst.camMode = src.camMode;
  dst.lean = src.lean;
  dst.firing = src.firing;
  dst.hpRatio = src.hpRatio;
  dst.isInfected = src.isInfected;
  return dst;
}

function cloneShot(src: KillcamShotEvent): KillcamShotEvent {
  return {
    t: src.t,
    ox: src.ox,
    oy: src.oy,
    oz: src.oz,
    tx: src.tx,
    ty: src.ty,
    tz: src.tz,
    shooterId: src.shooterId,
    hitZone: src.hitZone,
    killed: src.killed,
  };
}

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
  private lastT: number | null = null;

  constructor(maxSeconds = 8, sampleHz = 30) {
    const safeSeconds = Number.isFinite(maxSeconds) && maxSeconds > 0 ? maxSeconds : 8;
    const safeHz = Number.isFinite(sampleHz) && sampleHz > 0 ? sampleHz : 30;
    this.capacity = Math.max(30, Math.round(safeSeconds * safeHz));
  }

  public clear(): void {
    this.frames = [];
    this.pendingShots = [];
    this.writeIndex = 0;
    this.count = 0;
    this.lastT = null;
  }

  public recordShot(shot: KillcamShotEvent): void {
    if (this.pendingShots.length >= MAX_PENDING_SHOTS) {
      this.pendingShots.shift();
    }
    this.pendingShots.push(cloneShot(shot));
  }

  public pushFrame(t: number, entities: KillcamEntitySnap[]): void {
    if (!Number.isFinite(t)) return;
    if (this.lastT !== null && t < this.lastT) {
      this.clear();
    }
    this.lastT = t;

    const shots = this.pendingShots.length > 0 ? this.pendingShots.splice(0) : [];

    if (this.frames.length < this.capacity) {
      this.frames.push({
        t,
        entities: entities.map((e) => cloneEntitySnap(e)),
        shots,
      });
      this.count = this.frames.length;
      return;
    }

    // Reuse existing frame & entity snap objects to minimize 30 Hz GC churn
    const slot = this.frames[this.writeIndex];
    slot.t = t;
    slot.shots = shots;
    const targetLen = entities.length;
    if (slot.entities.length > targetLen) {
      slot.entities.length = targetLen;
    }
    for (let i = 0; i < targetLen; i++) {
      if (i < slot.entities.length) {
        cloneEntitySnap(entities[i], slot.entities[i]);
      } else {
        slot.entities.push(cloneEntitySnap(entities[i]));
      }
    }
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
  }

  public getSize(): number {
    return this.count;
  }

  /**
   * Returns ordered frames from oldest to newest within [nowT - windowSec, nowT].
   * Scans backward from newest to stop as soon as timestamps fall outside the window.
   */
  public getRecentFrames(windowSec: number): KillcamFrame[] {
    if (this.count === 0) return [];
    const safeWindow = Number.isFinite(windowSec) && windowSec >= 0 ? windowSec : 0;
    const n = this.frames.length;
    const latestIdx = n < this.capacity ? n - 1 : (this.writeIndex - 1 + n) % n;
    const minT = this.frames[latestIdx].t - safeWindow;

    const rev: KillcamFrame[] = [];
    for (let i = 0; i < this.count; i++) {
      const idx = (latestIdx - i + n) % n;
      const frame = this.frames[idx];
      if (frame.t < minT) break;
      rev.push(frame);
    }
    rev.reverse();
    return rev;
  }

  /**
   * Returns all shots recorded in frames whose timestamp lies within [tA, tB] (inclusive).
   */
  public getShotsBetween(tA: number, tB: number): KillcamShotEvent[] {
    if (this.count === 0) return [];
    const lo = Math.min(tA, tB);
    const hi = Math.max(tA, tB);
    const out: KillcamShotEvent[] = [];
    const n = this.frames.length;
    const start = n < this.capacity ? 0 : this.writeIndex;
    for (let i = 0; i < this.count; i++) {
      const frame = this.frames[(start + i) % n];
      if (frame.t < lo) continue;
      if (frame.t > hi) break;
      for (let s = 0; s < frame.shots.length; s++) {
        out.push(frame.shots[s]);
      }
    }
    return out;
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

    // Binary search for the bracketing pair [lo, lo + 1]
    let lo = 0;
    let hi = frames.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= targetT) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const a = frames[lo];
    const b = frames[hi];
    const span = Math.max(1e-5, b.t - a.t);
    return { frameA: a, frameB: b, alpha: Math.max(0, Math.min(1, (targetT - a.t) / span)) };
  }
}
