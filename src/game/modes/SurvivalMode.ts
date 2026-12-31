import { InfectedType, ObjectiveStateHUD } from '../types';
import {
  ModeController,
  ModeKillEvent,
  ModeScoreSnapshot,
  ModeTickActor,
  ModeVictoryResult,
} from './ModeController';

export interface InfectedAttackProfile {
  type: InfectedType;
  hp: number;
  speed: number;
  damage: number;
  windupSec: number;
  reach: number;
  creditReward: number;
}

export function getInfectedProfile(type: InfectedType, wave: number): InfectedAttackProfile {
  const waveScale = 1 + Math.max(0, wave - 1) * 0.16;
  switch (type) {
    case 'brute':
      return {
        type,
        hp: Math.round(220 * waveScale),
        speed: 3.1 + Math.min(1.4, wave * 0.1),
        damage: 38,
        windupSec: 0.65,
        reach: 2.35,
        creditReward: 160,
      };
    case 'crawler':
      return {
        type,
        hp: Math.round(68 * waveScale),
        speed: 5.5 + Math.min(1.6, wave * 0.14),
        damage: 18,
        windupSec: 0.25,
        reach: 1.85,
        creditReward: 95,
      };
    case 'runner':
    default:
      return {
        type: 'runner',
        hp: Math.round(92 * waveScale),
        speed: 4.5 + Math.min(1.5, wave * 0.12),
        damage: 24,
        windupSec: 0.35,
        reach: 1.95,
        creditReward: 100,
      };
  }
}

export function rollInfectedType(wave: number, roll = Math.random()): InfectedType {
  if (wave >= 3 && roll > 0.8) return 'brute';
  if (wave >= 2 && roll > 0.62) return 'crawler';
  return 'runner';
}

export function computeWaveSpawnQuota(wave: number): number {
  return Math.min(36, 5 + wave * 3);
}

export function isOutageWave(wave: number): boolean {
  return wave >= 3 && wave % 3 === 0;
}

export const TURRET_REPAIR_COST = 150;
export const HIT_CREDIT_REWARD = 15;

export class SurvivalMode implements ModeController {
  public readonly mode = 'SURVIVAL' as const;
  public readonly targetScore = 0;
  public readonly defaultDurationSec = 0;

  private wave = 1;
  private credits = 500;
  private playerAlive = true;
  private kills = 0;

  public reset(): void {
    this.wave = 1;
    this.credits = 500;
    this.playerAlive = true;
    this.kills = 0;
  }

  public advanceWave(): number {
    this.wave++;
    this.credits += 150 + this.wave * 25;
    return this.wave;
  }

  public setPlayerAlive(alive: boolean): void {
    this.playerAlive = alive;
  }

  public spendCredits(cost: number): boolean {
    if (!Number.isFinite(cost) || cost <= 0) return false;
    if (this.credits < cost) return false;
    this.credits -= cost;
    return true;
  }

  public awardHitCredits(amount = HIT_CREDIT_REWARD): number {
    if (Number.isFinite(amount) && amount > 0) {
      this.credits += Math.round(amount);
    }
    return this.credits;
  }

  public getCredits(): number {
    return this.credits;
  }

  public getWave(): number {
    return this.wave;
  }

  public step(_dt = 0, actors: readonly ModeTickActor[] = []): ModeScoreSnapshot {
    void _dt;
    const playerActor = actors.find((a) => a.isPlayer);
    if (playerActor) {
      this.playerAlive = playerActor.alive;
    }
    return {
      scoreHelio: this.kills,
      scoreBrine: this.wave,
      targetScore: 0,
      timeRemainingSec: 0,
      wave: this.wave,
      credits: this.credits,
      objectives: [],
    };
  }

  public onKill(event: ModeKillEvent): void {
    if (!event.killerIsPlayer) return;
    this.kills++;
    const baseReward = getInfectedProfile(event.infectedType ?? 'runner', this.wave).creditReward;
    const reward = event.isHeadshot ? Math.round(baseReward * 1.3) : baseReward;
    this.credits += reward;
  }

  public checkVictory(): ModeVictoryResult {
    if (!this.playerAlive) return { ended: true, winner: 'brine' };
    return { ended: false, winner: null };
  }

  public getObjectives(): ObjectiveStateHUD[] {
    return [];
  }
}
