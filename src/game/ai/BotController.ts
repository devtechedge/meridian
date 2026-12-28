import { BotArchetype, BotDifficulty, NavNode, Vec3 } from '../types';

export interface DifficultyConfig {
  reactionSec: number;
  spreadDeg: number;
  strafeSpeed: number;
  burstMin: number;
  burstMax: number;
  burstCooldown: number;
  hearingRadius: number;
  hpBonus: number;
  aimSpeed: number;
  recoilBloomPerShot: number;
  peekLeanChance: number;
}

export const BOT_DIFFICULTIES: Record<BotDifficulty, DifficultyConfig> = {
  recruit: {
    reactionSec: 0.72,
    spreadDeg: 6.5,
    strafeSpeed: 1.4,
    burstMin: 2,
    burstMax: 4,
    burstCooldown: 0.9,
    hearingRadius: 12,
    hpBonus: 0,
    aimSpeed: 3.5,
    recoilBloomPerShot: 0.85,
    peekLeanChance: 0.15,
  },
  regular: {
    reactionSec: 0.45,
    spreadDeg: 4.1,
    strafeSpeed: 2.3,
    burstMin: 3,
    burstMax: 5,
    burstCooldown: 0.6,
    hearingRadius: 18,
    hpBonus: 0,
    aimSpeed: 5.5,
    recoilBloomPerShot: 0.6,
    peekLeanChance: 0.3,
  },
  veteran: {
    reactionSec: 0.28,
    spreadDeg: 2.6,
    strafeSpeed: 3.2,
    burstMin: 3,
    burstMax: 6,
    burstCooldown: 0.42,
    hearingRadius: 24,
    hpBonus: 10,
    aimSpeed: 8.5,
    recoilBloomPerShot: 0.4,
    peekLeanChance: 0.48,
  },
  apex: {
    reactionSec: 0.16,
    spreadDeg: 1.5,
    strafeSpeed: 3.9,
    burstMin: 4,
    burstMax: 7,
    burstCooldown: 0.3,
    hearingRadius: 30,
    hpBonus: 20,
    aimSpeed: 11.5,
    recoilBloomPerShot: 0.25,
    peekLeanChance: 0.65,
  },
};

export function findNearestNode(nodes: NavNode[], pos: Vec3): NavNode | null {
  if (nodes.length === 0) return null;
  let best = nodes[0];
  let bestDistSq = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const d = (n.x - pos.x) ** 2 + (n.z - pos.z) ** 2;
    if (d < bestDistSq) {
      bestDistSq = d;
      best = n;
    }
  }
  return best;
}

/**
 * Pure A* shortest-path search across map NavNode graph.
 */
export function computeAStarPath(nodes: NavNode[], startId: string, goalId: string): NavNode[] {
  if (startId === goalId) {
    const n = nodes.find((x) => x.id === startId);
    return n ? [n] : [];
  }
  const byId = new Map<string, NavNode>();
  for (const n of nodes) byId.set(n.id, n);
  const start = byId.get(startId);
  const goal = byId.get(goalId);
  if (!start || !goal) return [];

  const open = new Set<string>([startId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startId, 0]]);
  const h = (a: NavNode, b: NavNode) => Math.hypot(a.x - b.x, a.z - b.z);
  const fScore = new Map<string, number>([[startId, h(start, goal)]]);

  let safety = 0;
  while (open.size > 0 && safety++ < 250) {
    let currentId = '';
    let bestF = Infinity;
    for (const id of open) {
      const val = fScore.get(id) ?? Infinity;
      if (val < bestF) {
        bestF = val;
        currentId = id;
      }
    }
    if (currentId === goalId) {
      const path: NavNode[] = [];
      let cur: string | undefined = currentId;
      while (cur) {
        const node = byId.get(cur);
        if (node) path.unshift(node);
        cur = cameFrom.get(cur);
      }
      return path;
    }
    open.delete(currentId);
    const current = byId.get(currentId);
    if (!current) continue;

    for (const nbrId of current.neighbors) {
      const nbr = byId.get(nbrId);
      if (!nbr) continue;
      const tentative = (gScore.get(currentId) ?? Infinity) + h(current, nbr);
      if (tentative < (gScore.get(nbrId) ?? Infinity)) {
        cameFrom.set(nbrId, currentId);
        gScore.set(nbrId, tentative);
        fScore.set(nbrId, tentative + h(nbr, goal));
        open.add(nbrId);
      }
    }
  }
  return [];
}

export function pickArchetypeWeapon(archetype: BotArchetype): {
  weaponId:
    | 'ar41_vexor'
    | 'br19_halcyon'
    | 'smg7_whisper'
    | 'smg9_scorch'
    | 'sg12_breaker'
    | 'lmg6_bastion'
    | 'sr_monolith8';
  preferredRange: number;
} {
  switch (archetype) {
    case 'rusher':
      return Math.random() > 0.45
        ? { weaponId: 'smg7_whisper', preferredRange: 10 }
        : { weaponId: 'sg12_breaker', preferredRange: 7 };
    case 'anchor':
      return Math.random() > 0.35
        ? { weaponId: 'ar41_vexor', preferredRange: 18 }
        : { weaponId: 'lmg6_bastion', preferredRange: 20 };
    case 'marksman':
      return Math.random() > 0.45
        ? { weaponId: 'br19_halcyon', preferredRange: 24 }
        : { weaponId: 'sr_monolith8', preferredRange: 30 };
    case 'breacher':
      return { weaponId: 'smg9_scorch', preferredRange: 13 };
  }
}

export const BOT_CALLSIGNS_HELIO = [
  'KESTREL-2',
  'VANGUARD-7',
  'HELIOS-4',
  'SOLAR-9',
  'TITAN-3',
  'FORGE-6',
  'VECTOR-1',
];

export const BOT_CALLSIGNS_BRINE = [
  'RUST-04',
  'BRINE-11',
  'TIDE-08',
  'SLATE-02',
  'MARINER-5',
  'ANCHOR-9',
  'SQUAL-07',
];
