import { ObjectiveStateHUD } from '../types';
import {
  ModeController,
  ModeKillEvent,
  ModeScoreSnapshot,
  ModeVictoryResult,
} from './ModeController';

export class TdmMode implements ModeController {
  public readonly mode = 'TDM' as const;
  public readonly targetScore: number;
  public readonly defaultDurationSec: number;

  private scoreHelio = 0;
  private scoreBrine = 0;
  private timeRemainingSec: number;

  constructor(targetScore = 50, durationSec = 480) {
    this.targetScore = targetScore;
    this.defaultDurationSec = durationSec;
    this.timeRemainingSec = durationSec;
  }

  public reset(): void {
    this.scoreHelio = 0;
    this.scoreBrine = 0;
    this.timeRemainingSec = this.defaultDurationSec;
  }

  public step(dt: number): ModeScoreSnapshot {
    this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
    return {
      scoreHelio: this.scoreHelio,
      scoreBrine: this.scoreBrine,
      targetScore: this.targetScore,
      timeRemainingSec: this.timeRemainingSec,
      objectives: [],
    };
  }

  public onKill(event: ModeKillEvent): void {
    if (event.killerFaction === event.victimFaction) return;
    if (event.killerFaction === 'helio') {
      this.scoreHelio = Math.min(this.targetScore, this.scoreHelio + 1);
    } else {
      this.scoreBrine = Math.min(this.targetScore, this.scoreBrine + 1);
    }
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
    return [];
  }
}
