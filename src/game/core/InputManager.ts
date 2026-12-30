export type KeybindAction =
  | 'moveForward'
  | 'moveBackward'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'crouch'
  | 'prone'
  | 'sprint'
  | 'leanLeft'
  | 'leanRight'
  | 'reload'
  | 'interact'
  | 'inspect'
  | 'grenade'
  | 'tactical'
  | 'melee'
  | 'swapPrimary'
  | 'swapSecondary'
  | 'toggleCamera'
  | 'toggleBodycam'
  | 'swapShoulder'
  | 'streakRecon'
  | 'streakTurret'
  | 'streakOrbital';

export type KeybindMap = Record<KeybindAction, string>;

export const DEFAULT_KEYBINDS: KeybindMap = {
  moveForward: 'KeyW',
  moveBackward: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  crouch: 'KeyC',
  prone: 'KeyZ',
  sprint: 'ShiftLeft',
  leanLeft: 'KeyQ',
  leanRight: 'KeyE',
  reload: 'KeyR',
  interact: 'KeyT',
  inspect: 'KeyI',
  grenade: 'KeyG',
  tactical: 'Digit4',
  melee: 'KeyF',
  swapPrimary: 'Digit1',
  swapSecondary: 'Digit2',
  toggleCamera: 'KeyV',
  toggleBodycam: 'KeyB',
  swapShoulder: 'KeyX',
  streakRecon: 'Digit5',
  streakTurret: 'Digit6',
  streakOrbital: 'Digit7',
};

export const KEYBIND_LABELS: Record<KeybindAction, string> = {
  moveForward: 'Move Forward',
  moveBackward: 'Move Backward',
  moveLeft: 'Move Left',
  moveRight: 'Move Right',
  jump: 'Jump / Mantle',
  crouch: 'Crouch / Slide',
  prone: 'Prone',
  sprint: 'Sprint (2x Tac-Sprint)',
  leanLeft: 'Lean Left',
  leanRight: 'Lean Right',
  reload: 'Reload',
  interact: 'Interact / Use',
  inspect: 'Inspect Weapon',
  grenade: 'Frag Grenade',
  tactical: 'Tactical Grenade',
  melee: 'Melee Strike',
  swapPrimary: 'Primary Weapon',
  swapSecondary: 'Secondary Weapon',
  toggleCamera: 'Toggle FPP / TPP',
  toggleBodycam: 'Toggle Bodycam',
  swapShoulder: 'Swap TPP Shoulder',
  streakRecon: 'Recon Drone',
  streakTurret: 'Auto Turret',
  streakOrbital: 'Orbital Strike',
};

const SPECIAL_KEY_LABELS: Record<string, string> = {
  ShiftLeft: 'L-SHIFT',
  ShiftRight: 'R-SHIFT',
  ControlLeft: 'L-CTRL',
  ControlRight: 'R-CTRL',
  AltLeft: 'L-ALT',
  AltRight: 'R-ALT',
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  Space: 'SPACE',
  Tab: 'TAB',
  Enter: 'ENTER',
  Backspace: 'BKSP',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Mouse0: 'LMB',
  Mouse1: 'MMB',
  Mouse2: 'RMB',
  Mouse3: 'M4',
  Mouse4: 'M5',
};

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return SPECIAL_KEY_LABELS[code] ?? code.toUpperCase();
}

export function findKeybindConflicts(binds: KeybindMap): Partial<Record<KeybindAction, KeybindAction[]>> {
  const conflicts: Partial<Record<KeybindAction, KeybindAction[]>> = {};
  const entries = Object.entries(binds) as Array<[KeybindAction, string]>;
  for (let i = 0; i < entries.length; i++) {
    const [actA, codeA] = entries[i];
    for (let j = i + 1; j < entries.length; j++) {
      const [actB, codeB] = entries[j];
      if (codeA !== codeB) continue;
      (conflicts[actA] ??= []).push(actB);
      (conflicts[actB] ??= []).push(actA);
    }
  }
  return conflicts;
}

/**
 * Pure input-buffering, coyote-time, and double-tap tac-sprint state manager.
 * Decoupled from DOM so jump buffering (120 ms) and coyote time (100 ms) are unit-testable.
 */
export class InputBufferState {
  public static readonly JUMP_BUFFER_SEC = 0.12;
  public static readonly COYOTE_TIME_SEC = 0.1;
  public static readonly RELOAD_BUFFER_SEC = 0.16;
  public static readonly SWAP_BUFFER_SEC = 0.18;
  public static readonly DOUBLE_TAP_WINDOW_MS = 320;

  private jumpBufferTimer = 0;
  private coyoteTimer = 0;
  private reloadBufferTimer = 0;
  private swapBufferSlot: 'primary' | 'secondary' | null = null;
  private swapBufferTimer = 0;
  private lastSprintTapMs = -1000;

  public reset(): void {
    this.jumpBufferTimer = 0;
    this.coyoteTimer = 0;
    this.reloadBufferTimer = 0;
    this.swapBufferSlot = null;
    this.swapBufferTimer = 0;
    this.lastSprintTapMs = -1000;
  }

  public tick(dt: number, grounded: boolean): void {
    if (grounded) {
      this.coyoteTimer = InputBufferState.COYOTE_TIME_SEC;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    this.reloadBufferTimer = Math.max(0, this.reloadBufferTimer - dt);
    if (this.swapBufferTimer > 0) {
      this.swapBufferTimer = Math.max(0, this.swapBufferTimer - dt);
      if (this.swapBufferTimer <= 0) this.swapBufferSlot = null;
    }
  }

  public queueJump(): void {
    this.jumpBufferTimer = InputBufferState.JUMP_BUFFER_SEC;
  }

  public consumeJumpIfAllowed(): boolean {
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      return true;
    }
    return false;
  }

  public queueReload(): void {
    this.reloadBufferTimer = InputBufferState.RELOAD_BUFFER_SEC;
  }

  public consumeReload(): boolean {
    if (this.reloadBufferTimer > 0) {
      this.reloadBufferTimer = 0;
      return true;
    }
    return false;
  }

  public queueSwap(slot: 'primary' | 'secondary'): void {
    this.swapBufferSlot = slot;
    this.swapBufferTimer = InputBufferState.SWAP_BUFFER_SEC;
  }

  public consumeSwap(): 'primary' | 'secondary' | null {
    if (!this.swapBufferSlot || this.swapBufferTimer <= 0) return null;
    const slot = this.swapBufferSlot;
    this.swapBufferSlot = null;
    this.swapBufferTimer = 0;
    return slot;
  }

  public registerSprintTap(nowMs: number): boolean {
    const isDouble =
      this.lastSprintTapMs >= 0 && nowMs - this.lastSprintTapMs <= InputBufferState.DOUBLE_TAP_WINDOW_MS;
    this.lastSprintTapMs = isDouble ? -1000 : nowMs;
    return isDouble;
  }
}
