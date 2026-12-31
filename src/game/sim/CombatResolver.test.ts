import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addNearMissSuppression,
  attributeKillAssists,
  computeShockwaveDamage,
  getFireModeModifiers,
  resolveShotDamage,
  stepSuppression,
} from './CombatResolver';

test('resolveShotDamage respects falloff, hit-zone multipliers, wallbang, and armor absorption', () => {
  const unarmored = resolveShotDamage({
    baseDamage: 30,
    distanceM: 10,
    dropStartM: 25,
    dropEndM: 60,
    minDamageRatio: 0.65,
    hitZone: 'head',
    headshotMult: 1.5,
    upperTorsoMult: 1.0,
    lowerTorsoMult: 0.9,
    limbMult: 0.8,
    armorMultiplier: 1.0,
    targetArmor: 0,
  });
  assert.equal(unarmored.hpDamage, 45);
  assert.equal(unarmored.armorDamage, 0);

  const armored = resolveShotDamage({
    baseDamage: 30,
    distanceM: 50,
    dropStartM: 25,
    dropEndM: 60,
    minDamageRatio: 0.65,
    hitZone: 'upper_torso',
    headshotMult: 1.5,
    upperTorsoMult: 1.0,
    lowerTorsoMult: 0.9,
    limbMult: 0.8,
    armorMultiplier: 1.0,
    targetArmor: 50,
    wallbangMult: 0.75,
  });
  assert.ok(armored.armorDamage > 0);
  assert.ok(armored.hpDamage < unarmored.hpDamage);
});

test('suppression, fire modes, shockwave falloff, and kill assists behave deterministically', () => {
  const s1 = addNearMissSuppression(0, 1.0, 35);
  assert.ok(s1 > 0);
  assert.ok(stepSuppression(s1, 0.5) < s1);

  assert.ok(getFireModeModifiers('semi').recoilMult < getFireModeModifiers('auto').recoilMult);
  assert.ok(computeShockwaveDamage(1, 8, 120) > computeShockwaveDamage(5, 8, 120));
  assert.equal(computeShockwaveDamage(9, 8, 120), 0);

  const assists = attributeKillAssists(
    [
      { attackerId: 'a1', damage: 28, timestamp: 10 },
      { attackerId: 'a2', damage: 10, timestamp: 10 },
      { attackerId: 'killer', damage: 60, timestamp: 12 },
    ],
    'killer',
    13
  );
  assert.deepEqual(assists, ['a1']);
});
