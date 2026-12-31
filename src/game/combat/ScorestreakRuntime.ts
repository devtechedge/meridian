import { SCORESTREAKS } from '../data/weapons';
import { ScorestreakId, Vec3 } from '../types';

export interface TurretTargetCandidate {
  id: string;
  faction: 'helio' | 'brine';
  alive: boolean;
  pos: Vec3;
}

export interface OrbitalRodTickResult {
  y: number;
  delay: number;
  detonate: boolean;
}

/**
 * Pure scorestreak runtime math for recon drone patrol, auto-turret target selection,
 * and orbital kinetic rod telegraphing/impact timing.
 */
export function computeReconDronePose(elapsedSec: number, radius = 26, height = 21): {
  pos: Vec3;
  yaw: number;
} {
  const ang = elapsedSec * 0.55;
  return {
    pos: {
      x: Math.cos(ang) * radius,
      y: height,
      z: Math.sin(ang) * radius,
    },
    yaw: -ang,
  };
}

export function selectNearestTurretTarget(
  turretPos: Vec3,
  turretFaction: 'helio' | 'brine',
  candidates: readonly TurretTargetCandidate[],
  maxRange = 28
): TurretTargetCandidate | null {
  let best: TurretTargetCandidate | null = null;
  let bestDist = maxRange;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c.alive || c.faction === turretFaction) continue;
    const d = Math.hypot(c.pos.x - turretPos.x, c.pos.z - turretPos.z);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export function stepOrbitalRodKinematics(
  y: number,
  delay: number,
  dt: number,
  dropSpeed = 85
): OrbitalRodTickResult {
  if (delay > 0) {
    return { y, delay: Math.max(0, delay - dt), detonate: false };
  }
  const nextY = y - dropSpeed * dt;
  if (nextY <= 0.35) {
    return { y: 0.35, delay: 0, detonate: true };
  }
  return { y: nextY, delay: 0, detonate: false };
}

export function canActivateScorestreak(streakPoints: number, id: ScorestreakId): boolean {
  return streakPoints >= SCORESTREAKS[id].cost;
}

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

