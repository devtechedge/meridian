import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canStand,
  chooseBestSpawn,
  classifyHitZone,
  computeRampHeight,
  getHitZoneMultiplier,
  rayIntersectAABB,
  resolvePlayerPhysics,
  sampleFloorHeight,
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

test('rayIntersectAABB computes outward normal when ray starts inside box', () => {
  const box: AABB = {
    id: 'room',
    minX: -5,
    maxX: 5,
    minY: 0,
    maxY: 4,
    minZ: -5,
    maxZ: 5,
    material: 'concrete',
    penetrable: false,
    active: true,
  };
  const hit = rayIntersectAABB(4.6, 1.5, 0, 1, 0, 0, box, 20);
  assert.ok(hit);
  assert.equal(hit.distance, 0);
  assert.equal(hit.normal.x, 1);
});

test('rayIntersectAABB passes through open wedge above ramp and hits solid slope', () => {
  const ramp: AABB = {
    id: 'ramp_nz',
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
  // At z=8, slope height is 0.6. A ray at y=2.2 passes cleanly above the wedge.
  const miss = rayIntersectAABB(-5, 2.2, 8, 1, 0, 0, ramp, 20);
  assert.equal(miss, null);

  // At z=5, slope height is 1.5. A ray at y=0.8 hits the solid side face of the wedge.
  const hitSide = rayIntersectAABB(-5, 0.8, 5, 1, 0, 0, ramp, 20);
  assert.ok(hitSide);
  assert.ok(Math.abs(hitSide.distance - 3) < 1e-3);

  // Downward ray from y=5 at z=5 hits the slope surface at y=1.5
  const hitSlope = rayIntersectAABB(0, 5, 5, 0, -1, 0, ramp, 20);
  assert.ok(hitSlope);
  assert.ok(Math.abs(hitSlope.distance - 3.5) < 1e-3);
  assert.ok(hitSlope.normal.y > 0.8);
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

test('resolvePlayerPhysics slides smoothly along walls without diagonal corner snapping', () => {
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

test('canStand checks headroom beneath low overhead geometry', () => {
  const overhang: AABB = {
    id: 'beam',
    minX: -3,
    maxX: 3,
    minY: 1.45,
    maxY: 2.5,
    minZ: -3,
    maxZ: 3,
    material: 'metal',
    penetrable: false,
    active: true,
  };
  assert.equal(canStand({ x: 0, y: 0, z: 0 }, 0.38, 1.78, [overhang]), false);
  assert.equal(canStand({ x: 6, y: 0, z: 0 }, 0.38, 1.78, [overhang]), true);
});

test('sampleFloorHeight supports sunken water pit bounds', () => {
  const pit = { x: 0, z: 0, w: 18, d: 14, y: -0.18 };
  assert.equal(sampleFloorHeight(0, 0, 0.2, [], pit), -0.18);
  assert.equal(sampleFloorHeight(20, 0, 0.2, [], pit), 0);
});

test('chooseBestSpawn avoids active enemies and penalizes exposed line of sight', () => {
  const wall: AABB = {
    id: 'cover',
    minX: -2,
    maxX: 2,
    minY: 0,
    maxY: 4,
    minZ: 14,
    maxZ: 16,
    material: 'concrete',
    penetrable: false,
    active: true,
  };
  const spawns = [
    { x: 0, y: 0, z: 20 }, // same distance, hidden behind wall
    { x: 20, y: 0, z: 0 }, // same distance, exposed LOS
  ];
  const enemies = [{ x: 0, y: 0, z: 0 }];
  const picked = chooseBestSpawn(spawns, enemies, [wall]);
  assert.equal(picked.z, 20);
});
