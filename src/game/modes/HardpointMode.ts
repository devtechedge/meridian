import { FactionId, ObjectiveStateHUD } from '../types';
import {
  ModeController,
  ModeScoreSnapshot,
  ModeTickActor,
  ModeVictoryResult,
} from './ModeController';

export interface HardpointZoneDef {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export class HardpointMode implements ModeController {
  public readonly mode = 'HP' as const;
  public readonly targetScore: number;
  public readonly defaultDurationSec: number;

  private readonly zones: HardpointZoneDef[];
  private readonly rotationSec = 45;
  private activeIndex = 0;
  private rotateTimer = 45;
  private owner: FactionId | 'neutral' | 'contested' = 'neutral';
  private scoreHelio = 0;
  private scoreBrine = 0;
  private scoreAccum = 0;
  private timeRemainingSec: number;

  constructor(zones: HardpointZoneDef[], targetScore = 250, durationSec = 540) {
    this.zones = zones.map((z) => ({ ...z }));
    this.targetScore = targetScore;
    this.defaultDurationSec = durationSec;
    this.timeRemainingSec = durationSec;
    this.reset();
  }

  public reset(): void {
    this.activeIndex = 0;
    this.rotateTimer = this.rotationSec;
    this.owner = 'neutral';
    this.scoreHelio = 0;
    this.scoreBrine = 0;
    this.scoreAccum = 0;
    this.timeRemainingSec = this.defaultDurationSec;
  }

  public step(dt: number, actors: readonly ModeTickActor[]): ModeScoreSnapshot {
    this.rotateTimer -= dt;
    if (this.rotateTimer <= 0 && this.zones.length > 0) {
      this.activeIndex = (this.activeIndex + 1) % this.zones.length;
      this.rotateTimer = this.rotationSec;
      this.owner = 'neutral';
    }

    const active = this.zones[this.activeIndex];
    if (active) {
      let helioCount = 0;
      let brineCount = 0;
      for (const a of actors) {
        if (!a.alive) continue;
        if (Math.hypot(a.x - active.x, a.z - active.z) <= active.radius) {
          if (a.faction === 'helio') helioCount++;
          else brineCount++;
        }
      }
      if (helioCount > 0 && brineCount > 0) this.owner = 'contested';
      else if (helioCount > 0) this.owner = 'helio';
      else if (brineCount > 0) this.owner = 'brine';
      else this.owner = 'neutral';

      // Competitive Hardpoint rule: pause match clock while zone is occupied or contested
      if (this.owner === 'neutral') {
        this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
      }

      this.scoreAccum += dt;
      while (this.scoreAccum >= 1.0) {
        this.scoreAccum -= 1.0;
        if (this.owner === 'helio') {
          this.scoreHelio = Math.min(this.targetScore, this.scoreHelio + 1);
        } else if (this.owner === 'brine') {
          this.scoreBrine = Math.min(this.targetScore, this.scoreBrine + 1);
        }
      }
    } else {
      this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
    }

    return {
      scoreHelio: this.scoreHelio,
      scoreBrine: this.scoreBrine,
      targetScore: this.targetScore,
      timeRemainingSec: this.timeRemainingSec,
      objectives: this.getObjectives(),
    };
  }

  public onKill(): void {
    // Hardpoint scores via active zone control.
  }

  public checkVictory(): ModeVictoryResult {
    if (this.scoreHelio >= this.targetScore) return { ended: true, winner: 'helio' };
    if (this.scoreBrine >= this.targetScore) return { ended: true, winner: 'brine' };
    if (this.timeRemainingSec <= 0) {
      if (this.scoreHelio === this.scoreBrine) return { ended: true, winner: 'draw' };
      return {
        ended: true,
        winner: this.scoreHelio > this.scoreBrine ? 'helio' : 'brine',
      };
    }
    return { ended: false, winner: null };
  }

  public getObjectives(): ObjectiveStateHUD[] {
    if (this.zones.length === 0) return [];
    const nextIdx = (this.activeIndex + 1) % this.zones.length;
    return this.zones.map((z, i) => ({
      id: z.id,
      label: z.label,
      owner: i === this.activeIndex ? this.owner : 'neutral',
      progress: i === this.activeIndex ? 1 - this.rotateTimer / this.rotationSec : 0,
      x: z.x,
      y: z.y,
      z: z.z,
      active: i === this.activeIndex,
      next: i === nextIdx && i !== this.activeIndex,
      timeRemaining: i === this.activeIndex ? Math.max(0, this.rotateTimer) : undefined,
    }));
  }
}
