import { DEFAULT_KEYBINDS, KeybindAction, KeybindMap } from '../core/InputManager';
import {
  BARREL_ATTACHMENTS,
  CAMOS,
  DEFAULT_LOADOUTS,
  MAGAZINE_ATTACHMENTS,
  MUZZLE_ATTACHMENTS,
  OPTIC_ATTACHMENTS,
  PERKS,
  UNDERBARREL_ATTACHMENTS,
  WEAPONS,
  computeRankFromXp,
} from '../data/weapons';
import {
  CamoId,
  ChallengeProgress,
  ColorblindMode,
  CrosshairSettings,
  CrosshairStyle,
  DailyContractProgress,
  GameMode,
  LoadoutSlot,
  MapCareerStats,
  MapId,
  MatchSummaryData,
  ModeCareerStats,
  PerkId,
  RangeBestScore,
  ReplaySummaryMeta,
  ReticleShape,
  SavedProfile,
  SurvivalHighScore,
  TacticalId,
  UserSettings,
  WeaponCareerStats,
  WeaponId,
} from '../types';

export const PROFILE_SCHEMA_VERSION = 6;
// Intentionally retains v1 storage key so existing browser saves migrate automatically without data loss.
export const STORAGE_KEY = 'meridian_static_line_profile_v1';

const VALID_WEAPON_IDS = new Set<string>(Object.keys(WEAPONS));
const VALID_CAMOS = new Set<string>(Object.keys(CAMOS));
const VALID_PERKS = new Set<string>(Object.keys(PERKS));
const VALID_OPTICS = new Set<string>(Object.keys(OPTIC_ATTACHMENTS));
const VALID_MUZZLES = new Set<string>(Object.keys(MUZZLE_ATTACHMENTS));
const VALID_BARRELS = new Set<string>(Object.keys(BARREL_ATTACHMENTS));
const VALID_UNDERBARRELS = new Set<string>(Object.keys(UNDERBARREL_ATTACHMENTS));
const VALID_MAGAZINES = new Set<string>(Object.keys(MAGAZINE_ATTACHMENTS));
const VALID_TACTICALS = new Set<string>(['flashbang', 'smoke']);
const VALID_CAMERAS = new Set<string>(['FPP', 'TPP', 'BODYCAM']);
const VALID_GRAPHICS = new Set<string>(['low', 'balanced', 'ultra']);
const VALID_COLORBLIND = new Set<string>(['standard', 'deuteranopia', 'protanopia', 'tritanopia']);
const VALID_CROSSHAIR_STYLES = new Set<string>(['classic', 'dot', 't_shape', 'dynamic']);
const VALID_MAPS = new Set<string>(['drydock', 'relay', 'iron_crossing', 'breakwater']);
const VALID_DRILLS = new Set<string>(['flick', 'tracking', 'recoil']);
const VALID_RETICLES = new Set<string>(['dot', 'chevron', 'cross', 'circle_dot']);
const VALID_MODES = new Set<string>(['TDM', 'DOM', 'HP', 'KC', 'SURVIVAL', 'SEARCH', 'GUNGAME', 'RANGE']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_CROSSHAIR: CrosshairSettings = {
  style: 'classic',
  gap: 6,
  thickness: 2,
  opacity: 0.9,
  color: '#f8fafc',
};

export const DEFAULT_SETTINGS: UserSettings = {
  mouseSensitivity: 1.0,
  adsSensitivityMult: 0.65,
  baseFov: 80,
  invertY: false,
  toggleAds: false,
  defaultCameraMode: 'FPP',
  graphicsQuality: 'balanced',
  masterVolume: 0.72,
  sfxVolume: 0.85,
  ambientVolume: 0.6,
  uiVolume: 0.75,
  voiceVolume: 0.85,
  voiceCallouts: true,
  showTelemetry: false,
  colorblindMode: 'standard',
  hudScale: 1.0,
  screenShakeScale: 1.0,
  crosshair: { ...DEFAULT_CROSSHAIR },
  keybinds: { ...DEFAULT_KEYBINDS },
  gamepadEnabled: true,
  gamepadSensitivity: 1.0,
  captionsEnabled: false,
  highContrastOutlines: false,
  reducedMotion: false,
};

export function createDefaultChallenges(): ChallengeProgress[] {
  return [
    { id: 'c_headshots', label: 'Precision Marksman (15 Headshots)', progress: 0, goal: 15, xpReward: 600, completed: false },
    { id: 'c_elims', label: 'Static Line Veteran (40 Eliminations)', progress: 0, goal: 40, xpReward: 850, completed: false },
    { id: 'c_wins', label: 'Sector Dominance (3 Match Wins)', progress: 0, goal: 3, xpReward: 1000, completed: false },
    { id: 'c_wave', label: 'Fracture Survivor (Reach Wave 5)', progress: 0, goal: 5, xpReward: 900, completed: false },
  ];
}

export function getTodayUtcIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Generates 3 deterministic daily tactical contracts seeded by the UTC date string.
 */
export function createDailyContracts(dateUtc = getTodayUtcIso()): DailyContractProgress[] {
  let seed = 0;
  for (let i = 0; i < dateUtc.length; i++) {
    seed = (seed * 31 + dateUtc.charCodeAt(i)) >>> 0;
  }
  const pool: Array<Omit<DailyContractProgress, 'dateUtc' | 'progress' | 'completed'>> = [
    { id: 'dc_kills_12', label: 'Eliminate 12 Hostiles', metric: 'kills', goal: 12, xpReward: 400 },
    { id: 'dc_hs_4', label: 'Land 4 Headshot Kills', metric: 'headshots', goal: 4, xpReward: 450 },
    { id: 'dc_wins_1', label: 'Win 1 Combat Match', metric: 'wins', goal: 1, xpReward: 500 },
    { id: 'dc_match_2', label: 'Complete 2 Operations', metric: 'matches', goal: 2, xpReward: 350 },
    { id: 'dc_kills_20', label: 'Eliminate 20 Hostiles', metric: 'kills', goal: 20, xpReward: 600 },
    { id: 'dc_hs_6', label: 'Land 6 Headshot Kills', metric: 'headshots', goal: 6, xpReward: 650 },
  ];
  const picks: DailyContractProgress[] = [];
  const used = new Set<number>();
  let s = seed || 17;
  while (picks.length < 3) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const idx = s % pool.length;
    if (used.has(idx)) continue;
    used.add(idx);
    const tpl = pool[idx];
    picks.push({ ...tpl, dateUtc, progress: 0, completed: false });
  }
  return picks;
}

