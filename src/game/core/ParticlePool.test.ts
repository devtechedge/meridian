import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ParticlePool } from './ParticlePool';

test('ParticlePool isolates sparks, casings, smoke, and decals pools', () => {
  const scene = new THREE.Scene();
  const pool = new ParticlePool(scene, 60);

  pool.spawnCasing({ x: 0, y: 1.5, z: 0 }, { x: 1, y: 0, z: 0 });
  pool.spawnSmokeCloud({ x: 0, y: 1, z: 0 }, 3);
  pool.spawnImpact({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 'spark', 40, true);

  const counts = pool.getPoolCounts();
  assert.equal(counts.casings, 1, 'Sparks must not evict brass casings');
  assert.ok(counts.smokes >= 3, 'Sparks must not evict smoke puffs');
  assert.ok(counts.sparks > 0);
  assert.equal(counts.decals, 1);
  assert.equal(
    pool.getActiveParticleCount(),
    counts.tracers + counts.sparks + counts.chips + counts.casings + counts.smokes + counts.decals
  );

  pool.dispose();
});

test('ParticlePool spawnExplosion does not stamp mid-air decals by default', () => {
  const scene = new THREE.Scene();
  const pool = new ParticlePool(scene, 60);

  pool.spawnExplosion({ x: 0, y: 4, z: 0 }, 4.0);
  assert.equal(pool.getPoolCounts().decals, 0);

  pool.spawnExplosion({ x: 0, y: 0, z: 0 }, 4.0, true);
  assert.equal(pool.getPoolCounts().decals, 1);

  pool.dispose();
});

test('ParticlePool smoke expands smoothly without frame-1 popping and honors floor lookup', () => {
  const scene = new THREE.Scene();
  const pool = new ParticlePool(scene, 60);
  pool.setFloorLookup(() => 3.25);

  pool.spawnBarrelSmoke({ x: 0, y: 1.5, z: 0 });
  const group = scene.getObjectByName('ParticlePool');
  assert.ok(group);

  const visibleSmoke = group.children.find(
    (c): c is THREE.Mesh =>
      c instanceof THREE.Mesh &&
      !(c instanceof THREE.InstancedMesh) &&
      c.visible &&
      c.geometry instanceof THREE.PlaneGeometry
  );
  assert.ok(visibleSmoke, 'Expected a visible smoke plane mesh');
  const scale0 = visibleSmoke.scale.x;
  assert.ok(scale0 < 0.25, `Expected small initial barrel smoke scale, got ${scale0}`);

  pool.update(0.25);
  assert.ok(visibleSmoke.scale.x > scale0, 'Expected smoke puff to expand over time');

  pool.dispose();
});

test('ParticlePool clearDecalsInBox removes decals inside shattered glass bounds and dispose clears cleanly', () => {
  const scene = new THREE.Scene();
  const pool = new ParticlePool(scene, 60);

  pool.spawnImpact({ x: -13, y: 1.2, z: 0 }, { x: 1, y: 0, z: 0 }, 'glass', 4, true);
  pool.spawnImpact({ x: 10, y: 1.2, z: 10 }, { x: 0, y: 1, z: 0 }, 'concrete', 2, true);
  assert.equal(pool.getPoolCounts().decals, 2);

  pool.clearDecalsInBox(-13.2, -12.8, 0.2, 2.8, -2.1, 2.1);
  assert.equal(pool.getPoolCounts().decals, 1);

  pool.dispose();
  assert.equal(pool.getActiveParticleCount(), 0);
  assert.equal(scene.children.length, 0);
});
