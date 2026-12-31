import { FactionId, NavNode, SquadOrderId, Vec3 } from '../types';

export type SquadRole = 'pointman' | 'trade_fragger' | 'flanker' | 'anchor' | 'objective_carrier';

export interface SquadBotSummary {
  id: string;
  faction: FactionId;
  alive: boolean;
  pos: Vec3;
  suppression: number; // 0..1
  flashedSec: number;
  inSmoke: boolean;
  hpRatio: number;
}

export interface ThreatHeatCell {
  x: number;
  z: number;
  weight: number;
}

export interface SquadOrderState {
  order: SquadOrderId;
  targetPos: Vec3;
  expiresAtSec: number;
}

export interface SquadDirectives {
  role: SquadRole;
  goalPos: Vec3 | null;
  behaviorOverride: 'normal' | 'pinned_cover' | 'blind_retreat' | 'blind_spray' | 'follow_order';
  aimSpreadMult: number;
  crouchPreferred: boolean;
}

const ROLE_ORDER: SquadRole[] = [
  'pointman',
  'trade_fragger',
  'flanker',
  'anchor',
  'objective_carrier',
];

/**
 * Command-level tactical AI director managing dynamic role reassignment,
 * spatial death heatmaps, suppression pinning, flash/smoke blind reactions,
 * and player radial squad orders.
 */
export class SquadDirector {
  private roles = new Map<string, SquadRole>();
  private heatmap: Record<FactionId, ThreatHeatCell[]> = { helio: [], brine: [] };
  private activeOrder: Record<FactionId, SquadOrderState | null> = { helio: null, brine: null };

  public reset(): void {
    this.roles.clear();
    this.heatmap.helio = [];
    this.heatmap.brine = [];
    this.activeOrder.helio = null;
    this.activeOrder.brine = null;
  }

  public recordDeath(victimFaction: FactionId, pos: Vec3): void {
    const cells = this.heatmap[victimFaction];
    const snapX = Math.round(pos.x / 6) * 6;
    const snapZ = Math.round(pos.z / 6) * 6;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i].x === snapX && cells[i].z === snapZ) {
        cells[i].weight = Math.min(5, cells[i].weight + 1.1);
        return;
      }
    }
    if (cells.length >= 24) {
      cells.shift();
    }
    cells.push({ x: snapX, z: snapZ, weight: 1.1 });
  }

  public decayHeatmap(dt: number): void {
    const dec = Math.max(0, dt) * 0.08;
    for (const fac of ['helio', 'brine'] as FactionId[]) {
      const cells = this.heatmap[fac];
      for (let i = cells.length - 1; i >= 0; i--) {
        cells[i].weight -= dec;
        if (cells[i].weight <= 0.05) {
          cells.splice(i, 1);
        }
      }
    }
  }

  public getThreatAt(faction: FactionId, pos: Vec3): number {
    const cells = this.heatmap[faction];
    let total = 0;
    for (let i = 0; i < cells.length; i++) {
      const d = Math.hypot(cells[i].x - pos.x, cells[i].z - pos.z);
      if (d < 9) {
        total += cells[i].weight * (1 - d / 9);
      }
    }
    return total;
  }

  public issueOrder(faction: FactionId, order: SquadOrderId, targetPos: Vec3, nowSec: number): void {
    this.activeOrder[faction] = {
      order,
      targetPos: { x: targetPos.x, y: targetPos.y, z: targetPos.z },
      expiresAtSec: nowSec + 20,
    };
  }

  public getActiveOrder(faction: FactionId, nowSec: number): SquadOrderState | null {
    const o = this.activeOrder[faction];
    if (!o) return null;
    if (nowSec >= o.expiresAtSec) {
      this.activeOrder[faction] = null;
      return null;
    }
    return o;
  }

  /**
   * Reassigns living faction bots into distinct tactical roles so fallen carriers
   * or pointmen are immediately replaced.
   */
  public reassignRoles(bots: readonly SquadBotSummary[], faction: FactionId): void {
    const alive = bots.filter((b) => b.faction === faction && b.alive);
    alive.sort((a, b) => a.id.localeCompare(b.id));
    for (let i = 0; i < alive.length; i++) {
      this.roles.set(alive[i].id, ROLE_ORDER[i % ROLE_ORDER.length]);
    }
  }

  public getRole(botId: string): SquadRole {
    return this.roles.get(botId) ?? 'pointman';
  }

  public evaluateDirective(
    bot: SquadBotSummary,
    navNodes: readonly NavNode[],
    nowSec: number
  ): SquadDirectives {
    const role = this.getRole(bot.id);

    // 1. Flashbang blind reaction takes highest priority
    if (bot.flashedSec > 0.25) {
      return {
        role,
        goalPos: null,
        behaviorOverride: 'blind_retreat',
        aimSpreadMult: 4.5,
        crouchPreferred: true,
      };
    }

    // 2. Heavy incoming suppression pins bots to cover with tremor
    if (bot.suppression >= 0.58) {
      const cover = this.findSafestCoverNode(bot.faction, bot.pos, navNodes);
      return {
        role,
        goalPos: cover ? { x: cover.x, y: cover.y, z: cover.z } : null,
        behaviorOverride: 'pinned_cover',
        aimSpreadMult: 1.55 + bot.suppression * 0.75,
        crouchPreferred: true,
      };
    }

    // 3. Standing inside active smoke cloud triggers blind spray / rotation
    if (bot.inSmoke) {
      return {
        role,
        goalPos: null,
        behaviorOverride: 'blind_spray',
        aimSpreadMult: 2.35,
        crouchPreferred: false,
      };
    }

    // 4. Follow active player/commander radial order
    const ord = this.getActiveOrder(bot.faction, nowSec);
    if (ord) {
      const goal = this.resolveOrderGoal(ord, bot.pos, role);
      return {
        role,
        goalPos: goal,
        behaviorOverride: 'follow_order',
        aimSpreadMult: 1.0 + bot.suppression * 0.45,
        crouchPreferred: ord.order === 'hold',
      };
    }

    return {
      role,
      goalPos: null,
      behaviorOverride: 'normal',
      aimSpreadMult: 1.0 + bot.suppression * 0.45,
      crouchPreferred: role === 'anchor' && bot.hpRatio < 0.7,
    };
  }

  private resolveOrderGoal(ord: SquadOrderState, botPos: Vec3, role: SquadRole): Vec3 {
    const t = ord.targetPos;
    if (ord.order === 'flank_left') {
      return { x: t.x - 10, y: t.y, z: t.z };
    }
    if (ord.order === 'flank_right') {
      return { x: t.x + 10, y: t.y, z: t.z };
    }
    if (ord.order === 'regroup') {
      return { x: t.x + (role === 'anchor' ? -3 : 3), y: t.y, z: t.z + 2 };
    }
    if (ord.order === 'hold') {
      return { x: t.x + (botPos.x > t.x ? 2.5 : -2.5), y: t.y, z: t.z };
    }
    return t;
  }

  private findSafestCoverNode(
    faction: FactionId,
    pos: Vec3,
    navNodes: readonly NavNode[]
  ): NavNode | null {
    let best: NavNode | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < navNodes.length; i++) {
      const n = navNodes[i];
      if (!n.isCover) continue;
      const dist = Math.hypot(n.x - pos.x, n.z - pos.z);
      if (dist > 22) continue;
      const threat = this.getThreatAt(faction, n);
      const score = dist + threat * 6.5;
      if (score < bestScore) {
        bestScore = score;
        best = n;
      }
    }
    return best;
  }
}