export function computeMasteryStars(kills: number): number {
  return Math.min(5, Math.floor(Math.max(0, kills) / 25));
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function nonNegInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.floor(value);
}

function cloneDefaultLoadout(index: 0 | 1 | 2): LoadoutSlot {
  const src = DEFAULT_LOADOUTS[index];
  return {
    ...src,
    attachments: { ...src.attachments },
    perks: [...src.perks] as [PerkId, PerkId, PerkId],
  };
}

export function createDefaultCareer() {
  return {
    xp: 0,
    rank: 1,
    prestige: 0,
    totalKills: 0,
    totalDeaths: 0,
    totalHeadshots: 0,
    matchesPlayed: 0,
    wins: 0,
    longestKillstreak: 0,
    highestWave: 0,
    weaponKills: {} as Partial<Record<WeaponId, number>>,
    weaponStats: {} as Partial<Record<WeaponId, WeaponCareerStats>>,
    weaponMasteryStars: {} as Partial<Record<WeaponId, number>>,
    mapStats: {} as Partial<Record<MapId, MapCareerStats>>,
    modeStats: {} as Partial<Record<GameMode, ModeCareerStats>>,
    dailyContracts: createDailyContracts(),
    medals: [] as string[],
    rangeBestScores: [] as RangeBestScore[],
    survivalHighScores: [] as SurvivalHighScore[],
    challenges: createDefaultChallenges(),
  };
}

export function createDefaultProfile(): SavedProfile {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    callsign: 'OPERATOR-01',
    loadouts: [cloneDefaultLoadout(0), cloneDefaultLoadout(1), cloneDefaultLoadout(2)],
    activeLoadoutIndex: 0,
    career: createDefaultCareer(),
    settings: {
      ...DEFAULT_SETTINGS,
      crosshair: { ...DEFAULT_CROSSHAIR },
      keybinds: { ...DEFAULT_KEYBINDS },
    },
  };
}

