import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GamepadStateDecoder,
  applyExpoCurve,
  applyRadialDeadzone,
} from './GamepadController';

test('applyRadialDeadzone suppresses drift and scales smoothly', () => {
  assert.equal(applyRadialDeadzone(0.05, 0.14), 0);
  assert.equal(applyRadialDeadzone(-0.14, 0.14), 0);
  assert.equal(applyRadialDeadzone(Number.NaN, 0.14), 0);
  const mid = applyRadialDeadzone(0.57, 0.14);
  assert.ok(Math.abs(mid - 0.5) < 0.02);
  assert.equal(applyRadialDeadzone(-1.2, 0.14), -1);
});

test('applyExpoCurve preserves sign and softens center response', () => {
  assert.equal(applyExpoCurve(0), 0);
  assert.ok(applyExpoCurve(0.5, 2) < 0.5);
  assert.ok(applyExpoCurve(-0.5, 2) > -0.5);
  assert.equal(applyExpoCurve(2), 1);
});

test('GamepadStateDecoder emits rising-edge button events and trigger states', () => {
  const decoder = new GamepadStateDecoder();
  const makeBtns = (pressed: number[], triggerValues: Record<number, number> = {}) =>
    Array.from({ length: 12 }, (_, idx) => ({
      pressed: pressed.includes(idx),
      value: triggerValues[idx] ?? (pressed.includes(idx) ? 1 : 0),
    }));

  const f1 = decoder.decode([0, -0.8, 0.6, 0], makeBtns([0, 2], { 6: 0.9, 7: 0.8 }), 1.2);
  assert.equal(f1.connected, true);
  assert.ok(f1.moveY > 0.7);
  assert.ok(f1.lookX > 0.2);
  assert.equal(f1.ads, true);
  assert.equal(f1.fire, true);
  assert.equal(f1.jumpPressed, true);
  assert.equal(f1.reloadPressed, true);

  // Holding the same buttons must NOT re-trigger edge events
  const f2 = decoder.decode([0, 0, 0, 0], makeBtns([0, 2], { 7: 0.1 }), 1.2);
  assert.equal(f2.jumpPressed, false);
  assert.equal(f2.reloadPressed, false);
  assert.equal(f2.fire, false);

  decoder.reset();
  const f3 = decoder.decode([0, 0, 0, 0], makeBtns([0]), 1.0);
  assert.equal(f3.jumpPressed, true);
});
