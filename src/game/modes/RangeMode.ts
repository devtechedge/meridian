import {
  HitZone,
  ObjectiveStateHUD,
  RangeDrillId,
  RangeRecoilSample,
  RangeStatsHUD,
} from '../types';
import { ModeController, ModeScoreSnapshot, ModeVictoryResult } from './ModeController';

export const RANGE_DRILL_DURATIONS: Record<RangeDrillId, number> = {
  free: 0,
  flick: 30,
  tracking: 25,
  recoil: 20,
};

/**
 * Firing Range controller supporting Free Range plus timed Flick, Tracking,
 * and Recoil Control drills with deterministic scoring and dispersion plots.
 */
export class RangeMode implements ModeController {
  public readonly mode = 'RANGE' as const;
  public readonly targetScore = 0;
  public readonly defaultDurationSec = 0;

  private drillId: RangeDrillId = 'free';
  private drillTimeRemainingSec = 0;
  private drillScore = 0;
  private drillCombo = 0;
  private drillShots = 0;
  private drillTargetsHit = 0;
  private drillFinished = false;
  private trackingHoldSec = 0;
  private trackingTotalSec = 0;
  private recoilPlot: RangeRecoilSample[] = [];

  private hits = 0;
  private headshots = 0;
  private lastDamage = 0;
  private lastZone: HitZone | null = null;
  private lastDistance = 0;
  private damageLog: Array<{ t: number; dmg: number }> = [];
  private clock = 0;
  private windowStart: number | null = null;

  public reset(): void {
    this.hits = 0;
    this.headshots = 0;
    this.lastDamage = 0;
    this.lastZone = null;
    this.lastDistance = 0;
    this.damageLog.length = 0;
    this.clock = 0;
    this.windowStart = null;
    this.drillScore = 0;
    this.drillCombo = 0;
    this.drillShots = 0;
    this.drillTargetsHit = 0;
    this.drillFinished = false;
    this.trackingHoldSec = 0;
    this.trackingTotalSec = 0;
    this.recoilPlot = [];
    this.drillTimeRemainingSec = RANGE_DRILL_DURATIONS[this.drillId];
  }

  public setDrill(drillId: RangeDrillId): void {
    this.drillId = drillId;
    this.reset();
  }

  public getDrillId(): RangeDrillId {
    return this.drillId;
  }

  public isDrillFinished(): boolean {
    return this.drillFinished;
  }

  public recordShot(): void {
    if (this.drillId === 'free' || this.drillFinished) return;
    this.drillShots++;
  }

  public recordMiss(): void {
    if (this.drillId === 'flick' && !this.drillFinished) {
      this.drillCombo = 0;
    }
  }

  public recordTrackingFrame(dt: number, onTarget: boolean): void {
    if (this.drillId !== 'tracking' || this.drillFinished) return;
    const safeDt = Math.max(0, Math.min(0.2, dt));
    this.trackingTotalSec += safeDt;
    if (onTarget) {
      this.trackingHoldSec += safeDt;
      this.drillScore += Math.round(safeDt * 120);
      this.drillCombo = Math.min(10, Math.floor(this.trackingHoldSec / 1.5) + 1);
    } else {
      this.drillCombo = Math.max(0, this.drillCombo - 0);
    }
  }

  public recordRecoilSample(dx: number, dy: number): void {
    if (this.drillId !== 'recoil' || this.drillFinished) return;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this.recoilPlot.push({
      dx: Math.round(dx * 100) / 100,
      dy: Math.round(dy * 100) / 100,
    });
    if (this.recoilPlot.length > 40) {
      this.recoilPlot.shift();
    }
    const radius = Math.hypot(dx, dy);
    const shotPts = Math.max(5, Math.round(100 - radius * 65));
    this.drillScore += shotPts;
    this.drillTargetsHit++;
  }

  private pruneExpired(): void {
    const cutoff = this.clock - 3.0;
    while (this.damageLog.length > 0 && this.damageLog[0].t < cutoff) {
      this.damageLog.shift();
    }
    if (this.damageLog.length === 0) {
      this.windowStart = null;
    }
  }

