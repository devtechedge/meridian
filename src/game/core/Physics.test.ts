import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseBestSpawn,
  classifyHitZone,
  computeRampHeight,
  getHitZoneMultiplier,
  rayIntersectAABB,
  resolvePlayerPhysics,
} from './Physics';
import { AABB } from '../types';

test('rayIntersectAABB detects hit distance and normal accurately', () => {
  const box: AABB = {
    id: 'wall',
    minX: -2,
    maxX: 2,
    minY: 0,
    maxY: 3,
    minZ: -6,
    maxZ: -4,
    material: 'concrete',
    penetrable: false,
    active: true,
  };
  const hit = rayIntersectAABB(0, 1.5, 0, 0, 0, -1, box, 50);
  assert.ok(hit);
  assert.ok(Math.abs(hit.distance - 4) < 1e-4);
  assert.equal(hit.normal.z, 1);
  assert.ok(Math.abs(hit.exitDistance - 6) < 1e-4);
});

test('classifyHitZone separates head, upper torso, lower torso, and limbs', () => {
  assert.equal(classifyHitZone(1.62, 0, 1.78), 'head');
  assert.equal(classifyHitZone(1.15, 0, 1.78), 'upper_torso');
  assert.equal(classifyHitZone(0.68, 0, 1.78), 'lower_torso');
  assert.equal(classifyHitZone(0.25, 0, 1.78), 'limb');
  assert.equal(getHitZoneMultiplier('head', 2.0, 1.25, 1.0, 0.85), 2.0);
});

test('computeRampHeight interpolates smoothly along nz ramp', () => {
  const ramp: AABB = {
    id: 'r',
    minX: -2,
    maxX: 2,
    minY: 0,
    maxY: 3,
    minZ: 0,
    maxZ: 10,
    material: 'metal',
    penetrable: false,
    isRamp: true,
    rampDir: 'nz',
    active: true,
  };
  assert.equal(computeRampHeight(ramp, 0, 10), 0);
  assert.ok(Math.abs((computeRampHeight(ramp, 0, 5) ?? -1) - 1.5) < 1e-4);
  assert.equal(computeRampHeight(ramp, 0, 0), 3);
  assert.equal(computeRampHeight(ramp, 5, 5), null);
});

test('resolvePlayerPhysics slides smoothly along solid walls and stays within bounds', () => {
  const wall: AABB = {
    id: 'w',
    minX: -5,
    maxX: 5,
    minY: 0,
    maxY: 4,
    minZ: -3,
    maxZ: -2,
    material: 'concrete',
    penetrable: false,
    active: true,
  };
  const res = resolvePlayerPhysics(
    { x: 0, y: 0, z: -1.7 },
    0,
    0.4,
    -0.8,
    0.38,
    1.78,
    1 / 60,
    [wall],
    { minX: -20, maxX: 20, minZ: -20, maxZ: 20 }
  );
  assert.ok(res.z >= -2 + 0.38 - 1e-4);
  assert.ok(res.x > 0.3);
});

test('chooseBestSpawn avoids active enemies', () => {
  const spawns = [
    { x: 0, y: 0, z: 0 },
    { x: 40, y: 0, z: 40 },
  ];
  const enemies = [{ x: 1, y: 0, z: 1 }];
  const picked = chooseBestSpawn(spawns, enemies);
  assert.equal(picked.x, 40);
});
