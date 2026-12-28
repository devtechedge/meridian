import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRankFromXp,
  computeWeaponDamageAtDistance,
  computeWeaponStats,
  getXpForRank,
  isCamoUnlocked,
  WEAPONS,
} from './weapons';

test('computeWeaponStats applies attachments and Fast Hands perk correctly', () => {
  const base = computeWeaponStats('ar41_vexor', {
    optic: 'iron',
    muzzle: 'standard',
    barrel: 'standard',
    underbarrel: 'none',
    magazine: 'standard',
  });
  const modded = computeWeaponStats(
    'ar41_vexor',
    {
      optic: 'acog',
      muzzle: 'suppressor',
      barrel: 'extended',
      underbarrel: 'laser',
      magazine: 'extended',
    },
    true
  );
  assert.equal(modded.suppressed, true);
  assert.equal(modded.hasLaser, true);
  assert.ok(modded.magSize > base.magSize);
  assert.ok(modded.range > base.range);
  assert.ok(modded.reloadTimeSec < base.reloadTimeSec * 1.15);
});

test('damage dropoff interpolates cleanly between dropStart and dropEnd', () => {
  const def = WEAPONS.ar41_vexor;
  const stats = def.baseStats;
  assert.equal(computeWeaponDamageAtDistance(def, stats, 5), stats.damage);
  assert.ok(computeWeaponDamageAtDistance(def, stats, 80) < stats.damage);
  assert.ok(computeWeaponDamageAtDistance(def, stats, 35) < stats.damage);
});

test('camo unlock thresholds and rank progression work deterministically', () => {
  assert.equal(isCamoUnlocked('matte_carbon', 0), true);
  assert.equal(isCamoUnlocked('gold_meridian', 50), false);
  assert.equal(isCamoUnlocked('gold_meridian', 120), true);
  assert.equal(computeRankFromXp(0), 1);
  assert.equal(computeRankFromXp(getXpForRank(5)), 5);
  assert.equal(computeRankFromXp(9999999), 55);
});