  public recordHit(damage: number, zone: HitZone, distance: number, targetDowned = false): RangeStatsHUD {
    this.hits++;
    if (zone === 'head') this.headshots++;
    this.lastDamage = Math.round(damage);
    this.lastZone = zone;
    this.lastDistance = Math.round(distance * 10) / 10;
    if (this.windowStart === null) {
      this.windowStart = this.clock;
    }
    this.damageLog.push({ t: this.clock, dmg: damage });
    this.pruneExpired();

    if (!this.drillFinished) {
      if (this.drillId === 'flick') {
        this.drillCombo = Math.min(20, this.drillCombo + 1);
        const zoneBonus = zone === 'head' ? 1.5 : 1.0;
        const downBonus = targetDowned ? 40 : 0;
        this.drillScore += Math.round((50 + this.drillCombo * 12) * zoneBonus) + downBonus;
        this.drillTargetsHit += targetDowned ? 1 : 0;
      } else if (this.drillId === 'tracking') {
        this.drillScore += Math.round(damage * (zone === 'head' ? 0.65 : 0.4));
        if (targetDowned) this.drillTargetsHit++;
      } else if (this.drillId === 'recoil') {
        if (zone === 'head') this.drillScore += 25;
      }
    }

    return this.getStats();
  }

  public getAccuracyPct(): number {
    if (this.drillId === 'tracking') {
      if (this.trackingTotalSec <= 0.05) return 0;
      return Math.min(100, Math.round((this.trackingHoldSec / this.trackingTotalSec) * 100));
    }
    if (this.drillId === 'recoil') {
      if (this.recoilPlot.length === 0) return 0;
      let sumRad = 0;
      for (const s of this.recoilPlot) sumRad += Math.hypot(s.dx, s.dy);
      const avgRad = sumRad / this.recoilPlot.length;
      return Math.max(0, Math.min(100, Math.round(100 - avgRad * 42)));
    }
    if (this.drillShots <= 0) return this.hits > 0 ? 100 : 0;
    return Math.min(100, Math.round((this.hits / this.drillShots) * 100));
  }

  public getStats(): RangeStatsHUD {
    this.pruneExpired();
    let windowSum = 0;
    for (let i = 0; i < this.damageLog.length; i++) {
      windowSum += this.damageLog[i].dmg;
    }
    const elapsedWindow =
      this.windowStart === null ? 0 : Math.max(0, this.clock - this.windowStart);
    const divisor = Math.max(0.25, Math.min(3.0, elapsedWindow));
    return {
      lastDamage: this.lastDamage,
      lastZone: this.lastZone,
      lastDistance: this.lastDistance,
      dps: this.damageLog.length === 0 ? 0 : Math.round(windowSum / divisor),
      hits: this.hits,
      headshots: this.headshots,
      drillId: this.drillId,
      drillTimeRemainingSec: Math.max(0, Math.round(this.drillTimeRemainingSec * 10) / 10),
      drillScore: this.drillScore,
      drillAccuracyPct: this.getAccuracyPct(),
      drillCombo: this.drillCombo,
      drillShots: this.drillShots,
      drillTargetsHit: this.drillTargetsHit,
      drillFinished: this.drillFinished,
      recoilPlot: this.drillId === 'recoil' ? [...this.recoilPlot] : undefined,
    };
  }

  public step(dt: number): ModeScoreSnapshot {
    const safeDt = Math.max(0, dt);
    this.clock += safeDt;
    this.pruneExpired();

    if (this.drillId !== 'free' && !this.drillFinished) {
      this.drillTimeRemainingSec = Math.max(0, this.drillTimeRemainingSec - safeDt);
      if (this.drillTimeRemainingSec <= 0) {
        this.drillFinished = true;
      }
    }

    return {
      scoreHelio: this.hits,
      scoreBrine: this.headshots,
      targetScore: 0,
      timeRemainingSec: this.drillTimeRemainingSec,
      objectives: [],
    };
  }

  public onKill(): void {
    // Firing range never ends on kills.
  }

  public checkVictory(): ModeVictoryResult {
    return { ended: false, winner: null };
  }

  public getObjectives(): ObjectiveStateHUD[] {
    return [];
  }
}
