import { GameMode, KillcamFrame, MapId, ReplaySummaryMeta } from '../types';

export interface ReplayKillChapter {
  t: number;
  killerName: string;
  victimName: string;
  isHeadshot: boolean;
}

export interface FullMatchReplay {
  schema: 1;
  id: string;
  mode: GameMode;
  mapId: MapId | 'range';
  dateIso: string;
  durationSec: number;
  playerKills: number;
  playerDeaths: number;
  victory: boolean;
  chapters: ReplayKillChapter[];
  frames: KillcamFrame[];
}

export type ReplayCameraMode = 'follow' | 'freecam' | 'caster';

const VALID_MODES = new Set<string>(['TDM', 'DOM', 'HP', 'KC', 'SURVIVAL', 'SEARCH', 'GUNGAME', 'RANGE']);
const VALID_MAPS = new Set<string>(['drydock', 'relay', 'iron_crossing', 'breakwater', 'range']);

/**
 * Full-match replay recorder supporting timeline scrubbing, speed scaling,
 * kill chapter markers, camera switching, and safe JSON import/export.
 */
export class ReplayRecorder {
  private frames: KillcamFrame[] = [];
  private chapters: ReplayKillChapter[] = [];
  private readonly maxFrames: number;
  private sampleAccum = 0;
  private readonly sampleIntervalSec = 1 / 12; // compact 12 Hz keyframes for full match

  constructor(maxMinutes = 8) {
    this.maxFrames = Math.max(120, Math.floor(maxMinutes * 60 * 12));
  }

  public clear(): void {
    this.frames = [];
    this.chapters = [];
    this.sampleAccum = 0;
  }

  public maybeRecordFrame(dt: number, frame: KillcamFrame): void {
    this.sampleAccum += dt;
    if (this.sampleAccum < this.sampleIntervalSec) return;
    this.sampleAccum = 0;
    if (this.frames.length >= this.maxFrames) {
      this.frames.shift();
    }
    this.frames.push({
      t: Number(frame.t.toFixed(3)),
      entities: frame.entities.map((e) => ({ ...e })),
      shots: frame.shots.slice(0, 8).map((s) => ({ ...s })),
    });
  }

  public recordChapter(chapter: ReplayKillChapter): void {
    if (this.chapters.length >= 200) this.chapters.shift();
    this.chapters.push({ ...chapter });
  }

  public buildReplay(meta: Omit<ReplaySummaryMeta, 'id' | 'dateIso'>): FullMatchReplay {
    const id = `rpl_${Date.now().toString(36)}`;
    return {
      schema: 1,
      id,
      mode: meta.mode,
      mapId: meta.mapId,
      dateIso: new Date().toISOString().slice(0, 10),
      durationSec: Math.max(0, Number(meta.durationSec.toFixed(2))),
      playerKills: meta.playerKills,
      playerDeaths: meta.playerDeaths,
      victory: meta.victory,
      chapters: this.chapters.slice(),
      frames: this.frames.slice(),
    };
  }

  public getFrameCount(): number {
    return this.frames.length;
  }
}

export function serializeReplayJson(replay: FullMatchReplay): string {
  return JSON.stringify(replay);
}

/**
 * Strictly validates imported replay JSON payloads so malformed user files
 * never crash the theater UI.
 */
export function parseReplayJson(raw: string): FullMatchReplay | null {
  try {
    const data = JSON.parse(raw) as unknown;
    if (!data || typeof data !== 'object') return null;
    const obj = data as Record<string, unknown>;
    if (obj.schema !== 1) return null;
    if (typeof obj.mode !== 'string' || !VALID_MODES.has(obj.mode)) return null;
    if (typeof obj.mapId !== 'string' || !VALID_MAPS.has(obj.mapId)) return null;
    if (!Array.isArray(obj.frames) || obj.frames.length === 0) return null;

    const frames: KillcamFrame[] = [];
    for (let i = 0; i < Math.min(obj.frames.length, 6000); i++) {
      const f = obj.frames[i] as Record<string, unknown>;
      if (!f || typeof f.t !== 'number' || !Number.isFinite(f.t)) continue;
      if (!Array.isArray(f.entities)) continue;
      frames.push({
        t: f.t,
        entities: f.entities as KillcamFrame['entities'],
        shots: Array.isArray(f.shots) ? (f.shots as KillcamFrame['shots']) : [],
      });
    }
    if (frames.length === 0) return null;

    const chapters: ReplayKillChapter[] = Array.isArray(obj.chapters)
      ? obj.chapters
          .filter((c): c is ReplayKillChapter => Boolean(c && typeof c === 'object' && typeof (c as ReplayKillChapter).t === 'number'))
          .slice(0, 200)
      : [];

    return {
      schema: 1,
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.slice(0, 48) : `rpl_${Date.now().toString(36)}`,
      mode: obj.mode as GameMode,
      mapId: obj.mapId as MapId | 'range',
      dateIso: typeof obj.dateIso === 'string' ? obj.dateIso.slice(0, 10) : new Date().toISOString().slice(0, 10),
      durationSec: typeof obj.durationSec === 'number' && Number.isFinite(obj.durationSec) ? Math.max(0, obj.durationSec) : frames[frames.length - 1].t,
      playerKills: typeof obj.playerKills === 'number' && Number.isFinite(obj.playerKills) ? Math.max(0, Math.floor(obj.playerKills)) : 0,
      playerDeaths: typeof obj.playerDeaths === 'number' && Number.isFinite(obj.playerDeaths) ? Math.max(0, Math.floor(obj.playerDeaths)) : 0,
      victory: Boolean(obj.victory),
      chapters,
      frames,
    };
  } catch {
    return null;
  }
}

export function sampleReplayFrame(replay: FullMatchReplay, timeSec: number): KillcamFrame | null {
  if (replay.frames.length === 0) return null;
  const clamped = Math.max(0, Math.min(replay.durationSec || replay.frames[replay.frames.length - 1].t, timeSec));
  let lo = 0;
  let hi = replay.frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (replay.frames[mid].t < clamped) lo = mid + 1;
    else hi = mid;
  }
  return replay.frames[lo];
}
