import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeWindSwayAngle } from './AtmosphereRenderer';

describe('AtmosphereRenderer helpers', () => {
  it('scales wind sway amplitude with wind strength and bounds extreme values', () => {
    const calm = Math.abs(computeWindSwayAngle(Math.PI / (2 * 1.8), 0, 0));
    const storm = Math.abs(computeWindSwayAngle(Math.PI / (2 * 4.4), 1, 0));
    assert.ok(storm > calm * 3);

    const over = Math.abs(computeWindSwayAngle(1.2, 5, 0));
    assert.ok(over <= 0.1151);
    const neg = Math.abs(computeWindSwayAngle(1.2, -2, 0));
    assert.ok(neg <= 0.0251);
  });

  it('applies phase offset deterministically', () => {
    const a = computeWindSwayAngle(0, 0.5, 0);
    const b = computeWindSwayAngle(0, 0.5, Math.PI / 2);
    assert.ok(Math.abs(a) < 1e-6);
    assert.ok(b > 0.05);
  });
});
