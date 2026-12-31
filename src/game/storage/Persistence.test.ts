import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROFILE_SCHEMA_VERSION,
  applyMatchToProfile,
  applyPrestigeReset,
  computeMasteryStars,
  createDailyContracts,
  createDefaultProfile,
  getTodayUtcIso,
  resetCareerProfile,
  saveProfile,
  upsertRangeBestScore,
  validateAndMigrateProfile,
} from './Persistence';

test('validateAndMigrateProfile upgrades legacy v1 profile safely', () => {
  const legacy = {
    callsign: '  viper-07  ',
    activeLoadoutIndex: 2,
    career: {
      xp: 2500,
      rank: 1, // intentionally stale
      totalKills: 42,
      totalDeaths: 18,
      weaponKills: { ar41_vexor: 30, fake_gun: 99 },
    },
    settings: {
      mouseSensitivity: 99, // out of range -> clamp to 3.0
      baseFov: 50, // out of range -> clamp to 70
      defaultCameraMode: 'INVALID',
      graphicsQuality: 'ultra',
      masterVolume: -0.5, // clamp to 0
    },
  };

  const migrated = validateAndMigrateProfile(legacy);
  assert.equal(migrated.schemaVersion, PROFILE_SCHEMA_VERSION);
  assert.equal(migrated.callsign, 'VIPER-07');
  assert.equal(migrated.activeLoadoutIndex, 2);
  assert.equal(migrated.career.totalKills, 42);
  assert.equal(migrated.career.weaponKills.ar41_vexor, 30);
  assert.equal((migrated.career.weaponKills as Record<string, number>).fake_gun, undefined);
  assert.ok(migrated.career.rank > 1);
  assert.equal(migrated.settings.mouseSensitivity, 3.0);
  assert.equal(migrated.settings.baseFov, 70);
  assert.equal(migrated.settings.defaultCameraMode, 'FPP');
  assert.equal(migrated.settings.graphicsQuality, 'ultra');
  assert.equal(migrated.settings.masterVolume, 0);
  assert.equal(migrated.loadouts.length, 3);
});

test('validateAndMigrateProfile recovers gracefully from malformed payloads', () => {
  const fallback = validateAndMigrateProfile(null);
  assert.equal(fallback.callsign, 'OPERATOR-01');
  assert.equal(fallback.loadouts.length, 3);
  assert.equal(fallback.career.rank, 1);
});

test('resetCareerProfile clears career stats while preserving callsign, loadouts, and settings', () => {
  const profile = createDefaultProfile();
  profile.callsign = 'NOMAD-4';
  profile.activeLoadoutIndex = 1;
  profile.loadouts[1].name = 'CUSTOM BREACH';
  profile.settings.baseFov = 95;
  profile.settings.showTelemetry = true;

  const { profile: progressed } = applyMatchToProfile(
    profile,
    {
      victory: true,
      mode: 'TDM',
      mapId: 'drydock',
      playerKills: 18,
      playerDeaths: 4,
      playerHeadshots: 6,
      playerLongestStreak: 7,
      waveReached: 3,
      xpEarned: 1200,
    },
    { ar41_vexor: 14 }
  );

  assert.equal(progressed.career.totalKills, 18);
  assert.equal(progressed.career.wins, 1);
  assert.equal(progressed.schemaVersion, PROFILE_SCHEMA_VERSION);

  const reset = resetCareerProfile(progressed);
  assert.equal(reset.career.totalKills, 0);
  assert.equal(reset.career.xp, 0);
  assert.equal(reset.career.rank, 1);
  assert.deepEqual(reset.career.weaponKills, {});
  assert.deepEqual(reset.career.survivalHighScores, []);

  // Preserved user configuration
  assert.equal(reset.callsign, 'NOMAD-4');
  assert.equal(reset.activeLoadoutIndex, 1);
  assert.equal(reset.loadouts[1].name, 'CUSTOM BREACH');
  assert.equal(reset.settings.baseFov, 95);
  assert.equal(reset.settings.showTelemetry, true);
});

