import { WeaponId } from '../types';
import { ModeResult } from './ModeController';

export const GUNGAME_LADDER: readonly WeaponId[] = [
  'sr_monolith8',
  'lmg6_bastion',
  'br19_halcyon',
  'ar41_vexor',
  'smg9_scorch',
  'smg7_whisper',
  'sg12_breaker',
  'pistol_kestrel45',
];

/**
 * Escalation (Gun Game) mode: step through all 8 firearms down to a final melee takedown.
 * Melee kills demote the victim one tier.
 */
export class GunGameMode {
  private tiers = new Map<string, number>();
  public readonly maxTier = GUNGAME_LADDER.length; // tier === maxTier => Melee Finisher
  public winnerId: string | null = null;

  public reset(): void {
    this.tiers.clear();
    this.winnerId = null;
  }

  public getTier(actorId: string): number {
    return this.tiers.get(actorId) ?? 0;
  }

  public getWeaponForTier(tier: number): WeaponId {
    const idx = Math.max(0, Math.min(GUNGAME_LADDER.length - 1, tier));
    return GUNGAME_LADDER[idx];
  }

  public isMeleeFinisher(actorId: string): boolean {
    return this.getTier(actorId) >= this.maxTier;
  }

  public recordKill(
    killerId: string,
    victimId: string,
    isMelee: boolean
  ): { promoted: boolean; demoted: boolean; won: boolean } {
    if (this.winnerId) return { promoted: false, demoted: false, won: false };
    let promoted = false;
    let demoted = false;
    let won = false;

    const current = this.getTier(killerId);
    if (current >= this.maxTier) {
      if (isMelee) {
        this.winnerId = killerId;
        won = true;
      }
    } else {
      this.tiers.set(killerId, current + 1);
      promoted = true;
    }

    if (isMelee) {
      const vicTier = this.getTier(victimId);
      if (vicTier > 0) {
        this.tiers.set(victimId, vicTier - 1);
        demoted = true;
      }
    }

    return { promoted, demoted, won };
  }

  public getLeader(): { id: string; tier: number } {
    let bestId = '';
    let bestTier = -1;
    for (const [id, tier] of this.tiers.entries()) {
      if (tier > bestTier) {
        bestTier = tier;
        bestId = id;
      }
    }
    return { id: bestId, tier: Math.max(0, bestTier) };
  }

  public checkVictory(): ModeResult | null {
    if (!this.winnerId) return null;
    return {
      ended: true,
      winner: this.winnerId === 'player' ? 'helio' : 'brine',
      reason: 'Escalation Complete',
    };
  }
}
