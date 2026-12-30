import { BotArchetype, EntityScoreEntry, FactionId } from '../types';

export interface ScoreboardSourceActor {
  id: string;
  name: string;
  faction: FactionId;
  isPlayer: boolean;
  isInfected: boolean;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  captures: number;
  headshots: number;
  alive: boolean;
  streak: number;
  archetype: BotArchetype;
}

/**
 * Pure scoreboard sorting and shaping helper extracted from GameEngine.
 */
export function buildSortedScoreboard(actors: readonly ScoreboardSourceActor[]): EntityScoreEntry[] {
  const entries: EntityScoreEntry[] = [];
  for (let i = 0; i < actors.length; i++) {
    const a = actors[i];
    if (a.isInfected) continue;
    entries.push({
      id: a.id,
      name: a.name,
      faction: a.faction,
      isPlayer: a.isPlayer,
      kills: a.kills,
      deaths: a.deaths,
      assists: a.assists,
      score: a.score,
      captures: a.captures,
      headshots: a.headshots,
      alive: a.alive,
      streak: a.streak,
      archetype: a.isPlayer ? undefined : a.archetype,
    });
  }
  return entries.sort((a, b) => b.score - a.score || b.kills - a.kills);
}

/**
 * Formats yaw radians into a normalized 0..360 compass heading (0 = North / -Z).
 */
export function yawToCompassDeg(yawRad: number): number {
  const deg = ((-yawRad * 180) / Math.PI) % 360;
  return Math.round((deg + 360) % 360);
}