test('validateAndMigrateProfile upgrades v2 profile to v3 with sanitized accessibility, mixer, crosshair, keybinds, and leaderboard', () => {
  const v2 = {
    schemaVersion: 2,
    callsign: 'ECHO-3',
    career: {
      xp: 900,
      totalKills: 42,
      totalHeadshots: 16,
      wins: 3,
      highestWave: 6,
      survivalHighScores: [
        { mapId: 'drydock', wave: 3, kills: 20, dateIso: '2026-01-01' },
        { mapId: 'invalid_map', wave: 99, kills: 999, dateIso: '2026-01-01' },
        { mapId: 'relay', wave: 6, kills: 44, dateIso: '2026-02-01' },
      ],
    },
    settings: {
      colorblindMode: 'deuteranopia',
      hudScale: 5.0,
      screenShakeScale: -1,
      ambientVolume: 1.8,
      uiVolume: 0.4,
      voiceVolume: 0.5,
      crosshair: { style: 't_shape', gap: 99, thickness: 0, opacity: 0.1, color: 'not-a-hex' },
      keybinds: { reload: 'KeyE', interact: 'bad key!!' },
    },
  };

  const migrated = validateAndMigrateProfile(v2);
  assert.equal(migrated.schemaVersion, PROFILE_SCHEMA_VERSION);
  assert.equal(migrated.settings.colorblindMode, 'deuteranopia');
  assert.equal(migrated.settings.hudScale, 1.25);
  assert.equal(migrated.settings.screenShakeScale, 0);
  assert.equal(migrated.settings.ambientVolume, 1);
  assert.equal(migrated.settings.uiVolume, 0.4);
  assert.equal(migrated.settings.voiceVolume, 0.5);
  assert.equal(migrated.settings.crosshair.style, 't_shape');
  assert.equal(migrated.settings.crosshair.gap, 16);
  assert.equal(migrated.settings.crosshair.thickness, 1);
  assert.equal(migrated.settings.crosshair.opacity, 0.25);
  assert.equal(migrated.settings.crosshair.color, '#f8fafc');
  assert.equal(migrated.settings.keybinds.reload, 'KeyE');
  assert.equal(migrated.settings.keybinds.interact, 'KeyT');

  assert.equal(migrated.career.survivalHighScores.length, 2);
  assert.equal(migrated.career.survivalHighScores[0].mapId, 'relay');
  assert.ok(migrated.career.challenges.every((c) => c.completed));
});

test('applyMatchToProfile grants challenge xpReward once on false -> true and guards NaN/Infinity', () => {
  const base = createDefaultProfile();
  const res1 = applyMatchToProfile(
    base,
    {
      victory: true,
      mode: 'TDM',
      mapId: 'drydock',
      playerKills: 42,
      playerDeaths: Number.NaN,
      playerHeadshots: 15,
      playerLongestStreak: Number.POSITIVE_INFINITY,
      waveReached: 1.9,
      xpEarned: 500,
    },
    { ar41_vexor: 10.7, pistol_kestrel45: Number.NaN }
  );

  // c_headshots (600) + c_elims (850) = 1450 bonus XP (+ any completed daily contracts)
  assert.equal(res1.challengeXpAwarded, 1450);
  assert.equal(res1.newlyCompletedChallenges.length, 2);
  assert.equal(res1.profile.career.xp, 500 + 1450 + res1.dailyXpAwarded);
  assert.equal(res1.profile.career.totalDeaths, 0);
  assert.equal(res1.profile.career.longestKillstreak, 0);
  assert.equal(res1.profile.career.highestWave, 1);
  assert.equal(res1.profile.career.weaponKills.ar41_vexor, 10);
  assert.equal(res1.profile.career.weaponKills.pistol_kestrel45, 0);

  // Second match should NOT double-award already completed challenges
  const res2 = applyMatchToProfile(
    res1.profile,
    {
      victory: false,
      mode: 'TDM',
      mapId: 'drydock',
      playerKills: 5,
      playerDeaths: 2,
      playerHeadshots: 2,
      playerLongestStreak: 3,
      waveReached: 0,
      xpEarned: 200,
    },
    {}
  );
  assert.equal(res2.challengeXpAwarded, 0);
  assert.equal(res2.newlyCompletedChallenges.length, 0);
  assert.equal(res2.profile.career.xp, res1.profile.career.xp + 200);
});

test('validateAndMigrateProfile migrates legacy duplicate KeyV/KeyF binds, rejects duplicate overrides, and preserves completed challenge flags', () => {
  const legacy = {
    schemaVersion: 3,
    career: {
      totalKills: 5,
      challenges: [{ id: 'c_elims', completed: true, progress: 40 }],
    },
    settings: {
      keybinds: {
        melee: 'KeyV',
        toggleCamera: 'KeyV',
        interact: 'KeyF',
        reload: 'KeyG',
        grenade: 'KeyG',
      },
    },
  };

  const migrated = validateAndMigrateProfile(legacy);
  assert.equal(migrated.settings.keybinds.melee, 'KeyF');
  assert.equal(migrated.settings.keybinds.interact, 'KeyT');
  assert.equal(migrated.settings.keybinds.toggleCamera, 'KeyV');
  // grenade owns its default KeyG, so colliding non-default reload override falls back to KeyR
  assert.equal(migrated.settings.keybinds.grenade, 'KeyG');
  assert.equal(migrated.settings.keybinds.reload, 'KeyR');

  const elims = migrated.career.challenges.find((c) => c.id === 'c_elims');
  assert.equal(elims?.completed, true);
  assert.equal(elims?.progress, elims?.goal);
});

