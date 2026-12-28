import { DEFAULT_LOADOUTS, computeRankFromXp } from '../data/weapons';
import { MatchSummaryData, SavedProfile, UserSettings } from '../types';

const STORAGE_KEY = 'meridian_static_line_profile_v1';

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

export function createDefaultProfile(): SavedProfile {
  return {
    callsign: 'OPERATOR-01',
    loadouts: [
      { ...DEFAULT_LOADOUTS[0], attachments: { ...DEFAULT_LOADOUTS[0].attachments }, perks: [...DEFAULT_LOADOUTS[0].perks] },
      { ...DEFAULT_LOADOUTS[1], attachments: { ...DEFAULT_LOADOUTS[1].attachments }, perks: [...DEFAULT_LOADOUTS[1].perks] },
      { ...DEFAULT_LOADOUTS[2], attachments: { ...DEFAULT_LOADOUTS[2].attachments }, perks: [...DEFAULT_LOADOUTS[2].perks] },
    ],
    activeLoadoutIndex: 0,
    career: {
      xp: 0,
      rank: 1,
      totalKills: 0,
      totalDeaths: 0,
      totalHeadshots: 0,
      matchesPlayed: 0,
      wins: 0,
      longestKillstreak: 0,
      highestWave: 0,
      weaponKills: {},
    },
    settings: { ...DEFAULT_SETTINGS },
  };
}

export function loadProfile(): SavedProfile {
  if (typeof window === 'undefined') return createDefaultProfile();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<SavedProfile>;
    const base = createDefaultProfile();
    return {
      callsign: typeof parsed.callsign === 'string' && parsed.callsign.trim() ? parsed.callsign.slice(0, 18) : base.callsign,
      loadouts:
        Array.isArray(parsed.loadouts) && parsed.loadouts.length === 3
          ? (parsed.loadouts as SavedProfile['loadouts'])
          : base.loadouts,
      activeLoadoutIndex:
        typeof parsed.activeLoadoutIndex === 'number' && parsed.activeLoadoutIndex >= 0 && parsed.activeLoadoutIndex < 3
          ? parsed.activeLoadoutIndex
          : 0,
      career: {
        ...base.career,
        ...(parsed.career ?? {}),
        weaponKills: { ...(parsed.career?.weaponKills ?? {}) },
      },
      settings: {
        ...base.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: SavedProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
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
    const id = k as keyof typeof updatedWeaponKills;
    updatedWeaponKills[id] = (updatedWeaponKills[id] ?? 0) + (v ?? 0);
  }
  const updated: SavedProfile = {
    ...profile,
    career: {
      xp: newXp,
      rank: newRank,
      totalKills: profile.career.totalKills + summary.playerKills,
      totalDeaths: profile.career.totalDeaths + summary.playerDeaths,
      totalHeadshots: profile.career.totalHeadshots + summary.playerHeadshots,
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

export function resetCareerProfile(): SavedProfile {
  const fresh = createDefaultProfile();
  saveProfile(fresh);
  return fresh;
}
