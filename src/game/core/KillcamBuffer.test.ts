import test from 'node:test';
import assert from 'node:assert/strict';
import { KillcamBuffer } from './KillcamBuffer';
import { KillcamEntitySnap } from '../types';

function makeSnap(id: string, x: number): KillcamEntitySnap {
  return {
    id,
    x,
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
  };
}

test('KillcamBuffer wraps around ring capacity and preserves chronological order', () => {
  const buf = new KillcamBuffer(1, 30); // capacity 30
  for (let i = 0; i < 45; i++) {
    buf.pushFrame(i * 0.1, [makeSnap('p1', i)]);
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
  assert.ok(sample.frameA.t <= 2.05 && sample.frameB.t >= 2.05);
  buf.clear();
  assert.equal(buf.getSize(), 0);
});

test('KillcamBuffer caps pendingShots at 128 and clones inputs safely', () => {
  const buf = new KillcamBuffer(2, 30);
  for (let i = 0; i < 160; i++) {
    buf.recordShot({ t: i, ox: i, oy: 1, oz: 0, tx: i + 5, ty: 1, tz: 0, shooterId: 'p1' });
  }
  const snap = makeSnap('p1', 1);
  buf.pushFrame(10, [snap]);
  snap.x = 999;

  const recent = buf.getRecentFrames(5);
  assert.equal(recent[0].shots.length, 128);
  assert.equal(recent[0].shots[0].t, 32);
  assert.equal(recent[0].entities[0].x, 1);
});

test('KillcamBuffer resets on clock regression and supports getShotsBetween', () => {
  const buf = new KillcamBuffer(2, 30);
  buf.recordShot({ t: 1.0, ox: 0, oy: 1, oz: 0, tx: 10, ty: 1, tz: 0, shooterId: 'p1' });
  buf.pushFrame(1.0, [makeSnap('p1', 0)]);
  buf.recordShot({ t: 2.0, ox: 0, oy: 1, oz: 0, tx: 10, ty: 1, tz: 0, shooterId: 'p2' });
  buf.pushFrame(2.0, [makeSnap('p1', 5)]);

  const shots = buf.getShotsBetween(1.5, 2.5);
  assert.equal(shots.length, 1);
  assert.equal(shots[0].shooterId, 'p2');

  // Simulate match clock restart
  buf.pushFrame(0.05, [makeSnap('p1', 0)]);
  assert.equal(buf.getSize(), 1);
  assert.equal(buf.getRecentFrames(5)[0].t, 0.05);
});
