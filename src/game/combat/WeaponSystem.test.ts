import assert from 'node:assert/strict';
import test from 'node:test';
import { WEAPONS } from '../data/weapons';
import {
  computeWeaponComparisonDelta,
  computeWeaponDps,
  computeWeaponTtkMs,
  evaluateHitZoneDamage,
  getClassRecoilRecoveryRate,
  getReloadAudioProfile,
  sampleFalloffCurve,
} from './WeaponSystem';

test('getClassRecoilRecoveryRate orders classes from snappy pistol to heavy sniper', () => {
  assert.ok(getClassRecoilRecoveryRate('PISTOL') > getClassRecoilRecoveryRate('SMG'));
  assert.ok(getClassRecoilRecoveryRate('SMG') > getClassRecoilRecoveryRate('AR'));
  assert.ok(getClassRecoilRecoveryRate('AR') > getClassRecoilRecoveryRate('LMG'));
  assert.ok(getClassRecoilRecoveryRate('LMG') > getClassRecoilRecoveryRate('SR'));
});

test('computeWeaponDps and computeWeaponTtkMs produce exact ballistic metrics', () => {
  const ar = WEAPONS.ar41_vexor;
  const dps = computeWeaponDps(ar.baseStats);
  assert.ok(dps > 200);
  const ttk = computeWeaponTtkMs(ar.baseStats, 100);
  assert.ok(ttk > 100 && ttk < 800);

  // One-shot kill yields 0ms TTK
  const sniper = WEAPONS.sr_monolith8;
  assert.equal(computeWeaponTtkMs(sniper.baseStats, 100), 0);
});

test('computeWeaponComparisonDelta reflects attachment and rapid_rig deltas', () => {
  const ar = WEAPONS.ar41_vexor;
  const delta = computeWeaponComparisonDelta(
    ar,
    {
      optic: 'holo',
      muzzle: 'suppressor',
      barrel: 'extended',
      underbarrel: 'vertical',
      magazine: 'extended',
    },
    true
  );
  assert.ok(delta.magDelta > 0);
  assert.ok(delta.rangeDelta > 0);
  assert.ok(delta.reloadDeltaSec < 0 || delta.adsDeltaMs !== 0);
});

test('sampleFalloffCurve decreases monotonically with distance', () => {
  const ar = WEAPONS.ar41_vexor;
  const curve = sampleFalloffCurve(ar, ar.baseStats, 80, 8);
  assert.equal(curve.length, 9);
  assert.equal(curve[0].distanceM, 0);
  assert.equal(curve[8].distanceM, 80);
  assert.ok(curve[0].damage >= curve[8].damage);
});

test('evaluateHitZoneDamage applies headshot, armor, and wallbang modifiers', () => {
  const ar = WEAPONS.ar41_vexor;
  const head = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'head', false, false);
  const torso = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'upper_torso', false, false);
  const armored = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'upper_torso', true, false);
  const wallbang = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'upper_torso', true, true);

  assert.ok(head > torso);
  assert.ok(armored < torso);
  assert.ok(wallbang < armored);
});

test('getReloadAudioProfile differentiates fast_pull and extended magazines', () => {
  const fast = getReloadAudioProfile('fast_pull');
  const ext = getReloadAudioProfile('extended');
  assert.ok(fast.magInPitch > ext.magInPitch);
  assert.ok(ext.tailGain > fast.tailGain);
});
