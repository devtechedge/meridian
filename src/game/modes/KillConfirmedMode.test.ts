import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { KillConfirmedMode } from './KillConfirmedMode';

describe('KillConfirmedMode', () => {
  it('spawns tags and caps active tag list at 24', () => {
    const mode = new KillConfirmedMode(65, 480);
    for (let i = 0; i < 30; i++) {
      mode.spawnTag('brine', { x: i, y: 0, z: 0 });
    }
    assert.equal(mode.getTags().length, 24);
  });

  it('confirms enemy tags for points and tracks player confirm count', () => {
    const mode = new KillConfirmedMode(50, 300);
    const tag = mode.spawnTag('brine', { x: 2, y: 0, z: 3 });
    const res = mode.collectTag(tag.id, 'helio', true);
    assert.equal(res, 'confirm');
    assert.equal(mode.getTags().length, 0);
    const snap = mode.step(0.1);
    assert.equal(snap.scoreHelio, 1);
    assert.equal(snap.scoreBrine, 0);
    assert.deepEqual(mode.getPlayerTagCounts(), { confirmed: 1, denied: 0 });
  });

  it('denies allied tags without awarding points', () => {
    const mode = new KillConfirmedMode(50, 300);
    const tag = mode.spawnTag('helio', { x: -4, y: 0, z: 1 });
    const res = mode.collectTag(tag.id, 'helio', true);
    assert.equal(res, 'deny');
    const snap = mode.step(0.1);
    assert.equal(snap.scoreHelio, 0);
    assert.equal(snap.scoreBrine, 0);
    assert.deepEqual(mode.getPlayerTagCounts(), { confirmed: 0, denied: 1 });
  });

  it('expires tags after TTL elapses', () => {
    const mode = new KillConfirmedMode(50, 300);
    mode.spawnTag('brine', { x: 0, y: 0, z: 0 }, 5);
    mode.step(3);
    assert.equal(mode.getTags().length, 1);
    mode.step(2.5);
    assert.equal(mode.getTags().length, 0);
  });

  it('returns null when collecting an unknown or already collected tag', () => {
    const mode = new KillConfirmedMode(50, 300);
    const tag = mode.spawnTag('brine', { x: 0, y: 0, z: 0 });
    assert.equal(mode.collectTag(999, 'helio', true), null);
    assert.equal(mode.collectTag(tag.id, 'helio', true), 'confirm');
    assert.equal(mode.collectTag(tag.id, 'helio', true), null);
  });

  it('declares victory when target score is reached or timer runs out', () => {
    const mode = new KillConfirmedMode(10, 60);
    for (let i = 0; i < 10; i++) {
      const t = mode.spawnTag('brine', { x: 0, y: 0, z: 0 });
      mode.collectTag(t.id, 'helio', false);
    }
    assert.deepEqual(mode.checkVictory(), { ended: true, winner: 'helio' });

    mode.reset();
    assert.deepEqual(mode.checkVictory(), { ended: false, winner: null });
    const t2 = mode.spawnTag('helio', { x: 0, y: 0, z: 0 });
    mode.collectTag(t2.id, 'brine', false);
    mode.step(65);
    assert.deepEqual(mode.checkVictory(), { ended: true, winner: 'brine' });
  });

  it('declares draw when timer expires tied', () => {
    const mode = new KillConfirmedMode(10, 60);
    mode.step(65);
    assert.deepEqual(mode.checkVictory(), { ended: true, winner: 'draw' });
  });

  it('reset clears scores, tags, timer, and player counters', () => {
    const mode = new KillConfirmedMode(10, 60);
    const t = mode.spawnTag('brine', { x: 1, y: 0, z: 1 });
    mode.collectTag(t.id, 'helio', true);
    mode.spawnTag('helio', { x: 2, y: 0, z: 2 });
    mode.step(20);
    mode.reset();
    const snap = mode.step(0);
    assert.equal(snap.scoreHelio, 0);
    assert.equal(snap.scoreBrine, 0);
    assert.equal(snap.timeRemainingSec, 60);
    assert.equal(mode.getTags().length, 0);
    assert.deepEqual(mode.getPlayerTagCounts(), { confirmed: 0, denied: 0 });
  });
});