function sanitizeLoadout(raw: unknown, fallbackIndex: 0 | 1 | 2): LoadoutSlot {
  const fb = cloneDefaultLoadout(fallbackIndex);
  if (!raw || typeof raw !== 'object') return fb;
  const obj = raw as Record<string, unknown>;
  const rawAtt = (obj.attachments && typeof obj.attachments === 'object'
    ? obj.attachments
    : {}) as Record<string, unknown>;
  const rawPerks = Array.isArray(obj.perks) ? obj.perks : [];

  const primaryWeapon =
    typeof obj.primaryWeapon === 'string' && VALID_WEAPON_IDS.has(obj.primaryWeapon)
      ? (obj.primaryWeapon as WeaponId)
      : fb.primaryWeapon;
  const secondaryWeapon =
    typeof obj.secondaryWeapon === 'string' && VALID_WEAPON_IDS.has(obj.secondaryWeapon)
      ? (obj.secondaryWeapon as WeaponId)
      : fb.secondaryWeapon;

  const p0 = typeof rawPerks[0] === 'string' && VALID_PERKS.has(rawPerks[0]) ? (rawPerks[0] as PerkId) : fb.perks[0];
  const p1 = typeof rawPerks[1] === 'string' && VALID_PERKS.has(rawPerks[1]) ? (rawPerks[1] as PerkId) : fb.perks[1];
  const p2 = typeof rawPerks[2] === 'string' && VALID_PERKS.has(rawPerks[2]) ? (rawPerks[2] as PerkId) : fb.perks[2];

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.slice(0, 32) : fb.id,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.slice(0, 24) : fb.name,
    primaryWeapon,
    secondaryWeapon,
    attachments: {
      optic:
        typeof rawAtt.optic === 'string' && VALID_OPTICS.has(rawAtt.optic)
          ? (rawAtt.optic as LoadoutSlot['attachments']['optic'])
          : fb.attachments.optic,
      muzzle:
        typeof rawAtt.muzzle === 'string' && VALID_MUZZLES.has(rawAtt.muzzle)
          ? (rawAtt.muzzle as LoadoutSlot['attachments']['muzzle'])
          : fb.attachments.muzzle,
      barrel:
        typeof rawAtt.barrel === 'string' && VALID_BARRELS.has(rawAtt.barrel)
          ? (rawAtt.barrel as LoadoutSlot['attachments']['barrel'])
          : fb.attachments.barrel,
      underbarrel:
        typeof rawAtt.underbarrel === 'string' && VALID_UNDERBARRELS.has(rawAtt.underbarrel)
          ? (rawAtt.underbarrel as LoadoutSlot['attachments']['underbarrel'])
          : fb.attachments.underbarrel,
      magazine:
        typeof rawAtt.magazine === 'string' && VALID_MAGAZINES.has(rawAtt.magazine)
          ? (rawAtt.magazine as LoadoutSlot['attachments']['magazine'])
          : fb.attachments.magazine,
    },
    camo: typeof obj.camo === 'string' && VALID_CAMOS.has(obj.camo) ? (obj.camo as CamoId) : fb.camo,
    perks: [p0, p1, p2],
    tactical:
      typeof obj.tactical === 'string' && VALID_TACTICALS.has(obj.tactical)
        ? (obj.tactical as TacticalId)
        : fb.tactical,
    weaponWear: clampNum(obj.weaponWear, 0, 1, 0),
    reticleShape:
      typeof obj.reticleShape === 'string' && VALID_RETICLES.has(obj.reticleShape)
        ? (obj.reticleShape as ReticleShape)
        : 'dot',
    reticleColor:
      typeof obj.reticleColor === 'string' && HEX_COLOR_RE.test(obj.reticleColor)
        ? obj.reticleColor
        : '#f59e0b',
  };
}

const VALID_KEY_CODE_RE =
  /^(?:Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right)|Shift(?:Left|Right)|Control(?:Left|Right)|Alt(?:Left|Right)|Space|Tab|Enter|Backspace|Bracket(?:Left|Right)|Minus|Equal|Backquote|Semicolon|Quote|Comma|Period|Slash|Backslash|Mouse[0-4])$/;

function sanitizeKeybinds(raw: unknown): KeybindMap {
  const result: KeybindMap = { ...DEFAULT_KEYBINDS };
  if (!raw || typeof raw !== 'object') return result;
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(DEFAULT_KEYBINDS) as KeybindAction[];

  const normalized: Partial<KeybindMap> = {};
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (VALID_KEY_CODE_RE.test(trimmed)) {
        normalized[key] = trimmed;
      }
    }
  }

  // Migrate legacy duplicate defaults (melee + toggleCamera both bound to KeyV, interact to KeyF)
  // without clobbering custom user assignments.
  if (
    normalized.melee === 'KeyV' &&
    (normalized.toggleCamera === 'KeyV' || normalized.toggleCamera === undefined)
  ) {
    normalized.melee = 'KeyF';
    if (normalized.interact === 'KeyF') {
      normalized.interact = 'KeyT';
    }
  }

  // Pass 1: claim explicit values that match their own default so defaults win collisions
  const claimed = new Set<string>();
  for (const key of keys) {
    const code = normalized[key];
    if (code && code === DEFAULT_KEYBINDS[key]) {
      result[key] = code;
      claimed.add(code);
    }
  }

  // Pass 2: apply explicit non-default overrides if their code isn't already claimed
  for (const key of keys) {
    const code = normalized[key];
    if (!code || code === DEFAULT_KEYBINDS[key]) continue;
    if (!claimed.has(code)) {
      result[key] = code;
      claimed.add(code);
    }
  }

  return result;
}

function sanitizeCrosshair(raw: unknown): CrosshairSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CROSSHAIR };
  const obj = raw as Record<string, unknown>;
  return {
    style:
      typeof obj.style === 'string' && VALID_CROSSHAIR_STYLES.has(obj.style)
        ? (obj.style as CrosshairStyle)
        : DEFAULT_CROSSHAIR.style,
    gap: Math.round(clampNum(obj.gap, 2, 16, DEFAULT_CROSSHAIR.gap)),
    thickness: Math.round(clampNum(obj.thickness, 1, 4, DEFAULT_CROSSHAIR.thickness)),
    opacity: clampNum(obj.opacity, 0.25, 1, DEFAULT_CROSSHAIR.opacity),
    color: typeof obj.color === 'string' && HEX_COLOR_RE.test(obj.color) ? obj.color : DEFAULT_CROSSHAIR.color,
  };
}

