import { FactionId, HitZone, ObjectiveStateHUD, RangeStatsHUD } from '../types';
import { ModeController, ModeScoreSnapshot } from './ModeController';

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

  public reset(): void {
    this.hits = 0;
    this.headshots = 0;
    this.lastDamage = 0;
    this.lastZone = null;
    this.lastDistance = 0;
    this.damageLog = [];
    this.clock = 0;
  }

  public recordHit(damage: number, zone: HitZone, distance: number): RangeStatsHUD {
    this.hits++;
    if (zone === 'head') this.headshots++;
    this.lastDamage = Math.round(damage);
    this.lastZone = zone;
    this.lastDistance = Math.round(distance * 10) / 10;
    this.damageLog.push({ t: this.clock, dmg: damage });
    const cutoff = this.clock - 3.0;
    this.damageLog = this.damageLog.filter((e) => e.t >= cutoff);
    return this.getStats();
  }

  public getStats(): RangeStatsHUD {
    const windowSum = this.damageLog.reduce((sum, e) => sum + e.dmg, 0);
    return {
      lastDamage: this.lastDamage,
      lastZone: this.lastZone,
      lastDistance: this.lastDistance,
      dps: Math.round(windowSum / 3.0),
      hits: this.hits,
      headshots: this.headshots,
    };
  }

  public step(dt: number): ModeScoreSnapshot {
    this.clock += dt;
    const cutoff = this.clock - 3.0;
    if (this.damageLog.length > 0 && this.damageLog[0].t < cutoff) {
      this.damageLog = this.damageLog.filter((e) => e.t >= cutoff);
    }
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

  public checkVictory(): { ended: boolean; winner: FactionId | null } {
    return { ended: false, winner: null };
  }

  public getObjectives(): ObjectiveStateHUD[] {
    return [];
  }
}
