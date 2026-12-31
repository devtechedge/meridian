import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { clampScreenWarning, ndcToWorldMarker } from './HudProjector';

describe('HudProjector', () => {
  it('converts valid NDC coordinates to normalized screen marker with distance', () => {
    const m = ndcToWorldMarker(
      'obj_a',
      { x: 0, y: 0, z: 0.5 },
      { x: 3, y: 0, z: 4 },
      { x: 0, y: 0, z: 0 },
      'A',
      'cyan',
      'HOLD'
    );
    assert.ok(m !== null);
    assert.equal(m.sx, 0.5);
    assert.equal(m.sy, 0.5);
    assert.equal(m.distance, 5);
    assert.equal(m.sublabel, 'HOLD');
  });

  it('rejects markers behind camera or well outside viewport', () => {
    assert.equal(
      ndcToWorldMarker('b', { x: 0, y: 0, z: 1.5 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 }, 'B', 'red'),
      null
    );
    assert.equal(
      ndcToWorldMarker('c', { x: 1.5, y: 0, z: 0.2 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 0 }, 'C', 'amber'),
      null
    );
  });

  it('clamps incoming warning to viewport safe bounds and flips behind-camera X', () => {
    const front = clampScreenWarning({ x: 3, y: -3, z: 0.2 }, 7.6);
    assert.equal(front.sx, 0.88);
    assert.equal(front.sy, 0.85);
    assert.equal(front.distance, 8);

    const behind = clampScreenWarning({ x: -0.6, y: 0.2, z: 1.4 }, 4.2);
    assert.ok(Math.abs(behind.sx - 0.8) < 1e-6);
    assert.equal(behind.sy, 0.85);
  });
});
