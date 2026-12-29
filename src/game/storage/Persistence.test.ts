import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROFILE_SCHEMA_VERSION,
  applyMatchToProfile,
  createDefaultProfile,
  resetCareerProfile,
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

  const progressed = applyMatchToProfile(
    profile,
    {
      victory: true,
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

  const reset = resetCareerProfile(progressed);
  assert.equal(reset.career.totalKills, 0);
  assert.equal(reset.career.xp, 0);
  assert.equal(reset.career.rank, 1);
  assert.deepEqual(reset.career.weaponKills, {});

  // Preserved user configuration
  assert.equal(reset.callsign, 'NOMAD-4');
  assert.equal(reset.activeLoadoutIndex, 1);
  assert.equal(reset.loadouts[1].name, 'CUSTOM BREACH');
  assert.equal(reset.settings.baseFov, 95);
  assert.equal(reset.settings.showTelemetry, true);
});
