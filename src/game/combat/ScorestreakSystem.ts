import { SCORESTREAKS } from '../data/weapons';
import { ScorestreakId } from '../types';

export function getScorestreakReadiness(streakPoints: number): Record<ScorestreakId, boolean> {
  return {
    recon_drone: streakPoints >= SCORESTREAKS.recon_drone.cost,
    auto_turret: streakPoints >= SCORESTREAKS.auto_turret.cost,
    orbital_strike: streakPoints >= SCORESTREAKS.orbital_strike.cost,
  };
}

export function getNextScorestreakProgress(streakPoints: number): {
  nextId: ScorestreakId | null;
  remaining: number;
  ratio: number;
} {
  const order: ScorestreakId[] = ['recon_drone', 'auto_turret', 'orbital_strike'];
  for (const id of order) {
    const cost = SCORESTREAKS[id].cost;
    if (streakPoints < cost) {
      return {
        nextId: id,
        remaining: cost - streakPoints,
        ratio: Math.max(0, Math.min(1, streakPoints / cost)),
      };
    }
  }
  return { nextId: null, remaining: 0, ratio: 1 };
}