test('saveProfile returns structured failure result outside browser context', () => {
  const res = saveProfile(createDefaultProfile());
  assert.equal(res.ok, false);
  assert.equal(typeof res.error, 'string');
});

test('validateAndMigrateProfile upgrades v3 to v4 with breakwater scores, weaponStats, and gamepad settings', () => {
  const v3 = {
    schemaVersion: 3,
    callsign: 'COAST-9',
    career: {
      totalKills: 12,
      weaponStats: {
        ar41_vexor: { shots: 100, hits: 32, headshots: 8, kills: 12 },
        bad_id: { shots: 50, hits: 50, headshots: 50, kills: 50 },
      },
      survivalHighScores: [
        { mapId: 'breakwater', wave: 7, kills: 51, dateIso: '2026-06-01' },
      ],
      rangeBestScores: [
        { drillId: 'flick', score: 24, accuracyPct: 80, dateIso: '2026-06-01' },
        { drillId: 'invalid', score: 99, accuracyPct: 100, dateIso: '2026-06-01' },
      ],
    },
    settings: {
      gamepadEnabled: false,
      gamepadSensitivity: 9.0,
    },
  };
  const migrated = validateAndMigrateProfile(v3);
  assert.equal(migrated.schemaVersion, PROFILE_SCHEMA_VERSION);
  assert.equal(migrated.settings.gamepadEnabled, false);
  assert.equal(migrated.settings.gamepadSensitivity, 3.0);
  assert.equal(migrated.career.survivalHighScores[0]?.mapId, 'breakwater');
  assert.equal(migrated.career.weaponStats?.ar41_vexor?.hits, 32);
  assert.equal((migrated.career.weaponStats as Record<string, unknown>).bad_id, undefined);
  assert.equal(migrated.career.rangeBestScores?.length, 1);

  const improved = upsertRangeBestScore(migrated, {
    drillId: 'flick',
    score: 31,
    accuracyPct: 90,
    dateIso: '2026-06-02',
  });
  assert.equal(improved.isNewBest, true);
  assert.equal(improved.profile.career.rangeBestScores?.[0]?.score, 31);
  assert.equal(improved.profile.career.rangeBestScores?.length, 1);

  const worse = upsertRangeBestScore(improved.profile, {
    drillId: 'flick',
    score: 10,
    accuracyPct: 40,
    dateIso: '2026-06-03',
  });
  assert.equal(worse.isNewBest, false);
  assert.equal(worse.profile.career.rangeBestScores?.[0]?.score, 31);
});

test('validateAndMigrateProfile upgrades v4 to v5 with wear, reticle, mapStats, medals, savedReplays, and prestige reset', () => {
  const v4 = {
    schemaVersion: 4,
    callsign: 'MERIDIAN-V5',
    loadouts: [
      {
        name: 'PRIMARY',
        primaryWeapon: 'ar41_vexor',
        secondaryWeapon: 'pistol_kestrel45',
        camo: 'matte_carbon',
        weaponWear: 1.7,
        reticleShape: 'chevron',
        reticleColor: '#22d3ee',
        tactical: 'flash',
        attachments: { optic: 'iron', muzzle: 'standard', barrel: 'standard', underbarrel: 'none', magazine: 'standard' },
      },
    ],
    career: {
      rank: 12,
      xp: 12500,
      prestige: 1,
      mapStats: {
        drydock: { matches: 5, wins: 3, kills: 42, deaths: 19 },
        invalid_map: { matches: 9, wins: 9, kills: 9, deaths: 9 },
      },
      medals: ['VANGUARD_5', 123],
    },
    savedReplays: [
      { id: 'rpl_1', mode: 'TDM', mapId: 'drydock', dateIso: '2026-12-01', durationSec: 120, playerKills: 14, playerDeaths: 4, victory: true },
    ],
  };

  const migrated = validateAndMigrateProfile(v4);
  assert.equal(migrated.schemaVersion, PROFILE_SCHEMA_VERSION);
  assert.equal(migrated.loadouts[0].weaponWear, 1);
  assert.equal(migrated.loadouts[0].reticleShape, 'chevron');
  assert.equal(migrated.loadouts[0].reticleColor, '#22d3ee');
  assert.equal(migrated.career.mapStats?.drydock?.wins, 3);
  assert.equal((migrated.career.mapStats as Record<string, unknown>).invalid_map, undefined);
  assert.deepEqual(migrated.career.medals, ['VANGUARD_5']);
  assert.equal(migrated.savedReplays?.length, 1);

  const matchRes = applyMatchToProfile(
    migrated,
    {
      victory: true,
      mode: 'GUNGAME',
      mapId: 'breakwater',
      playerKills: 11,
      playerDeaths: 0,
      playerHeadshots: 6,
      playerLongestStreak: 11,
      waveReached: 0,
      xpEarned: 1500,
    },
    {}
  );
  assert.ok(matchRes.profile.career.medals?.includes('UNSTOPPABLE_10'));
  assert.ok(matchRes.profile.career.medals?.includes('DEADEYE'));
  assert.ok(matchRes.profile.career.medals?.includes('UNTOUCHED'));
  assert.ok(matchRes.profile.career.medals?.includes('ESCALATION_MASTER'));
  assert.equal(matchRes.profile.career.mapStats?.breakwater?.wins, 1);

  const prestiged = applyPrestigeReset(matchRes.profile);
  assert.equal(prestiged.career.prestige, 2);
  assert.equal(prestiged.career.rank, 1);
  assert.equal(prestiged.career.xp, 0);
  assert.equal(prestiged.loadouts[0].reticleShape, 'chevron');
});

