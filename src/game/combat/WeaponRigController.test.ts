import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addShotBarrelHeat,
  computeReloadChoreography,
  stepBarrelHeat,
  updateWeaponLaserVisuals,
} from './WeaponRigController';

describe('WeaponRigController', () => {
  it('produces distinct reload poses per weapon class with bolt/pump racks', () => {
    const srBolt = computeReloadChoreography('SR', 0.81);
    const sgPump = computeReloadChoreography('SG', 0.79);
    const lmgDrop = computeReloadChoreography('LMG', 0.35);
    const arMag = computeReloadChoreography('AR', 0.36);

    assert.ok(srBolt.boltOffsetZ > 0.05);
    assert.ok(sgPump.boltOffsetZ > 0.05);
    assert.ok(lmgDrop.magOffsetY < -0.15);
    assert.ok(arMag.magOffsetY < -0.1);
    assert.ok(lmgDrop.tiltZ > arMag.tiltZ);
  });

  it('clamps reload progress safely outside [0, 1]', () => {
    const low = computeReloadChoreography('AR', -0.5);
    const high = computeReloadChoreography('AR', 1.8);
    assert.ok(Math.abs(low.magOffsetY) < 1e-6);
    assert.ok(Math.abs(high.boltOffsetZ) < 1e-6);
  });

  it('accumulates and decays barrel heat within [0, 1]', () => {
    let heat = 0;
    for (let i = 0; i < 30; i++) {
      heat = addShotBarrelHeat(heat, 'SR');
    }
    assert.equal(heat, 1);
    const cooled = stepBarrelHeat(heat, 0.2);
    assert.ok(cooled < 1 && cooled > 0.9);
    assert.equal(stepBarrelHeat(0.01, 0.2), 0);
    assert.ok(addShotBarrelHeat(0, 'SG') > addShotBarrelHeat(0, 'SMG'));
  });

  it('returns false safely when viewmodel rig is null', () => {
    assert.equal(
      updateWeaponLaserVisuals(null, true, () => 10),
      false
    );
  });
});
