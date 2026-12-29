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
  grenadeChance: number;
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
    grenadeChance: 0.08,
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
    grenadeChance: 0.18,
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
    grenadeChance: 0.28,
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
    grenadeChance: 0.38,
  },
};

/**
 * 3D weighted nearest-node lookup: heavily penalizes vertical delta so bots on
 * gantry roofs, towers, or steel trestles stay locked to their actual floor.
 */
export function findNearestNode(nodes: NavNode[], pos: Vec3, verticalPenalty = 4.5): NavNode | null {
  if (nodes.length === 0) return null;
  let best = nodes[0];
  let bestDistSq = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const dx = n.x - pos.x;
    const dy = (n.y - pos.y) * verticalPenalty;
    const dz = n.z - pos.z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < bestDistSq) {
      bestDistSq = d;
      best = n;
    }
  }
  return best;
}

class MinHeap<T> {
  private items: Array<{ item: T; priority: number }> = [];

  public get size(): number {
    return this.items.length;
  }

  public push(item: T, priority: number): void {
    this.items.push({ item, priority });
    this.siftUp(this.items.length - 1);
  }

  public pop(): T | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0].item;
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(idx: number): void {
    let i = idx;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[i].priority >= this.items[parent].priority) break;
      const tmp = this.items[i];
      this.items[i] = this.items[parent];
      this.items[parent] = tmp;
      i = parent;
    }
  }

  private siftDown(idx: number): void {
    let i = idx;
    const len = this.items.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < len && this.items[left].priority < this.items[smallest].priority) smallest = left;
      if (right < len && this.items[right].priority < this.items[smallest].priority) smallest = right;
      if (smallest === i) break;
      const tmp = this.items[i];
      this.items[i] = this.items[smallest];
      this.items[smallest] = tmp;
      i = smallest;
    }
  }
}

const pathCache = new Map<string, NavNode[]>();

export function clearPathCache(): void {
  pathCache.clear();
}

/**
 * Min-heap A* shortest-path search across 3D map NavNode graph with scaled safety bound
 * and deterministic node-pair caching.
 */
export function computeAStarPath(
  nodes: NavNode[],
  startId: string,
  goalId: string,
  useCache = false
): NavNode[] {
  const cacheKey = `${nodes.length}|${startId}>${goalId}`;
  if (useCache) {
    const hit = pathCache.get(cacheKey);
    if (hit) return [...hit];
  }

  if (startId === goalId) {
    const n = nodes.find((x) => x.id === startId);
    return n ? [n] : [];
  }
  const byId = new Map<string, NavNode>();
  for (const n of nodes) byId.set(n.id, n);
  const start = byId.get(startId);
  const goal = byId.get(goalId);
  if (!start || !goal) return [];

  const h = (a: NavNode, b: NavNode) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.8, a.z - b.z);
  const open = new MinHeap<string>();
  const closed = new Set<string>();
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startId, 0]]);
  open.push(startId, h(start, goal));

  const maxIterations = Math.max(32, nodes.length * 4);
  let iterations = 0;

  while (open.size > 0 && iterations++ < maxIterations) {
    const currentId = open.pop();
    if (!currentId || closed.has(currentId)) continue;
    if (currentId === goalId) {
      const path: NavNode[] = [];
      let cur: string | undefined = currentId;
      while (cur) {
        const node = byId.get(cur);
        if (node) path.unshift(node);
        cur = cameFrom.get(cur);
      }
      if (useCache) {
        if (pathCache.size > 256) pathCache.clear();
        pathCache.set(cacheKey, path);
      }
      return [...path];
    }

    closed.add(currentId);
    const current = byId.get(currentId);
    if (!current) continue;

    for (const nbrId of current.neighbors) {
      if (closed.has(nbrId)) continue;
      const nbr = byId.get(nbrId);
      if (!nbr) continue;
      const tentative = (gScore.get(currentId) ?? Infinity) + h(current, nbr);
      if (tentative < (gScore.get(nbrId) ?? Infinity)) {
        cameFrom.set(nbrId, currentId);
        gScore.set(nbrId, tentative);
        open.push(nbrId, tentative + h(nbr, goal));
      }
    }
  }
  return [];
}

/**
 * Corner-cutting path smoother using an injected LOS predicate.
 */
