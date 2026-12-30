import assert from 'node:assert/strict';
import test from 'node:test';
import {
  VoicePoolLimiter,
  clampVolume,
  computeAmbientDuckFactor,
  sanitizeMixerVolumes,
} from './audioMixer';
import { computeAudioOcclusion } from './occlusion';
import { AABB } from '../types';

test('clampVolume and sanitizeMixerVolumes guard bounds and non-finite values', () => {
  assert.equal(clampVolume(-2), 0);
  assert.equal(clampVolume(5), 1);
  assert.equal(clampVolume(Number.NaN, 0.4), 0.4);
  const clean = sanitizeMixerVolumes({ master: 2, sfx: -1, ambient: Number.POSITIVE_INFINITY, ui: 0.5, voice: 0.3 });
  assert.deepEqual(clean, { master: 1, sfx: 0, ambient: 0.6, ui: 0.5, voice: 0.3 });
});

test('computeAmbientDuckFactor ducks smoothly between 1.0 and 0.58', () => {
  assert.equal(computeAmbientDuckFactor(0), 1.0);
  assert.equal(computeAmbientDuckFactor(1), 0.58);
  assert.ok(computeAmbientDuckFactor(0.5) < 1.0 && computeAmbientDuckFactor(0.5) > 0.58);
  assert.equal(computeAmbientDuckFactor(Number.NaN), 1.0);
});

test('VoicePoolLimiter enforces voice cap and releases cleanly', () => {
  const pool = new VoicePoolLimiter(4);
  assert.equal(pool.tryAcquire(), true);
  assert.equal(pool.tryAcquire(), true);
  assert.equal(pool.tryAcquire(), true);
  assert.equal(pool.tryAcquire(), true);
  assert.equal(pool.tryAcquire(), false);
  assert.equal(pool.getActiveCount(), 4);
  pool.release();
  assert.equal(pool.tryAcquire(), true);
  pool.reset();
  assert.equal(pool.getActiveCount(), 0);
});

test('computeAudioOcclusion detects solid cover walls and ignores glass/ramps', () => {
  const wall: AABB = {
    id: 'w1',
    minX: -1, maxX: 1,
    minY: 0, maxY: 3,
    minZ: 4, maxZ: 5,
    material: 'concrete',
    penetrable: false,
    active: true,
  };
  const glass: AABB = {
    id: 'g1',
    minX: -1, maxX: 1,
    minY: 0, maxY: 3,
    minZ: 6, maxZ: 6.2,
    material: 'glass',
    penetrable: true,
    active: true,
  };
  const ramp: AABB = {
    id: 'r1',
    minX: -1, maxX: 1,
    minY: 0, maxY: 2.5,
    minZ: 7, maxZ: 9,
    material: 'metal',
    penetrable: false,
    active: true,
    isRamp: true,
  };

  const clear = computeAudioOcclusion({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 3 }, [wall, glass, ramp]);
  assert.equal(clear.solidCount, 0);
  assert.equal(clear.gainScale, 1.0);
  assert.equal(clear.lowPassHz, 19500);

  const occluded = computeAudioOcclusion({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 1.6, z: 10 }, [wall, glass, ramp]);
  assert.equal(occluded.solidCount, 1);
  assert.ok(occluded.lowPassHz < 10000);
  assert.ok(occluded.gainScale < 1.0);

  const coLocated = computeAudioOcclusion({ x: 2, y: 1, z: 2 }, { x: 2, y: 1, z: 2 }, [wall]);
  assert.equal(coLocated.solidCount, 0);
});
