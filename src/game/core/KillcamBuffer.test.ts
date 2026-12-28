import test from 'node:test';
import assert from 'node:assert/strict';
import { KillcamBuffer } from './KillcamBuffer';

test('KillcamBuffer wraps around ring capacity and preserves chronological order', () => {
  const buf = new KillcamBuffer(1, 30); // capacity 30
  for (let i = 0; i < 45; i++) {
    buf.pushFrame(i * 0.1, [
      {
        id: 'p1',
        x: i,
        y: 0,
        z: 0,
        yaw: 0,
        pitch: 0,
        stance: 'stand',
        alive: true,
        faction: 'helio',
        weaponId: 'ar41_vexor',
        camMode: 'FPP',
        lean: 0,
        firing: false,
        hpRatio: 1,
      },
    ]);
  }
  assert.equal(buf.getSize(), 30);
  const recent = buf.getRecentFrames(10);
  assert.equal(recent.length, 30);
  assert.ok(recent[0].t < recent[recent.length - 1].t);
  assert.ok(Math.abs(recent[0].t - 1.5) < 1e-4);
  assert.ok(Math.abs(recent[recent.length - 1].t - 4.4) < 1e-4);

  const sample = buf.sampleAt(recent, 2.05);
  assert.ok(sample);
  assert.ok(sample.alpha >= 0 && sample.alpha <= 1);
  buf.clear();
  assert.equal(buf.getSize(), 0);
});