export function smoothPathWithLOS(
  path: NavNode[],
  canSee: (a: Vec3, b: Vec3) => boolean
): NavNode[] {
  if (path.length <= 2) return path;
  const result: NavNode[] = [path[0]];
  let anchorIdx = 0;
  while (anchorIdx < path.length - 1) {
    let farthest = anchorIdx + 1;
    for (let i = path.length - 1; i > anchorIdx + 1; i--) {
      if (Math.abs(path[i].y - path[anchorIdx].y) > 1.2) continue;
      const a = { x: path[anchorIdx].x, y: path[anchorIdx].y + 1.0, z: path[anchorIdx].z };
      const b = { x: path[i].x, y: path[i].y + 1.0, z: path[i].z };
      if (canSee(a, b)) {
        farthest = i;
        break;
      }
    }
    result.push(path[farthest]);
    anchorIdx = farthest;
  }
  return result;
}

/**
 * Scores a candidate tactical node for cover/elevation value relative to a known threat.
 */
export function scoreCoverNode(
  node: NavNode,
  botPos: Vec3,
  threatPos: Vec3 | null,
  archetype: BotArchetype
): number {
  let score = 0;
  const distBot = Math.hypot(node.x - botPos.x, node.z - botPos.z);
  score -= distBot * 0.25;
  if (node.isCover) score += archetype === 'anchor' ? 14 : 8;
  if (node.isHighGround) score += archetype === 'marksman' ? 18 : 4;
  if (threatPos) {
    const distThreat = Math.hypot(node.x - threatPos.x, node.z - threatPos.z);
    if (archetype === 'marksman') {
      score += Math.max(0, 22 - Math.abs(distThreat - 24));
    } else if (archetype === 'rusher') {
      score += Math.max(0, 18 - distThreat);
    } else {
      score += Math.max(0, 18 - Math.abs(distThreat - 15));
    }
  }
  return score;
}

/**
 * Angular-offset sightline acquisition delay multiplier for human-like reaction curves.
 */
export function computeReactionDelay(
  baseReactionSec: number,
  angleOffsetRad: number,
  targetCrouching: boolean
): number {
  const angleFactor = 1 + Math.min(1.2, Math.abs(angleOffsetRad) / Math.PI) * 1.1;
  const stanceFactor = targetCrouching ? 1.15 : 1.0;
  return baseReactionSec * angleFactor * stanceFactor;
}

/**
 * Lightweight faction blackboard for squad callouts, last-known positions,
 * suppression markers, and anti-clustering separation.
 */
export class FactionBlackboard {
  public lastKnownEnemies = new Map<string, { pos: Vec3; timestamp: number }>();
  public suppressionZones: Array<{ pos: Vec3; expiresAt: number }> = [];

  public reportEnemy(enemyId: string, pos: Vec3, nowSec: number): void {
    this.lastKnownEnemies.set(enemyId, { pos: { ...pos }, timestamp: nowSec });
  }

  public addSuppression(pos: Vec3, nowSec: number, durationSec = 2.5): void {
    this.suppressionZones.push({ pos: { ...pos }, expiresAt: nowSec + durationSec });
    if (this.suppressionZones.length > 12) this.suppressionZones.shift();
  }

  public prune(nowSec: number, maxAgeSec = 6.0): void {
    for (const [id, entry] of this.lastKnownEnemies.entries()) {
      if (nowSec - entry.timestamp > maxAgeSec) this.lastKnownEnemies.delete(id);
    }
    this.suppressionZones = this.suppressionZones.filter((z) => z.expiresAt > nowSec);
  }

  public clear(): void {
    this.lastKnownEnemies.clear();
    this.suppressionZones = [];
  }

  public getClosestKnownEnemy(pos: Vec3): Vec3 | null {
    let best: Vec3 | null = null;
    let bestSq = Infinity;
    for (const entry of this.lastKnownEnemies.values()) {
      const dx = entry.pos.x - pos.x;
      const dz = entry.pos.z - pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestSq) {
        bestSq = d;
        best = entry.pos;
      }
    }
    return best;
  }

  public static computeSeparationVector(
    selfPos: Vec3,
    allies: readonly Vec3[],
    minDist = 2.2
  ): { x: number; z: number } {
    let sx = 0;
    let sz = 0;
    for (const a of allies) {
      const dx = selfPos.x - a.x;
      const dz = selfPos.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < minDist) {
        const push = (minDist - d) / minDist;
        sx += (dx / d) * push;
        sz += (dz / d) * push;
      }
    }
    return { x: sx, z: sz };
  }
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
  'SQUALL-07',
];