function sanitizeSurvivalScores(raw: unknown): SurvivalHighScore[] {
  if (!Array.isArray(raw)) return [];
  const valid: SurvivalHighScore[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.mapId !== 'string' || !VALID_MAPS.has(obj.mapId)) continue;
    valid.push({
      mapId: obj.mapId as MapId,
      wave: nonNegInt(obj.wave, 1),
      kills: nonNegInt(obj.kills, 0),
      dateIso: typeof obj.dateIso === 'string' ? obj.dateIso.slice(0, 10) : '2026-01-01',
    });
  }
  return valid.sort((a, b) => b.wave - a.wave || b.kills - a.kills).slice(0, 5);
}

function sanitizeRangeBestScores(raw: unknown): RangeBestScore[] {
  if (!Array.isArray(raw)) return [];
  const bestByDrill = new Map<string, RangeBestScore>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.drillId !== 'string' || !VALID_DRILLS.has(obj.drillId)) continue;
    const candidate: RangeBestScore = {
      drillId: obj.drillId as RangeBestScore['drillId'],
      score: nonNegInt(obj.score, 0),
      accuracyPct: Math.round(clampNum(obj.accuracyPct, 0, 100, 0)),
      dateIso: typeof obj.dateIso === 'string' ? obj.dateIso.slice(0, 10) : '2026-01-01',
    };
    const prev = bestByDrill.get(candidate.drillId);
    if (!prev || candidate.score > prev.score || (candidate.score === prev.score && candidate.accuracyPct > prev.accuracyPct)) {
      bestByDrill.set(candidate.drillId, candidate);
    }
  }
  return Array.from(bestByDrill.values());
}

function sanitizeWeaponStats(raw: unknown): Partial<Record<WeaponId, WeaponCareerStats>> {
  const out: Partial<Record<WeaponId, WeaponCareerStats>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_WEAPON_IDS.has(k) || !v || typeof v !== 'object') continue;
    const obj = v as Record<string, unknown>;
    const shots = nonNegInt(obj.shots, 0);
    const hits = Math.min(shots, nonNegInt(obj.hits, 0));
    const headshots = Math.min(hits, nonNegInt(obj.headshots, 0));
    out[k as WeaponId] = { shots, hits, headshots };
  }
  return out;
}

function sanitizeMapStats(raw: unknown): Partial<Record<MapId, MapCareerStats>> {
  const out: Partial<Record<MapId, MapCareerStats>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_MAPS.has(k) || !v || typeof v !== 'object') continue;
    const obj = v as Record<string, unknown>;
    const matches = nonNegInt(obj.matches, 0);
    const wins = Math.min(matches, nonNegInt(obj.wins, 0));
    out[k as MapId] = { matches, wins };
  }
  return out;
}

function sanitizeSavedReplays(raw: unknown): ReplaySummaryMeta[] {
  if (!Array.isArray(raw)) return [];
  const out: ReplaySummaryMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.id !== 'string' || !obj.id.trim()) continue;
    if (typeof obj.mode !== 'string' || !VALID_MODES.has(obj.mode)) continue;
    if (typeof obj.mapId !== 'string' || (!VALID_MAPS.has(obj.mapId) && obj.mapId !== 'range')) continue;
    out.push({
      id: obj.id.slice(0, 48),
      mode: obj.mode as ReplaySummaryMeta['mode'],
      mapId: obj.mapId as ReplaySummaryMeta['mapId'],
      dateIso: typeof obj.dateIso === 'string' ? obj.dateIso.slice(0, 10) : '2026-01-01',
      durationSec: clampNum(obj.durationSec, 0, 3600, 0),
      playerKills: nonNegInt(obj.playerKills, 0),
      playerDeaths: nonNegInt(obj.playerDeaths, 0),
      victory: Boolean(obj.victory),
    });
  }
  return out.slice(0, 12);
}

/**
 * Validates, clamps, and migrates any raw parsed JSON profile (v1-v5 -> v6)
 * into a safe SavedProfile. Pure function suitable for deterministic unit tests.
 */
