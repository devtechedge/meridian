import assert from 'node:assert/strict';
import test from 'node:test';
import { WEAPONS } from '../data/weapons';
import {
  computeSustainedDps,
  computeWeaponComparisonDelta,
  computeWeaponDps,
  computeWeaponTtkMs,
  evaluateHitZoneDamage,
  formatTtkLabel,
  getClassRecoilRecoveryRate,
  getRecoilProfile,
  getReloadAudioProfile,
  sampleFalloffCurve,
} from './WeaponSystem';

test('getClassRecoilRecoveryRate orders classes from snappy pistol to heavy sniper', () => {
  assert.ok(getClassRecoilRecoveryRate('PISTOL') > getClassRecoilRecoveryRate('SMG'));
  assert.ok(getClassRecoilRecoveryRate('SMG') > getClassRecoilRecoveryRate('AR'));
  assert.ok(getClassRecoilRecoveryRate('AR') > getClassRecoilRecoveryRate('LMG'));
  assert.ok(getClassRecoilRecoveryRate('LMG') > getClassRecoilRecoveryRate('SR'));
});

test('getRecoilProfile differentiates vertical vs horizontal recovery and attachments', () => {
  const base = getRecoilProfile('AR');
  const braced = getRecoilProfile('AR', {
    muzzle: 'compensator',
    underbarrel: 'vertical',
  });
  assert.ok(base.verticalRecovery > 0 && base.horizontalRecovery > 0);
  assert.ok(braced.verticalRecovery >= base.verticalRecovery);
  assert.ok(braced.firstShotKickMult <= base.firstShotKickMult);
});

test('computeWeaponDps, sustained DPS, and computeWeaponTtkMs agree on zone multipliers and burst delay', () => {
  const ar = WEAPONS.ar41_vexor;
  const dps = computeWeaponDps(ar.baseStats, ar, 'upper_torso');
  const sustained = computeSustainedDps(ar.baseStats, ar, 'upper_torso');
  assert.ok(dps > 200);
  assert.ok(sustained > 0 && sustained < dps);

  const ttk = computeWeaponTtkMs(ar.baseStats, 100, ar, 'upper_torso');
  assert.ok(ttk > 100 && ttk < 800);

  // Burst weapon (BR-19) accounts for burst delay in DPS/TTK
  const br = WEAPONS.br19_halcyon;
  const brBurstDps = computeWeaponDps(br.baseStats, br, 'upper_torso');
  const brRawTorsoDps = (br.baseStats.damage * br.upperTorsoMultiplier * br.baseStats.fireRateRpm) / 60;
  assert.ok(brBurstDps < brRawTorsoDps);

  // One-shot kill yields 0ms TTK and INSTANT label
  const sniper = WEAPONS.sr_monolith8;
  assert.equal(computeWeaponTtkMs(sniper.baseStats, 100, sniper, 'head'), 0);
  assert.equal(formatTtkLabel(0), 'INSTANT');
  assert.match(formatTtkLabel(240), /240/);
});

test('computeWeaponComparisonDelta reflects attachment, sustained DPS, and ttkLabel deltas', () => {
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
  assert.ok(delta.sustainedDps > 0 && delta.baseSustainedDps > 0);
  assert.ok(delta.ttkLabel.length > 0 && delta.baseTtkLabel.length > 0);
});

test('sampleFalloffCurve includes exact effective dropStart and dropEnd knees and decreases monotonically', () => {
  const ar = WEAPONS.ar41_vexor;
  const curve = sampleFalloffCurve(ar, ar.baseStats, 80, 8, 'upper_torso');
  assert.equal(curve[0].distanceM, 0);
  assert.equal(curve[curve.length - 1].distanceM, 80);
  assert.ok(curve.some((p) => Math.abs(p.distanceM - ar.damageDropStart) < 0.06));
  assert.ok(curve.some((p) => Math.abs(p.distanceM - ar.damageDropEnd) < 0.06));
  for (let i = 1; i < curve.length; i++) {
    assert.ok(curve[i].distanceM >= curve[i - 1].distanceM);
    assert.ok(curve[i].damage <= curve[i - 1].damage);
  }
});

test('evaluateHitZoneDamage applies balanced helmet mitigation and wallbang limb floor', () => {
  const ar = WEAPONS.ar41_vexor;
  const head = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'head', false, false);
  const headHelm = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'head', true, false);
  const torso = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'upper_torso', false, false);
  const armored = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'upper_torso', true, false);
  const wallbang = evaluateHitZoneDamage(ar, ar.baseStats, 10, 'upper_torso', true, true);
  const limbWallbangFar = evaluateHitZoneDamage(ar, ar.baseStats, 75, 'limb', true, true);

  assert.ok(head > torso);
  assert.ok(headHelm < head && headHelm > torso);
  assert.ok(armored < torso);
  assert.ok(wallbang < armored);
  assert.ok(limbWallbangFar >= Math.max(4, Math.round(ar.baseStats.damage * 0.2)));
});

test('getReloadAudioProfile differentiates magazine, weapon class, and empty vs tactical reloads', () => {
  const fast = getReloadAudioProfile('fast_pull', 'AR', false);
  const ext = getReloadAudioProfile('extended', 'AR', false);
  const lmgEmpty = getReloadAudioProfile('standard', 'LMG', true);
  const srEmpty = getReloadAudioProfile('standard', 'SR', true);
  const sgTac = getReloadAudioProfile('standard', 'SG', false);

  assert.ok(fast.magInPitch > ext.magInPitch);
  assert.ok(ext.tailGain > fast.tailGain);
  assert.equal(lmgEmpty.requiresBoltRack, true);
  assert.ok(lmgEmpty.boltRackGain > 0);
  assert.equal(srEmpty.requiresBoltRack, true);
  assert.equal(sgTac.requiresBoltRack, false);
});

