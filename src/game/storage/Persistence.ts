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
  LoadoutSlot,
  MatchSummaryData,
  PerkId,
  SavedProfile,
  TacticalId,
  UserSettings,
  WeaponId,
} from '../types';

export const PROFILE_SCHEMA_VERSION = 2;
const STORAGE_KEY = 'meridian_static_line_profile_v1';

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
  voiceCallouts: true,
  showTelemetry: false,
};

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
    totalKills: 0,
    totalDeaths: 0,
    totalHeadshots: 0,
    matchesPlayed: 0,
    wins: 0,
    longestKillstreak: 0,
    highestWave: 0,
    weaponKills: {} as Partial<Record<WeaponId, number>>,
  };
}

export function createDefaultProfile(): SavedProfile {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    callsign: 'OPERATOR-01',
    loadouts: [cloneDefaultLoadout(0), cloneDefaultLoadout(1), cloneDefaultLoadout(2)],
    activeLoadoutIndex: 0,
    career: createDefaultCareer(),
    settings: { ...DEFAULT_SETTINGS },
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
  };
}

/**
 * Validates, clamps, and migrates any raw parsed JSON profile (including legacy v1 saves)
 * into a safe v2 SavedProfile. Pure function suitable for deterministic unit tests.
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
    voiceCallouts:
      typeof rawSettings.voiceCallouts === 'boolean' ? rawSettings.voiceCallouts : DEFAULT_SETTINGS.voiceCallouts,
    showTelemetry:
      typeof rawSettings.showTelemetry === 'boolean' ? rawSettings.showTelemetry : DEFAULT_SETTINGS.showTelemetry,
  };

  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    callsign,
    loadouts,
    activeLoadoutIndex,
    career: {
      xp,
      rank: Math.max(1, computedRank),
      totalKills: nonNegInt(rawCareer.totalKills, 0),
      totalDeaths: nonNegInt(rawCareer.totalDeaths, 0),
      totalHeadshots: nonNegInt(rawCareer.totalHeadshots, 0),
      matchesPlayed: nonNegInt(rawCareer.matchesPlayed, 0),
      wins: nonNegInt(rawCareer.wins, 0),
      longestKillstreak: nonNegInt(rawCareer.longestKillstreak, 0),
      highestWave: nonNegInt(rawCareer.highestWave, 0),
      weaponKills,
    },
    settings,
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

export function saveProfile(profile: SavedProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...profile, schemaVersion: PROFILE_SCHEMA_VERSION })
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function applyMatchToProfile(
  profile: SavedProfile,
  summary: Pick<
    MatchSummaryData,
    'victory' | 'playerKills' | 'playerDeaths' | 'playerHeadshots' | 'playerLongestStreak' | 'waveReached' | 'xpEarned'
  >,
  weaponKillsDelta: Partial<Record<string, number>>
): SavedProfile {
  const newXp = profile.career.xp + Math.max(0, Math.round(summary.xpEarned));
  const newRank = computeRankFromXp(newXp);
  const updatedWeaponKills = { ...profile.career.weaponKills };
  for (const [k, v] of Object.entries(weaponKillsDelta)) {
    if (!VALID_WEAPON_IDS.has(k)) continue;
    const id = k as WeaponId;
    updatedWeaponKills[id] = (updatedWeaponKills[id] ?? 0) + Math.max(0, Math.floor(v ?? 0));
  }
  const updated: SavedProfile = {
    ...profile,
    schemaVersion: PROFILE_SCHEMA_VERSION,
    career: {
      xp: newXp,
      rank: newRank,
      totalKills: profile.career.totalKills + Math.max(0, summary.playerKills),
      totalDeaths: profile.career.totalDeaths + Math.max(0, summary.playerDeaths),
      totalHeadshots: profile.career.totalHeadshots + Math.max(0, summary.playerHeadshots),
      matchesPlayed: profile.career.matchesPlayed + 1,
      wins: profile.career.wins + (summary.victory ? 1 : 0),
      longestKillstreak: Math.max(profile.career.longestKillstreak, summary.playerLongestStreak),
      highestWave: Math.max(profile.career.highestWave, summary.waveReached),
      weaponKills: updatedWeaponKills,
    },
  };
  saveProfile(updated);
  return updated;
}

/**
 * Resets ONLY career statistics & weapon kill counts while preserving custom
 * loadouts, active loadout slot, settings, and operator callsign.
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