export function validateAndMigrateProfile(raw: unknown): SavedProfile {
  const base = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return base;
  const parsed = raw as Record<string, unknown>;

  const callsign =
    typeof parsed.callsign === 'string' && parsed.callsign.trim()
      ? parsed.callsign.trim().toUpperCase().slice(0, 18)
      : base.callsign;

  const rawLoadouts = Array.isArray(parsed.loadouts) ? parsed.loadouts : [];
  const loadouts: [LoadoutSlot, LoadoutSlot, LoadoutSlot] = [
    sanitizeLoadout(rawLoadouts[0], 0),
    sanitizeLoadout(rawLoadouts[1], 1),
    sanitizeLoadout(rawLoadouts[2], 2),
  ];

  const activeLoadoutIndex =
    typeof parsed.activeLoadoutIndex === 'number' &&
    Number.isInteger(parsed.activeLoadoutIndex) &&
    parsed.activeLoadoutIndex >= 0 &&
    parsed.activeLoadoutIndex < 3
      ? parsed.activeLoadoutIndex
      : 0;

  const rawCareer = (parsed.career && typeof parsed.career === 'object'
    ? parsed.career
    : {}) as Record<string, unknown>;
  const xp = nonNegInt(rawCareer.xp, 0);
  const computedRank = computeRankFromXp(xp);
  const rawWeaponKills = (rawCareer.weaponKills && typeof rawCareer.weaponKills === 'object'
    ? rawCareer.weaponKills
    : {}) as Record<string, unknown>;
  const weaponKills: Partial<Record<WeaponId, number>> = {};
  for (const [k, v] of Object.entries(rawWeaponKills)) {
    if (VALID_WEAPON_IDS.has(k)) {
      weaponKills[k as WeaponId] = nonNegInt(v, 0);
    }
  }

  const totalKills = nonNegInt(rawCareer.totalKills, 0);
  const totalHeadshots = nonNegInt(rawCareer.totalHeadshots, 0);
  const wins = nonNegInt(rawCareer.wins, 0);
  const highestWave = nonNegInt(rawCareer.highestWave, 0);

  const storedCompleted = new Set<string>();
  if (Array.isArray(rawCareer.challenges)) {
    for (const item of rawCareer.challenges) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.id === 'string' && obj.completed === true) {
        storedCompleted.add(obj.id);
      }
    }
  }

  const challenges = createDefaultChallenges().map((c) => {
    const val =
      c.id === 'c_headshots'
        ? totalHeadshots
        : c.id === 'c_elims'
          ? totalKills
          : c.id === 'c_wins'
            ? wins
            : highestWave;
    const completed = storedCompleted.has(c.id) || val >= c.goal;
    const progress = completed ? c.goal : Math.min(c.goal, val);
    return { ...c, progress, completed };
  });

  const rawSettings = (parsed.settings && typeof parsed.settings === 'object'
    ? parsed.settings
    : {}) as Record<string, unknown>;

  const settings: UserSettings = {
    mouseSensitivity: clampNum(rawSettings.mouseSensitivity, 0.2, 3.0, DEFAULT_SETTINGS.mouseSensitivity),
    adsSensitivityMult: clampNum(rawSettings.adsSensitivityMult, 0.3, 1.2, DEFAULT_SETTINGS.adsSensitivityMult),
    baseFov: Math.round(clampNum(rawSettings.baseFov, 70, 110, DEFAULT_SETTINGS.baseFov)),
    invertY: typeof rawSettings.invertY === 'boolean' ? rawSettings.invertY : DEFAULT_SETTINGS.invertY,
    toggleAds: typeof rawSettings.toggleAds === 'boolean' ? rawSettings.toggleAds : DEFAULT_SETTINGS.toggleAds,
    defaultCameraMode:
      typeof rawSettings.defaultCameraMode === 'string' && VALID_CAMERAS.has(rawSettings.defaultCameraMode)
        ? (rawSettings.defaultCameraMode as UserSettings['defaultCameraMode'])
        : DEFAULT_SETTINGS.defaultCameraMode,
    graphicsQuality:
      typeof rawSettings.graphicsQuality === 'string' && VALID_GRAPHICS.has(rawSettings.graphicsQuality)
        ? (rawSettings.graphicsQuality as UserSettings['graphicsQuality'])
        : DEFAULT_SETTINGS.graphicsQuality,
    masterVolume: clampNum(rawSettings.masterVolume, 0, 1, DEFAULT_SETTINGS.masterVolume),
    sfxVolume: clampNum(rawSettings.sfxVolume, 0, 1, DEFAULT_SETTINGS.sfxVolume),
    ambientVolume: clampNum(rawSettings.ambientVolume, 0, 1, DEFAULT_SETTINGS.ambientVolume),
    uiVolume: clampNum(rawSettings.uiVolume, 0, 1, DEFAULT_SETTINGS.uiVolume),
    voiceVolume: clampNum(rawSettings.voiceVolume, 0, 1, DEFAULT_SETTINGS.voiceVolume),
    voiceCallouts:
      typeof rawSettings.voiceCallouts === 'boolean' ? rawSettings.voiceCallouts : DEFAULT_SETTINGS.voiceCallouts,
    showTelemetry:
      typeof rawSettings.showTelemetry === 'boolean' ? rawSettings.showTelemetry : DEFAULT_SETTINGS.showTelemetry,
    colorblindMode:
      typeof rawSettings.colorblindMode === 'string' && VALID_COLORBLIND.has(rawSettings.colorblindMode)
        ? (rawSettings.colorblindMode as ColorblindMode)
        : DEFAULT_SETTINGS.colorblindMode,
    hudScale: clampNum(rawSettings.hudScale, 0.8, 1.25, DEFAULT_SETTINGS.hudScale),
    screenShakeScale: clampNum(rawSettings.screenShakeScale, 0, 1, DEFAULT_SETTINGS.screenShakeScale),
    crosshair: sanitizeCrosshair(rawSettings.crosshair),
    keybinds: sanitizeKeybinds(rawSettings.keybinds),
    gamepadEnabled:
      typeof rawSettings.gamepadEnabled === 'boolean'
        ? rawSettings.gamepadEnabled
        : DEFAULT_SETTINGS.gamepadEnabled,
    gamepadSensitivity: clampNum(
      rawSettings.gamepadSensitivity,
      0.3,
      3.0,
      DEFAULT_SETTINGS.gamepadSensitivity ?? 1.0
    ),
    captionsEnabled:
      typeof rawSettings.captionsEnabled === 'boolean'
        ? rawSettings.captionsEnabled
        : DEFAULT_SETTINGS.captionsEnabled,
    highContrastOutlines:
      typeof rawSettings.highContrastOutlines === 'boolean'
        ? rawSettings.highContrastOutlines
        : DEFAULT_SETTINGS.highContrastOutlines,
    reducedMotion:
      typeof rawSettings.reducedMotion === 'boolean'
        ? rawSettings.reducedMotion
        : DEFAULT_SETTINGS.reducedMotion,
  };

  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    callsign,
    loadouts,
    activeLoadoutIndex,
    career: {
      xp,
      rank: Math.max(1, computedRank),
      prestige: nonNegInt(rawCareer.prestige, 0),
      totalKills,
      totalDeaths: nonNegInt(rawCareer.totalDeaths, 0),
      totalHeadshots,
      matchesPlayed: nonNegInt(rawCareer.matchesPlayed, 0),
      wins,
      longestKillstreak: nonNegInt(rawCareer.longestKillstreak, 0),
      highestWave,
      weaponKills,
      weaponStats: sanitizeWeaponStats(rawCareer.weaponStats),
      weaponMasteryStars: (() => {
        const stars: Partial<Record<WeaponId, number>> = {};
        for (const [k, v] of Object.entries(weaponKills)) {
          stars[k as WeaponId] = computeMasteryStars(v ?? 0);
        }
        return stars;
      })(),
      mapStats: sanitizeMapStats(rawCareer.mapStats),
      modeStats: (() => {
        const out: Partial<Record<GameMode, ModeCareerStats>> = {};
        if (rawCareer.modeStats && typeof rawCareer.modeStats === 'object') {
          for (const [k, v] of Object.entries(rawCareer.modeStats as Record<string, unknown>)) {
            if (!VALID_MODES.has(k) || !v || typeof v !== 'object') continue;
            const o = v as Record<string, unknown>;
            out[k as GameMode] = {
              matches: nonNegInt(o.matches, 0),
              wins: nonNegInt(o.wins, 0),
              kills: nonNegInt(o.kills, 0),
            };
          }
        }
        return out;
      })(),
      dailyContracts: (() => {
        const today = getTodayUtcIso();
        const fresh = createDailyContracts(today);
        if (!Array.isArray(rawCareer.dailyContracts)) return fresh;
        const matched = rawCareer.dailyContracts.filter(
          (item): item is DailyContractProgress =>
            Boolean(item && typeof item === 'object' && (item as DailyContractProgress).dateUtc === today)
        );
        if (matched.length !== 3) return fresh;
        return matched.map((c) => {
          const goal = Math.max(1, nonNegInt(c.goal, 1));
          const progress = Math.min(goal, nonNegInt(c.progress, 0));
          return {
            id: typeof c.id === 'string' ? c.id : 'dc_custom',
            dateUtc: today,
            label: typeof c.label === 'string' ? c.label : 'Tactical Contract',
            metric: c.metric === 'headshots' || c.metric === 'wins' || c.metric === 'matches' ? c.metric : 'kills',
            progress,
            goal,
            xpReward: nonNegInt(c.xpReward, 300),
            completed: Boolean(c.completed) || progress >= goal,
          };
        });
      })(),
      medals: Array.isArray(rawCareer.medals)
        ? rawCareer.medals.filter((m): m is string => typeof m === 'string').slice(0, 24)
        : [],
      rangeBestScores: sanitizeRangeBestScores(rawCareer.rangeBestScores),
      survivalHighScores: sanitizeSurvivalScores(rawCareer.survivalHighScores),
      challenges,
    },
    settings,
    savedReplays: sanitizeSavedReplays(parsed.savedReplays),
  };
}

