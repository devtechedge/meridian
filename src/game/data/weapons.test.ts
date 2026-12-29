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

test('range attachments shift live damage falloff distances directly', () => {
  const def = WEAPONS.ar41_vexor;
  const extended = computeWeaponStats('ar41_vexor', {
    optic: 'iron',
    muzzle: 'standard',
    barrel: 'extended',
    underbarrel: 'none',
    magazine: 'standard',
  });
  const suppressedCqb = computeWeaponStats('ar41_vexor', {
    optic: 'iron',
    muzzle: 'suppressor',
    barrel: 'cqb',
    underbarrel: 'none',
    magazine: 'standard',
  });
  assert.ok(extended.range > suppressedCqb.range);
  assert.ok(
    computeWeaponDamageAtDistance(def, extended, 30) >
      computeWeaponDamageAtDistance(def, suppressedCqb, 30)
  );
});

test('attachments modify bulletVelocity, adsSpread, wallbangMultiplier, and clamp penetrationPower', () => {
  const base = computeWeaponStats('ar41_vexor', {
    optic: 'iron',
    muzzle: 'standard',
    barrel: 'standard',
    underbarrel: 'none',
    magazine: 'standard',
  });
  const heavy = computeWeaponStats('ar41_vexor', {
    optic: 'acog',
    muzzle: 'muzzle_brake',
    barrel: 'extended',
    underbarrel: 'vertical',
    magazine: 'hv_armor',
  });
  const cqbSub = computeWeaponStats('smg7_whisper', {
    optic: 'iron',
    muzzle: 'suppressor',
    barrel: 'cqb',
    underbarrel: 'none',
    magazine: 'standard',
  });

  assert.ok(heavy.bulletVelocity > base.bulletVelocity);
  assert.ok(heavy.adsSpread <= base.adsSpread);
  assert.ok(heavy.adsSpread >= 0.02);
  assert.ok(heavy.wallbangMultiplier > base.wallbangMultiplier);
  assert.ok(cqbSub.penetrationPower >= 0 && cqbSub.penetrationPower <= 1);
  assert.ok(cqbSub.wallbangMultiplier >= 0.1 && cqbSub.wallbangMultiplier <= 1.0);
});

