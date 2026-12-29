import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_KEYBINDS,
  InputBufferState,
  findKeybindConflicts,
  formatKeyCode,
} from './InputManager';

test('InputBufferState supports jump buffering within 120ms window', () => {
  const buf = new InputBufferState();
  // In air beyond coyote time: jump queued before landing
  buf.queueJump();
  assert.equal(buf.consumeJumpIfAllowed(), false);

  // Player lands 80ms later — buffered jump still triggers
  buf.tick(0.08, true);
  assert.equal(buf.consumeJumpIfAllowed(), true);
  // Consumed once
  assert.equal(buf.consumeJumpIfAllowed(), false);
});

test('InputBufferState expires buffered jump after 120ms', () => {
  const buf = new InputBufferState();
  buf.queueJump();
  buf.tick(0.13, true);
  assert.equal(buf.consumeJumpIfAllowed(), false);
});

test('InputBufferState supports coyote time for 100ms after leaving ledge', () => {
  const buf = new InputBufferState();
  buf.tick(0.016, true);
  // Step off ledge for 70ms
  buf.tick(0.07, false);
  buf.queueJump();
  assert.equal(buf.consumeJumpIfAllowed(), true);

  // Too late (120ms after stepping off)
  buf.tick(0.016, true);
  buf.tick(0.12, false);
  buf.queueJump();
  assert.equal(buf.consumeJumpIfAllowed(), false);
});

test('InputBufferState buffers reload, weapon swap, and double-tap tac-sprint', () => {
  const buf = new InputBufferState();
  buf.queueReload();
  buf.queueSwap('secondary');
  buf.tick(0.05, true);
  assert.equal(buf.consumeReload(), true);
  assert.equal(buf.consumeReload(), false);
  assert.equal(buf.consumeSwap(), 'secondary');
  assert.equal(buf.consumeSwap(), null);

  assert.equal(buf.registerSprintTap(1000), false);
  assert.equal(buf.registerSprintTap(1200), true);
  assert.equal(buf.registerSprintTap(1700), false);
});

test('findKeybindConflicts ignores intentional KeyV default share and flags custom collisions', () => {
  const defaultConflicts = findKeybindConflicts(DEFAULT_KEYBINDS);
  assert.equal(Object.keys(defaultConflicts).length, 0);

  const custom = { ...DEFAULT_KEYBINDS, reload: 'KeyG' };
  const conflicts = findKeybindConflicts(custom);
  assert.ok(conflicts.reload?.includes('grenade'));
  assert.ok(conflicts.grenade?.includes('reload'));
});

test('formatKeyCode renders human-readable labels', () => {
  assert.equal(formatKeyCode('KeyW'), 'W');
  assert.equal(formatKeyCode('Digit4'), '4');
  assert.equal(formatKeyCode('ShiftLeft'), 'L-SHIFT');
  assert.equal(formatKeyCode('Space'), 'SPACE');
});
