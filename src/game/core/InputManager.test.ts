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
  // Third tap shortly after a successful double-tap must start a new pair rather than re-trigger
  assert.equal(buf.registerSprintTap(1350), false);
  assert.equal(buf.registerSprintTap(1500), true);
  assert.equal(buf.registerSprintTap(2000), false);

  // Initial tap near t=0 must not falsely register as a double-tap
  buf.reset();
  assert.equal(buf.registerSprintTap(100), false);
});

test('DEFAULT_KEYBINDS has zero conflicts and findKeybindConflicts flags all collisions including melee/toggleCamera', () => {
  const defaultConflicts = findKeybindConflicts(DEFAULT_KEYBINDS);
  assert.equal(Object.keys(defaultConflicts).length, 0);
  assert.equal(DEFAULT_KEYBINDS.melee, 'KeyF');
  assert.equal(DEFAULT_KEYBINDS.interact, 'KeyT');
  assert.equal(DEFAULT_KEYBINDS.toggleCamera, 'KeyV');

  const camMeleeCollision = findKeybindConflicts({ ...DEFAULT_KEYBINDS, melee: 'KeyV' });
  assert.ok(camMeleeCollision.melee?.includes('toggleCamera'));
  assert.ok(camMeleeCollision.toggleCamera?.includes('melee'));

  const custom = { ...DEFAULT_KEYBINDS, reload: 'KeyG' };
  const conflicts = findKeybindConflicts(custom);
  assert.ok(conflicts.reload?.includes('grenade'));
  assert.ok(conflicts.grenade?.includes('reload'));
});

test('formatKeyCode renders human-readable labels for keyboard and mouse bindings', () => {
  assert.equal(formatKeyCode('KeyW'), 'W');
  assert.equal(formatKeyCode('Digit4'), '4');
  assert.equal(formatKeyCode('ShiftLeft'), 'L-SHIFT');
  assert.equal(formatKeyCode('ControlRight'), 'R-CTRL');
  assert.equal(formatKeyCode('AltLeft'), 'L-ALT');
  assert.equal(formatKeyCode('AltRight'), 'R-ALT');
  assert.equal(formatKeyCode('ArrowUp'), 'UP');
  assert.equal(formatKeyCode('ArrowLeft'), 'LEFT');
  assert.equal(formatKeyCode('Tab'), 'TAB');
  assert.equal(formatKeyCode('Enter'), 'ENTER');
  assert.equal(formatKeyCode('Backspace'), 'BKSP');
  assert.equal(formatKeyCode('BracketLeft'), '[');
  assert.equal(formatKeyCode('BracketRight'), ']');
  assert.equal(formatKeyCode('Minus'), '-');
  assert.equal(formatKeyCode('Equal'), '=');
  assert.equal(formatKeyCode('Mouse0'), 'LMB');
  assert.equal(formatKeyCode('Mouse2'), 'RMB');
  assert.equal(formatKeyCode('Space'), 'SPACE');
});
