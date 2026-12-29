import { HitZone, ObjectiveStateHUD, RangeStatsHUD } from '../types';
import { ModeController, ModeScoreSnapshot, ModeVictoryResult } from './ModeController';

export class RangeMode implements ModeController {
  public readonly mode = 'RANGE' as const;
  public readonly targetScore = 0;
  public readonly defaultDurationSec = 0;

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

  public recordHit(damage: number, zone: HitZone, distance: number): RangeStatsHUD {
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
    return this.getStats();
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
    };
  }

  public step(dt: number): ModeScoreSnapshot {
    this.clock += dt;
    this.pruneExpired();
    return {
      scoreHelio: this.hits,
      scoreBrine: this.headshots,
      targetScore: 0,
      timeRemainingSec: 0,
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