test('createDailyContracts is deterministic per UTC date and computeMasteryStars caps at 5', () => {
  const d1a = createDailyContracts('2026-12-31');
  const d1b = createDailyContracts('2026-12-31');
  const d2 = createDailyContracts('2027-01-01');
  assert.equal(d1a.length, 3);
  assert.deepEqual(d1a, d1b);
  assert.notDeepEqual(
    d1a.map((c) => c.id),
    d2.map((c) => c.id)
  );
  assert.equal(new Set(d1a.map((c) => c.id)).size, 3);

  assert.equal(computeMasteryStars(0), 0);
  assert.equal(computeMasteryStars(24), 0);
  assert.equal(computeMasteryStars(25), 1);
  assert.equal(computeMasteryStars(75), 3);
  assert.equal(computeMasteryStars(999), 5);
});

test('validateAndMigrateProfile upgrades v5 to v6 with modeStats, weaponMasteryStars, and stale daily contract refresh', () => {
  const v5 = {
    schemaVersion: 5,
    callsign: 'WARDEN-V6',
    career: {
      weaponKills: { ar41_vexor: 52, sr_monolith8: 25 },
      modeStats: {
        TDM: { matches: 4, wins: 3, kills: 40 },
        INVALID_MODE: { matches: 9, wins: 9, kills: 9 },
      },
      dailyContracts: [
        { id: 'old_1', dateUtc: '1999-01-01', label: 'Old', metric: 'kills', progress: 5, goal: 10, xpReward: 300, completed: false },
      ],
    },
  };

  const migrated = validateAndMigrateProfile(v5);
  assert.equal(migrated.schemaVersion, 6);
  assert.equal(migrated.career.weaponMasteryStars?.ar41_vexor, 2);
  assert.equal(migrated.career.weaponMasteryStars?.sr_monolith8, 1);
  assert.equal(migrated.career.modeStats?.TDM?.wins, 3);
  assert.equal((migrated.career.modeStats as Record<string, unknown>).INVALID_MODE, undefined);
  assert.equal(migrated.career.dailyContracts?.length, 3);
  assert.equal(migrated.career.dailyContracts?.[0]?.dateUtc, getTodayUtcIso());
  assert.equal(migrated.career.dailyContracts?.[0]?.completed, false);

  const afterMatch = applyMatchToProfile(
    migrated,
    {
      victory: true,
      mode: 'SEARCH',
      mapId: 'drydock',
      playerKills: 25,
      playerDeaths: 2,
      playerHeadshots: 8,
      playerLongestStreak: 6,
      waveReached: 0,
      xpEarned: 600,
    },
    { ar41_vexor: 25 }
  );
  assert.equal(afterMatch.profile.career.modeStats?.SEARCH?.wins, 1);
  assert.equal(afterMatch.profile.career.modeStats?.SEARCH?.kills, 25);
  assert.equal(afterMatch.profile.career.weaponMasteryStars?.ar41_vexor, 3);
  assert.ok(afterMatch.dailyXpAwarded > 0);
  // Second match does not re-award already completed daily contracts
  const second = applyMatchToProfile(
    afterMatch.profile,
    {
      victory: true,
      mode: 'SEARCH',
      mapId: 'drydock',
      playerKills: 25,
      playerDeaths: 1,
      playerHeadshots: 8,
      playerLongestStreak: 5,
      waveReached: 0,
      xpEarned: 600,
    },
    {}
  );
  assert.equal(second.dailyXpAwarded, 0);
});

