import { FactionId, ObjectiveStateHUD, Vec3 } from '../types';
import {
  ModeController,
  ModeKillEvent,
  ModeScoreSnapshot,
  ModeVictoryResult,
} from './ModeController';

export interface DogTagState {
  id: number;
  victimFaction: FactionId;
  pos: Vec3;
  ttl: number;
}

/**
 * Kill Confirmed (KC) competitive mode: eliminations drop faction dog tags.
 * Collecting an enemy tag confirms (+1 team score); collecting an allied tag denies it.
 */
export class KillConfirmedMode implements ModeController {
  public readonly mode = 'KC' as const;
  public readonly targetScore: number;
  public readonly defaultDurationSec: number;

  private scoreHelio = 0;
  private scoreBrine = 0;
  private timeRemainingSec: number;
  private nextTagId = 1;
  private tags: DogTagState[] = [];
  private tagsConfirmedByPlayer = 0;
  private tagsDeniedByPlayer = 0;

  constructor(targetScore = 65, durationSec = 480) {
    this.targetScore = Math.max(10, Math.round(targetScore));
    this.defaultDurationSec = Math.max(60, durationSec);
    this.timeRemainingSec = this.defaultDurationSec;
  }

  public reset(): void {
    this.scoreHelio = 0;
    this.scoreBrine = 0;
    this.timeRemainingSec = this.defaultDurationSec;
    this.nextTagId = 1;
    this.tags = [];
    this.tagsConfirmedByPlayer = 0;
    this.tagsDeniedByPlayer = 0;
  }

  public spawnTag(victimFaction: FactionId, pos: Vec3, ttl = 25): DogTagState {
    const tag: DogTagState = {
      id: this.nextTagId++,
      victimFaction,
      pos: { x: pos.x, y: pos.y, z: pos.z },
      ttl,
    };
    this.tags.push(tag);
    // Keep max active tags bounded
    if (this.tags.length > 24) {
      this.tags.shift();
    }
    return tag;
  }

  public collectTag(
    tagId: number,
    collectorFaction: FactionId,
    collectorIsPlayer: boolean
  ): 'confirm' | 'deny' | null {
    const idx = this.tags.findIndex((t) => t.id === tagId);
    if (idx < 0) return null;
    const tag = this.tags[idx];
    this.tags.splice(idx, 1);

    if (tag.victimFaction !== collectorFaction) {
      if (collectorFaction === 'helio') {
        this.scoreHelio = Math.min(this.targetScore, this.scoreHelio + 1);
      } else {
        this.scoreBrine = Math.min(this.targetScore, this.scoreBrine + 1);
      }
      if (collectorIsPlayer) this.tagsConfirmedByPlayer++;
      return 'confirm';
    }

    if (collectorIsPlayer) this.tagsDeniedByPlayer++;
    return 'deny';
  }

  public getTags(): readonly DogTagState[] {
    return this.tags;
  }

  public getPlayerTagCounts(): { confirmed: number; denied: number } {
    return {
      confirmed: this.tagsConfirmedByPlayer,
      denied: this.tagsDeniedByPlayer,
    };
  }

  public step(dt: number): ModeScoreSnapshot {
    this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
    for (let i = this.tags.length - 1; i >= 0; i--) {
      this.tags[i].ttl -= dt;
      if (this.tags[i].ttl <= 0) {
        this.tags.splice(i, 1);
      }
    }
    return {
      scoreHelio: this.scoreHelio,
      scoreBrine: this.scoreBrine,
      targetScore: this.targetScore,
      timeRemainingSec: this.timeRemainingSec,
      objectives: [],
    };
  }

  public onKill(event: ModeKillEvent): void {
    // KC awards points on dog-tag confirms; hook kept for ModeController contract.
    void event;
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
    return [];
  }
}
