import { BotArchetype, FactionId, NavNode, Vec3 } from '../types';
import { FactionBlackboard } from './BotController';
import { SquadTactic, pickFlankNode, selectSquadTactic } from './AISystem';

export interface BotDangerSource {
  kind: 'frag' | 'orbital' | 'turret';
  pos: Vec3;
  faction: FactionId;
  radius: number;
}

export interface BotTacticalDecision {
  tactic: SquadTactic;
  targetNode: NavNode | null;
  evadeDir: { x: number; z: number } | null;
  shouldRetreat: boolean;
}

/**
 * Pure tactical decision layer wrapping AISystem's selectSquadTactic and pickFlankNode
 * with grenade/orbital/turret danger evasion, reload retreat, and blackboard audio decay.
 */
export function collectRelevantDangerZones(
  botPos: Vec3,
  botFaction: FactionId,
  sources: readonly BotDangerSource[]
): Vec3[] {
  const zones: Vec3[] = [];
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    if (s.kind !== 'frag' && s.faction === botFaction) continue;
    const d = Math.hypot(s.pos.x - botPos.x, s.pos.z - botPos.z);
    if (d <= s.radius) {
      zones.push(s.pos);
    }
  }
  return zones;
}

export function evaluateBotTactics(params: {
  archetype: BotArchetype;
  pos: Vec3;
  faction: FactionId;
  hasActiveTarget: boolean;
  hpRatio: number;
  reloading: boolean;
  blackboard: FactionBlackboard;
  dangerSources: readonly BotDangerSource[];
  navNodes: readonly NavNode[];
}): BotTacticalDecision {
  const dangerZones = collectRelevantDangerZones(
    params.pos,
    params.faction,
    params.dangerSources
  );
  const tacticRes = selectSquadTactic({
    archetype: params.archetype,
    pos: params.pos,
    hasActiveTarget: params.hasActiveTarget,
    blackboard: params.blackboard,
    dangerZones,
    navNodes: params.navNodes,
  });

  let evadeDir: { x: number; z: number } | null = null;
  if (tacticRes.tactic === 'evade_danger' && tacticRes.focusPos) {
    const dx = params.pos.x - tacticRes.focusPos.x;
    const dz = params.pos.z - tacticRes.focusPos.z;
    const len = Math.hypot(dx, dz) || 1;
    evadeDir = { x: dx / len, z: dz / len };
  }

  let targetNode: NavNode | null = null;
  if (tacticRes.tactic === 'flank' && tacticRes.focusPos) {
    targetNode = pickFlankNode(tacticRes.focusPos, params.pos, params.navNodes);
  } else if (tacticRes.tactic === 'overwatch' && tacticRes.focusPos) {
    const fx = tacticRes.focusPos.x;
    const fz = tacticRes.focusPos.z;
    targetNode =
      params.navNodes.find((n) => n.isHighGround && Math.hypot(n.x - fx, n.z - fz) < 1) ??
      null;
  } else if (tacticRes.tactic === 'suppress' && tacticRes.focusPos) {
    let bestCover: NavNode | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < params.navNodes.length; i++) {
      const n = params.navNodes[i];
      if (!n.isCover) continue;
      const distEnemy = Math.hypot(n.x - tacticRes.focusPos.x, n.z - tacticRes.focusPos.z);
      if (distEnemy < 8 || distEnemy > 28) continue;
      const distBot = Math.hypot(n.x - params.pos.x, n.z - params.pos.z);
      if (distBot < bestScore) {
        bestScore = distBot;
        bestCover = n;
      }
    }
    targetNode = bestCover;
  }

  const shouldRetreat = params.reloading || params.hpRatio < 0.35;
  return {
    tactic: tacticRes.tactic,
    targetNode,
    evadeDir,
    shouldRetreat,
  };
}

export function shouldBotThrowGrenade(params: {
  cooldownSec: number;
  knownEnemyPos: Vec3 | null;
  botPos: Vec3;
  alliesPositions: readonly Vec3[];
  objectivePos?: Vec3 | null;
  roll?: number;
}): Vec3 | null {
  if (params.cooldownSec > 0) return null;
  const candidate = params.knownEnemyPos ?? params.objectivePos ?? null;
  if (!candidate) return null;
  const dist = Math.hypot(candidate.x - params.botPos.x, candidate.z - params.botPos.z);
  if (dist < 7 || dist > 26) return null;
  // Avoid friendly-fire throws when teammates stand near target
  for (let i = 0; i < params.alliesPositions.length; i++) {
    const ally = params.alliesPositions[i];
    if (Math.hypot(ally.x - candidate.x, ally.z - candidate.z) < 6.5) {
      return null;
    }
  }
  const r = params.roll ?? Math.random();
  if (r > 0.35) return null;
  return candidate;
}

export function computeAudibleReportRange(
  suppressed: boolean,
  occlusionGainScale: number
): number {
  const base = suppressed ? 9 : 34;
  return base * Math.max(0.25, Math.min(1, occlusionGainScale));
}