export function loadProfile(): SavedProfile {
  if (typeof window === 'undefined') return createDefaultProfile();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed: unknown = JSON.parse(raw);
    return validateAndMigrateProfile(parsed);
  } catch {
    return createDefaultProfile();
  }
}

export interface SaveProfileResult {
  ok: boolean;
  error?: string;
}

export function saveProfile(profile: SavedProfile): SaveProfileResult {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Storage unavailable outside browser.' };
  }
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...profile, schemaVersion: PROFILE_SCHEMA_VERSION })
    );
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save profile.';
    return { ok: false, error: message };
  }
}

export interface ApplyMatchResult {
  profile: SavedProfile;
  newlyCompletedChallenges: ChallengeProgress[];
  challengeXpAwarded: number;
  dailyXpAwarded: number;
}

export function applyMatchToProfile(
  profile: SavedProfile,
  summary: Pick<
    MatchSummaryData,
    'victory' | 'mode' | 'mapId' | 'playerKills' | 'playerDeaths' | 'playerHeadshots' | 'playerLongestStreak' | 'waveReached' | 'xpEarned'
  >,
  weaponKillsDelta: Partial<Record<string, number>>,
  weaponStatsDelta?: Partial<Record<WeaponId, WeaponCareerStats>>
): ApplyMatchResult {
  const safeKills = nonNegInt(summary.playerKills, 0);
  const safeDeaths = nonNegInt(summary.playerDeaths, 0);
  const safeHeadshots = nonNegInt(summary.playerHeadshots, 0);
  const safeLongestStreak = nonNegInt(summary.playerLongestStreak, 0);
  const safeWave = nonNegInt(summary.waveReached, 0);
  const safeXpEarned = nonNegInt(Math.round(summary.xpEarned), 0);

  const updatedWeaponKills = { ...profile.career.weaponKills };
  for (const [k, v] of Object.entries(weaponKillsDelta)) {
    if (!VALID_WEAPON_IDS.has(k)) continue;
    const id = k as WeaponId;
    updatedWeaponKills[id] = nonNegInt(updatedWeaponKills[id], 0) + nonNegInt(v, 0);
  }

  const updatedWeaponStats: Partial<Record<WeaponId, WeaponCareerStats>> = {
    ...(profile.career.weaponStats ?? {}),
  };
  if (weaponStatsDelta) {
    for (const [k, delta] of Object.entries(weaponStatsDelta)) {
      if (!VALID_WEAPON_IDS.has(k) || !delta) continue;
      const id = k as WeaponId;
      const prev = updatedWeaponStats[id] ?? { shots: 0, hits: 0, headshots: 0 };
      const dShots = nonNegInt(delta.shots, 0);
      const dHits = Math.min(dShots, nonNegInt(delta.hits, 0));
      const dHeadshots = Math.min(dHits, nonNegInt(delta.headshots, 0));
      updatedWeaponStats[id] = {
        shots: nonNegInt(prev.shots, 0) + dShots,
        hits: nonNegInt(prev.hits, 0) + dHits,
        headshots: nonNegInt(prev.headshots, 0) + dHeadshots,
      };
    }
  }

  const totalKills = nonNegInt(profile.career.totalKills, 0) + safeKills;
  const totalHeadshots = nonNegInt(profile.career.totalHeadshots, 0) + safeHeadshots;
  const wins = nonNegInt(profile.career.wins, 0) + (summary.victory ? 1 : 0);
  const highestWave = Math.max(nonNegInt(profile.career.highestWave, 0), safeWave);

  const survivalHighScores = [...(profile.career.survivalHighScores ?? [])];
  if (summary.mode === 'SURVIVAL' && safeWave > 0 && VALID_MAPS.has(summary.mapId)) {
    survivalHighScores.push({
      mapId: summary.mapId,
      wave: safeWave,
      kills: safeKills,
      dateIso: new Date().toISOString().slice(0, 10),
    });
    survivalHighScores.sort((a, b) => b.wave - a.wave || b.kills - a.kills);
  }

  const prevCompleted = new Set(
    (profile.career.challenges ?? []).filter((c) => c.completed).map((c) => c.id)
  );
  const newlyCompletedChallenges: ChallengeProgress[] = [];
  let challengeXpAwarded = 0;

  const challenges = createDefaultChallenges().map((c) => {
    const val =
      c.id === 'c_headshots'
        ? totalHeadshots
        : c.id === 'c_elims'
          ? totalKills
          : c.id === 'c_wins'
            ? wins
            : highestWave;
    const wasCompleted = prevCompleted.has(c.id);
    const completed = wasCompleted || val >= c.goal;
    const updatedChallenge: ChallengeProgress = {
      ...c,
      progress: completed ? c.goal : Math.min(c.goal, val),
      completed,
    };
    if (!wasCompleted && completed) {
      newlyCompletedChallenges.push(updatedChallenge);
      challengeXpAwarded += c.xpReward;
    }
    return updatedChallenge;
  });

  const newXp = nonNegInt(profile.career.xp, 0) + safeXpEarned + challengeXpAwarded;

  const updatedMapStats: Partial<Record<MapId, MapCareerStats>> = {
    ...(profile.career.mapStats ?? {}),
  };
  if (VALID_MAPS.has(summary.mapId)) {
    const prevM = updatedMapStats[summary.mapId] ?? { matches: 0, wins: 0 };
    updatedMapStats[summary.mapId] = {
      matches: prevM.matches + 1,
      wins: prevM.wins + (summary.victory ? 1 : 0),
    };
  }

  const medals = new Set<string>(profile.career.medals ?? []);
  if (safeLongestStreak >= 5) medals.add('VANGUARD_5');
  if (safeLongestStreak >= 10) medals.add('UNSTOPPABLE_10');
  if (safeHeadshots >= 5) medals.add('DEADEYE');
  if (safeDeaths === 0 && safeKills >= 5) medals.add('UNTOUCHED');
  if (summary.mode === 'SEARCH' && summary.victory) medals.add('BREACH_ACE');
  if (summary.mode === 'GUNGAME' && summary.victory) medals.add('ESCALATION_MASTER');

  const updatedModeStats: Partial<Record<GameMode, ModeCareerStats>> = {
    ...(profile.career.modeStats ?? {}),
  };
  if (VALID_MODES.has(summary.mode)) {
    const prevMode = updatedModeStats[summary.mode] ?? { matches: 0, wins: 0, kills: 0 };
    updatedModeStats[summary.mode] = {
      matches: prevMode.matches + 1,
      wins: prevMode.wins + (summary.victory ? 1 : 0),
      kills: prevMode.kills + safeKills,
    };
  }

  const weaponMasteryStars: Partial<Record<WeaponId, number>> = {};
  for (const [k, v] of Object.entries(updatedWeaponKills)) {
    weaponMasteryStars[k as WeaponId] = computeMasteryStars(v ?? 0);
  }

  const today = getTodayUtcIso();
  const baseContracts =
    profile.career.dailyContracts &&
    profile.career.dailyContracts.length === 3 &&
    profile.career.dailyContracts[0]?.dateUtc === today
      ? profile.career.dailyContracts
      : createDailyContracts(today);
  let dailyXpAwarded = 0;
  const updatedDailyContracts = baseContracts.map((dc) => {
    if (dc.completed) return dc;
    const delta =
      dc.metric === 'kills'
        ? safeKills
        : dc.metric === 'headshots'
          ? safeHeadshots
          : dc.metric === 'wins'
            ? summary.victory
              ? 1
              : 0
            : 1;
    const nextProg = Math.min(dc.goal, dc.progress + delta);
    const done = nextProg >= dc.goal;
    if (done) dailyXpAwarded += dc.xpReward;
    return { ...dc, progress: nextProg, completed: done };
  });

  const updated: SavedProfile = {
    ...profile,
    schemaVersion: PROFILE_SCHEMA_VERSION,
    career: {
      xp: newXp + dailyXpAwarded,
      rank: computeRankFromXp(newXp + dailyXpAwarded),
      prestige: nonNegInt(profile.career.prestige, 0),
      totalKills,
      totalDeaths: nonNegInt(profile.career.totalDeaths, 0) + safeDeaths,
      totalHeadshots,
      matchesPlayed: nonNegInt(profile.career.matchesPlayed, 0) + 1,
      wins,
      longestKillstreak: Math.max(nonNegInt(profile.career.longestKillstreak, 0), safeLongestStreak),
      highestWave,
      weaponKills: updatedWeaponKills,
      weaponStats: updatedWeaponStats,
      weaponMasteryStars,
      mapStats: updatedMapStats,
      modeStats: updatedModeStats,
      dailyContracts: updatedDailyContracts,
      medals: Array.from(medals).slice(0, 24),
      rangeBestScores: profile.career.rangeBestScores ?? [],
      survivalHighScores: survivalHighScores.slice(0, 5),
      challenges,
    },
  };
  return {
    profile: updated,
    newlyCompletedChallenges,
    challengeXpAwarded,
    dailyXpAwarded,
  };
}

