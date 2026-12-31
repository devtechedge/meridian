import { FactionId, Vec3 } from '../types';
import { ModeActorState, ModeKillEvent, ModeResult } from './ModeController';

export type SearchPhase = 'buy' | 'live' | 'planted' | 'round_end';

export interface SearchBombSite {
  id: 'A' | 'B';
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface SearchShopItem {
  id: 'armor_plate' | 'defuse_kit' | 'frag_pack' | 'tactical_pack';
  label: string;
  cost: number;
}

export const SEARCH_SHOP_ITEMS: readonly SearchShopItem[] = [
  { id: 'armor_plate', label: 'Armor Plate (+50)', cost: 400 },
  { id: 'defuse_kit', label: 'Defuse Kit (2x Speed)', cost: 350 },
  { id: 'frag_pack', label: 'Frag Grenade (+1)', cost: 300 },
  { id: 'tactical_pack', label: 'Tactical (+1)', cost: 250 },
];

export const SEARCH_WIN_ROUNDS = 6;
export const SEARCH_HALFTIME_ROUND = 5;
export const SEARCH_BUY_SEC = 10;
export const SEARCH_LIVE_SEC = 95;
export const SEARCH_BOMB_TIMER_SEC = 35;
export const SEARCH_PLANT_SEC = 3.0;
export const SEARCH_DEFUSE_SEC = 5.0;
export const SEARCH_DEFUSE_KIT_SEC = 2.6;

/**
 * Search & Destroy mode: 1-life rounds, attack/defend bomb sites A/B,
 * between-round credit economy, plant/defuse hold progress, and halftime side swap.
 */
export class SearchAndDestroyMode {
  public round = 1;
  public phase: SearchPhase = 'buy';
  public phaseTimerSec = SEARCH_BUY_SEC;
  public roundsHelio = 0;
  public roundsBrine = 0;
  public attackingFaction: FactionId = 'helio';
  public bombPlantedSite: 'A' | 'B' | null = null;
  public bombTimerSec = 0;
  public plantProgress = 0;
  public defuseProgress = 0;
  public buyCredits = 800;
  public defuseKitOwned = false;
  public armorPurchased = false;
  public sites: SearchBombSite[];
  public lastRoundWinner: FactionId | null = null;

  constructor(sites?: SearchBombSite[]) {
    this.sites =
      sites && sites.length >= 2
        ? sites.map((s) => ({ ...s }))
        : [
            { id: 'A', x: -12, y: 0, z: -14, radius: 4.0 },
            { id: 'B', x: 12, y: 0, z: -14, radius: 4.0 },
          ];
  }

  public getWinningRoundsTarget(): number {
    return SEARCH_WIN_ROUNDS;
  }

  public getScores(): { helio: number; brine: number } {
    return { helio: this.roundsHelio, brine: this.roundsBrine };
  }

  public purchaseItem(itemId: SearchShopItem['id']): boolean {
    if (this.phase !== 'buy') return false;
    const item = SEARCH_SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item || this.buyCredits < item.cost) return false;
    if (itemId === 'defuse_kit' && this.defuseKitOwned) return false;
    if (itemId === 'armor_plate' && this.armorPurchased) return false;
    this.buyCredits -= item.cost;
    if (itemId === 'defuse_kit') this.defuseKitOwned = true;
    if (itemId === 'armor_plate') this.armorPurchased = true;
    return true;
  }

  public onKill(event: ModeKillEvent): void {
    if (event.killerFaction !== event.victimFaction) {
      // Award economy credits for player eliminations
      this.buyCredits += event.killerIsPlayer ? 300 : 120;
    }
  }

  public findNearbySite(pos: Vec3): SearchBombSite | null {
    for (let i = 0; i < this.sites.length; i++) {
      const s = this.sites[i];
      if (Math.hypot(pos.x - s.x, pos.z - s.z) <= s.radius) {
        return s;
      }
    }
    return null;
  }

