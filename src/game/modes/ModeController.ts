import { FactionId, GameMode, ObjectiveStateHUD } from '../types';

export interface ModeScoreSnapshot {
  scoreHelio: number;
  scoreBrine: number;
  targetScore: number;
  timeRemainingSec: number;
  wave?: number;
  credits?: number;
  objectives: ObjectiveStateHUD[];
}

export interface ModeTickActor {
  id: string;
  faction: FactionId;
  x: number;
  z: number;
  alive: boolean;
  isPlayer: boolean;
}

export interface ModeKillEvent {
  killerFaction: FactionId;
  victimFaction: FactionId;
  killerIsPlayer: boolean;
  isHeadshot: boolean;
}

export interface ModeController {
  readonly mode: GameMode;
  readonly targetScore: number;
  readonly defaultDurationSec: number;
  reset(): void;
  step(dt: number, actors: readonly ModeTickActor[]): ModeScoreSnapshot;
  onKill(event: ModeKillEvent): void;
  checkVictory(): { ended: boolean; winner: FactionId | null };
  getObjectives(): ObjectiveStateHUD[];
}
