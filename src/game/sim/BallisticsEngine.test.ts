import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BallisticProjectile,
  computeSoundPropagationDelaySec,
  estimateBallisticDropMeters,
  evaluateMaterialImpact,
  stepBallisticProjectile,
} from './BallisticsEngine';

test('stepBallisticProjectile applies gravity drop, drag, and crosswind drift', () => {
  const proj: BallisticProjectile = {
    id: 1,
    shooterId: 'p1',
    weaponClass: 'AR',
    pos: { x: 0, y: 1.6, z: 0 },
    prevPos: { x: 0, y: 1.6, z: 0 },
    vel: { x: 0, y: 0, z: -200 },
    damage: 30,
    penetrationPower: 0.6,
    wallbangMultiplier: 0.65,
    distanceTraveled: 0,
    maxRange: 140,
    ageSec: 0,
    wallbangs: 0,
    ricochets: 0,
    active: true,
  };
  for (let i = 0; i < 30; i++) {
    stepBallisticProjectile(proj, 1 / 60, { x: 10, y: 0, z: 0 });
  }
  assert.ok(proj.pos.y < 1.6, 'Projectile should drop under gravity');
  assert.ok(proj.pos.x > 0, 'Projectile should drift with positive X crosswind');
  assert.ok(Math.abs(proj.vel.z) < 200, 'Projectile speed should decay due to drag');
});

test('evaluateMaterialImpact handles drywall penetration and shallow armored steel ricochet', () => {
  const pen = evaluateMaterialImpact({
    inDir: { x: 0, y: 0, z: -1 },
    normal: { x: 0, y: 0, z: 1 },
    material: 'drywall',
    thicknessM: 0.15,
    penetrationPower: 0.8,
    wallbangMultiplier: 0.72,
    alreadyWallbanged: false,
    alreadyRicocheted: false,
  });
  assert.equal(pen.kind, 'penetrate');
  assert.equal(pen.exitSpall, true);
  assert.ok(pen.damageMult > 0 && pen.damageMult < 1);

  const ric = evaluateMaterialImpact({
    inDir: { x: 0.99, y: 0, z: -0.14 },
    normal: { x: 0, y: 0, z: 1 },
    material: 'armored_steel',
    thicknessM: 0.4,
    penetrationPower: 0.5,
    wallbangMultiplier: 0.5,
    alreadyWallbanged: false,
    alreadyRicocheted: false,
  });
  assert.equal(ric.kind, 'ricochet');
  assert.ok(ric.outDir.z > 0, 'Ricochet should reflect away from surface normal');
});

test('estimateBallisticDropMeters and acoustic propagation delay scale monotonically with range', () => {
  const drop50 = estimateBallisticDropMeters(50, 720, 'AR');
  const drop100 = estimateBallisticDropMeters(100, 720, 'AR');
  assert.ok(drop100 > drop50 && drop50 >= 0);

  const d0 = computeSoundPropagationDelaySec(1);
  const d100 = computeSoundPropagationDelaySec(100);
  assert.ok(d100 > d0);
});
