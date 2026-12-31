import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { computeBarrelGlowColor } from '../rendering/SurfaceWearAndReticles';
import { AABB } from '../types';
import { BallisticsSystem, estimateBoxThicknessAlongDir } from './BallisticsSystem';

test('estimateBoxThicknessAlongDir projects box thickness accurately along axes', () => {
  const wall: AABB = {
    id: 'test_wall',
    minX: -1,
    maxX: 1,
    minY: 0,
    maxY: 3,
    minZ: -0.2,
    maxZ: 0.2,
    material: 'drywall',
    penetrable: true,
    active: true,
  };
  assert.ok(Math.abs(estimateBoxThicknessAlongDir(wall, { x: 0, y: 0, z: 1 }) - 0.4) < 1e-4);
  assert.ok(Math.abs(estimateBoxThicknessAlongDir(wall, { x: 1, y: 0, z: 0 }) - 2.0) < 1e-4);
});

test('BallisticsSystem steps projectiles with crosswind drift, hits actors, and triggers supersonic crack', () => {
  const sys = new BallisticsSystem();
  let actorHitZone = '';
  let cracked = false;

  sys.spawnProjectile({
    shooterId: 'bot_1',
    shooterFaction: 'brine',
    shooterIsPlayer: false,
    weaponClass: 'SR',
    weaponCode: 'SR-90',
    origin: { x: 0, y: 1.5, z: 0 },
    muzzlePos: { x: 0, y: 1.5, z: 0 },
    dir: { x: 0, y: 0, z: 1 },
    speedMps: 850,
    damage: 90,
    penetrationPower: 1.6,
    wallbangMultiplier: 0.7,
    maxRange: 120,
    emitTracer: true,
  });

  assert.equal(sys.getActiveCount(), 1);
  for (let i = 0; i < 15; i++) {
    sys.step(
      1 / 60,
      { x: 6, y: 0, z: 0 },
      [],
      [{ id: 'player', faction: 'helio', alive: true, pos: { x: 0, y: 0, z: 22 }, height: 1.8, radius: 0.8 }],
      { x: 1.2, y: 1.5, z: 10 },
      {
        onActorHit: (_m, id, _p, _d, _dist, zone) => {
          if (id === 'player') actorHitZone = zone;
        },
        onWorldImpact: () => undefined,
        onSupersonicPass: () => {
          cracked = true;
        },
      }
    );
  }

  assert.equal(cracked, true);
  assert.ok(actorHitZone === 'head' || actorHitZone === 'upper_torso');
  assert.equal(sys.getActiveCount(), 0);
});

test('BallisticsSystem handles drywall penetration with exit spall and shallow steel ricochet', () => {
  const sys = new BallisticsSystem();
  const outcomes: string[] = [];

  const drywall: AABB = {
    id: 'test_drywall',
    minX: -4,
    maxX: 4,
    minY: 0,
    maxY: 4,
    minZ: 5,
    maxZ: 5.2,
    material: 'drywall',
    penetrable: true,
    active: true,
  };

  sys.spawnProjectile({
    shooterId: 'p1',
    shooterFaction: 'helio',
    shooterIsPlayer: true,
    weaponClass: 'AR',
    weaponCode: 'AR-41',
    origin: { x: 0, y: 1.5, z: 0 },
    muzzlePos: { x: 0, y: 1.5, z: 0 },
    dir: { x: 0, y: 0, z: 1 },
    speedMps: 720,
    damage: 34,
    penetrationPower: 1.2,
    wallbangMultiplier: 0.65,
    maxRange: 100,
    emitTracer: true,
  });

  let sawExitSpall = false;
  for (let i = 0; i < 6; i++) {
    sys.step(
      1 / 60,
      { x: 0, y: 0, z: 0 },
      [drywall],
      [],
      { x: 0, y: 10, z: 0 },
      {
        onActorHit: () => undefined,
        onWorldImpact: (_m, _p, _n, _a, outcome, exitSpall) => {
          outcomes.push(outcome);
          if (exitSpall) sawExitSpall = true;
        },
        onSupersonicPass: () => undefined,
      }
    );
  }
  assert.ok(outcomes.includes('penetrate'));
  assert.equal(sawExitSpall, true);

  // Shallow angle against armored steel should ricochet
  const steel: AABB = {
    id: 'test_steel',
    minX: 0,
    maxX: 4,
    minY: 0,
    maxY: 4,
    minZ: 0,
    maxZ: 20,
    material: 'armored_steel',
    penetrable: false,
    active: true,
  };
  const ricOutcomes: string[] = [];
  sys.spawnProjectile({
    shooterId: 'p1',
    shooterFaction: 'helio',
    shooterIsPlayer: true,
    weaponClass: 'AR',
    weaponCode: 'AR-41',
    origin: { x: -0.5, y: 1.5, z: 0 },
    muzzlePos: { x: -0.5, y: 1.5, z: 0 },
    dir: { x: 0.14, y: 0, z: 0.99 },
    speedMps: 720,
    damage: 34,
    penetrationPower: 0.9,
    wallbangMultiplier: 0.6,
    maxRange: 100,
    emitTracer: true,
  });
  for (let i = 0; i < 6; i++) {
    sys.step(
      1 / 60,
      { x: 0, y: 0, z: 0 },
      [steel],
      [],
      { x: 0, y: 10, z: 0 },
      {
        onActorHit: () => undefined,
        onWorldImpact: (_m, _p, _n, _a, outcome) => ricOutcomes.push(outcome),
        onSupersonicPass: () => undefined,
      }
    );
  }
  assert.ok(ricOutcomes.includes('ricochet'));
});

test('computeBarrelGlowColor stays clamped across [0, 1] heat range', () => {
  const c = new THREE.Color();
  computeBarrelGlowColor(-1, c);
  assert.equal(c.r, 0);
  assert.equal(c.g, 0);
  assert.equal(c.b, 0);

  computeBarrelGlowColor(0.5, c);
  assert.ok(c.r > 0.8 && c.g > 0.15);

  computeBarrelGlowColor(5, c);
  assert.ok(c.r >= 0.99 && c.g > 0.7 && c.b > 0.15);
});