export function upsertRangeBestScore(
  profile: SavedProfile,
  candidate: RangeBestScore
): { profile: SavedProfile; isNewBest: boolean } {
  const existing = [...(profile.career.rangeBestScores ?? [])];
  const idx = existing.findIndex((r) => r.drillId === candidate.drillId);
  const safeCandidate: RangeBestScore = {
    drillId: candidate.drillId,
    score: nonNegInt(candidate.score, 0),
    accuracyPct: Math.round(clampNum(candidate.accuracyPct, 0, 100, 0)),
    dateIso: candidate.dateIso.slice(0, 10),
  };
  if (idx >= 0) {
    const prev = existing[idx];
    const beats =
      safeCandidate.score > prev.score ||
      (safeCandidate.score === prev.score && safeCandidate.accuracyPct > prev.accuracyPct);
    if (!beats) return { profile, isNewBest: false };
    existing[idx] = safeCandidate;
  } else {
    existing.push(safeCandidate);
  }
  return {
    isNewBest: true,
    profile: {
      ...profile,
      schemaVersion: PROFILE_SCHEMA_VERSION,
      career: {
        ...profile.career,
        rangeBestScores: existing,
      },
    },
  };
}

/**
 * Resets ONLY career statistics, challenges, survival leaderboard & weapon kills while
 * preserving custom loadouts, active loadout slot, settings, keybinds, and callsign.
 */
export function resetCareerProfile(existing?: SavedProfile): SavedProfile {
  const current = existing ?? loadProfile();
  const updated: SavedProfile = {
    ...current,
    schemaVersion: PROFILE_SCHEMA_VERSION,
    career: createDefaultCareer(),
  };
  saveProfile(updated);
  return updated;
}

/**
 * Increments Prestige tier, resets rank/XP to 1/0, and preserves medals,
 * weapon mastery, loadouts, settings, and callsign.
 */
export function applyPrestigeReset(profile: SavedProfile): SavedProfile {
  if (profile.career.rank < 10) return profile;
  const updated: SavedProfile = {
    ...profile,
    schemaVersion: PROFILE_SCHEMA_VERSION,
    career: {
      ...profile.career,
      prestige: nonNegInt(profile.career.prestige, 0) + 1,
      xp: 0,
      rank: 1,
    },
  };
  saveProfile(updated);
  return updated;
}
