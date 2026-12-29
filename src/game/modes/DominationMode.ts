import { FactionId, ObjectiveStateHUD } from '../types';
import {
  ModeController,
  ModeScoreSnapshot,
  ModeTickActor,
  ModeVictoryResult,
} from './ModeController';

export interface FlagZoneDef {
  id: 'A' | 'B' | 'C';
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface FlagState extends FlagZoneDef {
  owner: FactionId | 'neutral' | 'contested';
  progress: number; // -1 (brine) .. 0 .. +1 (helio)
}

export class DominationMode implements ModeController {
  public readonly mode = 'DOM' as const;
  public readonly targetScore: number;
  public readonly defaultDurationSec: number;

  private readonly initialFlags: FlagZoneDef[];
  private flags: FlagState[] = [];
  private scoreHelio = 0;
  private scoreBrine = 0;
  private scoreAccum = 0;
  private timeRemainingSec: number;

  constructor(flags: FlagZoneDef[], targetScore = 200, durationSec = 540) {
    this.initialFlags = flags.map((f) => ({ ...f }));
    this.targetScore = targetScore;
    this.defaultDurationSec = durationSec;
    this.timeRemainingSec = durationSec;
    this.reset();
  }

  public reset(): void {
    this.flags = this.initialFlags.map((f) => ({
      ...f,
      owner: 'neutral',
      progress: 0,
    }));
    this.scoreHelio = 0;
    this.scoreBrine = 0;
    this.scoreAccum = 0;
    this.timeRemainingSec = this.defaultDurationSec;
  }

  public step(dt: number, actors: readonly ModeTickActor[]): ModeScoreSnapshot {
    this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);

    for (const f of this.flags) {
      let helioCount = 0;
      let brineCount = 0;
      for (const a of actors) {
        if (!a.alive) continue;
        if (Math.hypot(a.x - f.x, a.z - f.z) <= f.radius) {
          if (a.faction === 'helio') helioCount++;
          else brineCount++;
        }
      }

      if (helioCount > 0 && brineCount > 0) {
        f.owner = 'contested';
      } else if (helioCount > 0) {
        f.progress = Math.min(1, f.progress + dt * 0.22 * helioCount);
        if (f.progress >= 1) f.owner = 'helio';
        else if (f.owner === 'brine' && f.progress >= 0) f.owner = 'neutral';
        else if (f.owner === 'contested') f.owner = 'neutral';
      } else if (brineCount > 0) {
        f.progress = Math.max(-1, f.progress - dt * 0.22 * brineCount);
        if (f.progress <= -1) f.owner = 'brine';
        else if (f.owner === 'helio' && f.progress <= 0) f.owner = 'neutral';
        else if (f.owner === 'contested') f.owner = 'neutral';
      } else {
        if (f.owner === 'contested') {
          f.owner = f.progress >= 1 ? 'helio' : f.progress <= -1 ? 'brine' : 'neutral';
        }
        // Decay abandoned partial progress toward the current owner or neutral
        const decay = dt * 0.1;
        if (f.owner === 'helio' && f.progress < 1) {
          f.progress = Math.min(1, f.progress + decay);
        } else if (f.owner === 'brine' && f.progress > -1) {
          f.progress = Math.max(-1, f.progress - decay);
        } else if (f.owner === 'neutral' && f.progress !== 0) {
          if (Math.abs(f.progress) <= decay) f.progress = 0;
          else f.progress -= Math.sign(f.progress) * decay;
        }
      }
    }

    this.scoreAccum += dt;
    while (this.scoreAccum >= 2.0) {
      this.scoreAccum -= 2.0;
      for (const f of this.flags) {
        if (f.owner === 'helio') {
          this.scoreHelio = Math.min(this.targetScore, this.scoreHelio + 1);
        } else if (f.owner === 'brine') {
          this.scoreBrine = Math.min(this.targetScore, this.scoreBrine + 1);
        }
      }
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
    // Domination scores exclusively via controlled flags.
  }

  public checkVictory(): ModeVictoryResult {
    if (this.scoreHelio >= this.targetScore && this.scoreBrine >= this.targetScore) {
      return { ended: true, winner: 'draw' };
    }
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
    return this.flags.map((f) => ({
      id: f.id,
      label: f.id,
      owner: f.owner,
      progress: f.progress,
      x: f.x,
      y: f.y,
      z: f.z,
      active: true,
    }));
  }
}
