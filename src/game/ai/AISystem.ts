import { BotArchetype, BotDifficulty, NavNode, Vec3 } from '../types';
import { FactionBlackboard } from './BotController';

export type SquadTactic = 'flank' | 'suppress' | 'overwatch' | 'objective' | 'evade_danger';

export interface SquadAssignmentInput {
  archetype: BotArchetype;
  pos: Vec3;
  hasActiveTarget: boolean;
  blackboard: FactionBlackboard;
  dangerZones: readonly Vec3[];
  navNodes: readonly NavNode[];
}

/**
 * Pure squad-coordination decision helper leveraging FactionBlackboard so bots
 * flank, suppress, take overwatch high ground, or evade nearby frag/orbital danger.
 */
export function selectSquadTactic(input: SquadAssignmentInput): {
  tactic: SquadTactic;
  focusPos: Vec3 | null;
} {
  for (let i = 0; i < input.dangerZones.length; i++) {
    const dz = input.dangerZones[i];
    const dist = Math.hypot(dz.x - input.pos.x, dz.z - input.pos.z);
    if (dist < 7.5) {
      return { tactic: 'evade_danger', focusPos: dz };
    }
  }

  const known = input.blackboard.getClosestKnownEnemy(input.pos);
  if (input.archetype === 'marksman' && input.navNodes.some((n) => n.isHighGround)) {
    const high = input.navNodes.find((n) => n.isHighGround) ?? null;
    if (high) return { tactic: 'overwatch', focusPos: { x: high.x, y: high.y, z: high.z } };
  }

  if (known && !input.hasActiveTarget) {
    if (input.archetype === 'breacher' || input.archetype === 'rusher') {
      return { tactic: 'flank', focusPos: known };
    }
    if (input.archetype === 'anchor') {
      return { tactic: 'suppress', focusPos: known };
    }
  }

  return { tactic: 'objective', focusPos: null };
}

/**
 * Computes an inertia-damped yaw turn step scaled by BotDifficulty so bots acquire
 * targets smoothly instead of snapping instantaneously.
 */
export function dampBotYawToward(
  currentYaw: number,
  targetYaw: number,
  dt: number,
  difficulty: BotDifficulty
): number {
  let diff = targetYaw - currentYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const speed =
    difficulty === 'apex'
      ? 11.5
      : difficulty === 'veteran'
        ? 8.5
        : difficulty === 'regular'
          ? 6.2
          : 4.1;
  const alpha = Math.min(1, speed * Math.max(0, dt));
  return currentYaw + diff * alpha;
}

export function pickFlankNode(
  enemyPos: Vec3,
  botPos: Vec3,
  navNodes: readonly NavNode[]
): NavNode | null {
  let best: NavNode | null = null;
  let bestScore = -Infinity;
  const toBotX = botPos.x - enemyPos.x;
  const toBotZ = botPos.z - enemyPos.z;
  const toBotLen = Math.hypot(toBotX, toBotZ) || 1;
  const dirX = toBotX / toBotLen;
  const dirZ = toBotZ / toBotLen;

  for (let i = 0; i < navNodes.length; i++) {
    const n = navNodes[i];
    const dist = Math.hypot(n.x - enemyPos.x, n.z - enemyPos.z);
    if (dist < 6 || dist > 26) continue;
    const nx = (n.x - enemyPos.x) / dist;
    const nz = (n.z - enemyPos.z) / dist;
    // Prefer perpendicular flanking angles (dot product near 0)
    const flankScore = 1 - Math.abs(nx * dirX + nz * dirZ);
    const coverBonus = n.isCover ? 0.25 : 0;
    const total = flankScore + coverBonus - Math.abs(dist - 14) * 0.025;
    if (total > bestScore) {
      bestScore = total;
      best = n;
    }
  }
  return best;
}
