import assert from 'node:assert/strict';
import test from 'node:test';
import {
  beginTacticalReload,
  computeEffectiveAmmoCount,
  computeWeaponErgonomics,
  consumeShotAmmo,
  createDownedState,
  cycleFireMode,
  finishTacticalReload,
  stepBarrelGlow,
  stepDownedState,
} from './ActorStateMachine';
import { WEAPONS } from '../data/weapons';

test('chamber +1 ammo supports tactical vs empty reloads accurately', () => {
  const state = { magAmmo: 10, chamberRound: true, reserveAmmo: 60, magSize: 30 };
  assert.equal(computeEffectiveAmmoCount(state), 11);

  const tacSpec = beginTacticalReload(state, 2.0);
  assert.equal(tacSpec?.isEmptyReload, false);

  const reloaded = finishTacticalReload(state, false);
  assert.equal(reloaded.magAmmo, 30);
  assert.equal(reloaded.chamberRound, true);
  assert.equal(reloaded.reserveAmmo, 40);

  const shot = consumeShotAmmo({ magAmmo: 0, chamberRound: true, reserveAmmo: 0, magSize: 30 });
  assert.equal(shot.ok, true);
  assert.equal(shot.next.chamberRound, false);

  const emptySpec = beginTacticalReload({ magAmmo: 0, chamberRound: false, reserveAmmo: 30, magSize: 30 }, 2.0);
  assert.equal(emptySpec?.isEmptyReload, true);
  assert.ok((emptySpec?.durationSec ?? 0) > (tacSpec?.durationSec ?? 0));
});

test('fire modes, barrel glow, ergonomics, and downed/revive state transitions work cleanly', () => {
  assert.equal(cycleFireMode('auto', ['auto', 'semi']), 'semi');
  assert.equal(cycleFireMode('semi', ['auto', 'semi']), 'auto');

  const glow = stepBarrelGlow(0, 0.9, 0.25);
  assert.ok(glow > 0);

  const smgErgo = computeWeaponErgonomics(WEAPONS.smg9_scorch.baseStats);
  const lmgErgo = computeWeaponErgonomics(WEAPONS.lmg6_bastion.baseStats);
  assert.ok(smgErgo.adsSpeedMult > lmgErgo.adsSpeedMult);

  const downed = createDownedState();
  downed.active = true;
  assert.equal(stepDownedState(downed, 1.0, 'ally1'), 'downed');
  assert.equal(stepDownedState(downed, 2.0, 'ally1'), 'revived');
});