  public tick(
    dt: number,
    actors: readonly ModeActorState[],
    playerHoldingInteract: boolean,
    playerPos: Vec3 | null,
    playerFaction: FactionId
  ): { roundResetRequested: boolean; matchResult: ModeResult | null; eventLabel: string | null } {
    let roundResetRequested = false;
    let eventLabel: string | null = null;

    if (this.phase === 'buy') {
      this.phaseTimerSec -= dt;
      if (this.phaseTimerSec <= 0) {
        this.phase = 'live';
        this.phaseTimerSec = SEARCH_LIVE_SEC;
        eventLabel = `Round ${this.round} Live`;
      }
      return { roundResetRequested, matchResult: this.checkVictory(), eventLabel };
    }

    if (this.phase === 'round_end') {
      this.phaseTimerSec -= dt;
      if (this.phaseTimerSec <= 0) {
        this.advanceNextRound();
        roundResetRequested = true;
        eventLabel = `Buy Phase · Round ${this.round}`;
      }
      return { roundResetRequested, matchResult: this.checkVictory(), eventLabel };
    }

    const aliveHelio = actors.some((a) => a.faction === 'helio' && a.alive);
    const aliveBrine = actors.some((a) => a.faction === 'brine' && a.alive);

    // Plant check during live phase
    if (this.phase === 'live') {
      this.phaseTimerSec -= dt;
      const canPlant = playerHoldingInteract && playerFaction === this.attackingFaction && playerPos;
      const site = canPlant ? this.findNearbySite(playerPos) : null;
      if (site) {
        this.plantProgress = Math.min(1, this.plantProgress + dt / SEARCH_PLANT_SEC);
        if (this.plantProgress >= 1) {
          this.phase = 'planted';
          this.bombPlantedSite = site.id;
          this.bombTimerSec = SEARCH_BOMB_TIMER_SEC;
          this.plantProgress = 0;
          this.buyCredits += 300;
          eventLabel = `Charge Planted at Site ${site.id}`;
        }
      } else {
        this.plantProgress = Math.max(0, this.plantProgress - dt * 1.4);
      }

      if (!aliveHelio && aliveBrine) {
        this.finishRound('brine');
        eventLabel = 'Brine Eliminated Helio';
      } else if (!aliveBrine && aliveHelio) {
        this.finishRound('helio');
        eventLabel = 'Helio Eliminated Brine';
      } else if (this.phaseTimerSec <= 0) {
        const defenders: FactionId = this.attackingFaction === 'helio' ? 'brine' : 'helio';
        this.finishRound(defenders);
        eventLabel = 'Time Expired · Defenders Win';
      }
    } else if (this.phase === 'planted') {
      this.bombTimerSec -= dt;
      const defenders: FactionId = this.attackingFaction === 'helio' ? 'brine' : 'helio';
      const siteObj = this.sites.find((s) => s.id === this.bombPlantedSite) ?? null;
      const nearSite =
        playerPos && siteObj && Math.hypot(playerPos.x - siteObj.x, playerPos.z - siteObj.z) <= siteObj.radius;
      if (playerHoldingInteract && playerFaction === defenders && nearSite) {
        const needed = this.defuseKitOwned ? SEARCH_DEFUSE_KIT_SEC : SEARCH_DEFUSE_SEC;
        this.defuseProgress = Math.min(1, this.defuseProgress + dt / needed);
        if (this.defuseProgress >= 1) {
          this.buyCredits += 300;
          this.finishRound(defenders);
          eventLabel = 'Charge Defused';
        }
      } else {
        this.defuseProgress = Math.max(0, this.defuseProgress - dt * 1.5);
      }

      if (!aliveHelio && this.attackingFaction !== 'helio') {
        this.finishRound('brine');
      } else if (!aliveBrine && this.attackingFaction !== 'brine') {
        this.finishRound('helio');
      } else if (this.bombTimerSec <= 0) {
        this.finishRound(this.attackingFaction);
        eventLabel = 'Charge Detonated';
      }
    }

    return { roundResetRequested, matchResult: this.checkVictory(), eventLabel };
  }

  private finishRound(winner: FactionId): void {
    this.lastRoundWinner = winner;
    if (winner === 'helio') this.roundsHelio++;
    else this.roundsBrine++;
    this.buyCredits = Math.min(4000, this.buyCredits + (winner === 'helio' ? 1400 : 900));
    this.phase = 'round_end';
    this.phaseTimerSec = 3.2;
    this.plantProgress = 0;
    this.defuseProgress = 0;
  }

  private advanceNextRound(): void {
    this.round += 1;
    if (this.round === SEARCH_HALFTIME_ROUND) {
      this.attackingFaction = this.attackingFaction === 'helio' ? 'brine' : 'helio';
    }
    this.phase = 'buy';
    this.phaseTimerSec = SEARCH_BUY_SEC;
    this.bombPlantedSite = null;
    this.bombTimerSec = 0;
    this.armorPurchased = false;
  }

  public checkVictory(): ModeResult | null {
    if (this.roundsHelio >= SEARCH_WIN_ROUNDS) {
      return { ended: true, winner: 'helio', reason: 'Round Limit Reached' };
    }
    if (this.roundsBrine >= SEARCH_WIN_ROUNDS) {
      return { ended: true, winner: 'brine', reason: 'Round Limit Reached' };
    }
    return null;
  }
}
