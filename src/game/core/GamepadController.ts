export interface GamepadInputFrame {
  connected: boolean;
  moveX: number; // -1..1
  moveY: number; // -1..1 (+forward)
  lookX: number; // -1..1 (exponential response curve)
  lookY: number; // -1..1
  fire: boolean;
  ads: boolean;
  jumpPressed: boolean;
  reloadPressed: boolean;
  crouchPressed: boolean;
  sprintHeld: boolean;
  meleePressed: boolean;
  grenadePressed: boolean;
  swapPressed: boolean;
}

export const EMPTY_GAMEPAD_FRAME: GamepadInputFrame = {
  connected: false,
  moveX: 0,
  moveY: 0,
  lookX: 0,
  lookY: 0,
  fire: false,
  ads: false,
  jumpPressed: false,
  reloadPressed: false,
  crouchPressed: false,
  sprintHeld: false,
  meleePressed: false,
  grenadePressed: false,
  swapPressed: false,
};

export function applyRadialDeadzone(raw: number, deadzone = 0.14): number {
  if (!Number.isFinite(raw)) return 0;
  const abs = Math.abs(raw);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / Math.max(0.001, 1 - deadzone);
  return Math.sign(raw) * Math.min(1, scaled);
}

export function applyExpoCurve(val: number, exponent = 1.65): number {
  const clamped = Math.max(-1, Math.min(1, val));
  return Math.sign(clamped) * Math.pow(Math.abs(clamped), exponent);
}

/**
 * Pure button-edge & analog stick decoder for standard Web Gamepad layout.
 * Separated from navigator.getGamepads() for deterministic unit testing.
 */
export class GamepadStateDecoder {
  private prevButtons: boolean[] = [];

  public reset(): void {
    this.prevButtons.length = 0;
  }

  public decode(
    axes: readonly number[],
    buttons: ReadonlyArray<{ pressed: boolean; value: number }>,
    sensitivity = 1.0
  ): GamepadInputFrame {
    const isPressed = (idx: number) => Boolean(buttons[idx]?.pressed);
    const justPressed = (idx: number) => isPressed(idx) && !this.prevButtons[idx];
    const trig = (idx: number) => (buttons[idx]?.value ?? (buttons[idx]?.pressed ? 1 : 0)) > 0.35;

    const sens = Math.max(0.3, Math.min(3.0, Number.isFinite(sensitivity) ? sensitivity : 1.0));
    const frame: GamepadInputFrame = {
      connected: true,
      moveX: applyRadialDeadzone(axes[0] ?? 0, 0.15),
      moveY: -applyRadialDeadzone(axes[1] ?? 0, 0.15),
      lookX: applyExpoCurve(applyRadialDeadzone(axes[2] ?? 0, 0.14)) * sens,
      lookY: applyExpoCurve(applyRadialDeadzone(axes[3] ?? 0, 0.14)) * sens,
      ads: trig(6), // LT
      fire: trig(7), // RT
      jumpPressed: justPressed(0), // A / Cross
      crouchPressed: justPressed(1), // B / Circle
      reloadPressed: justPressed(2), // X / Square
      swapPressed: justPressed(3), // Y / Triangle
      grenadePressed: justPressed(5), // RB
      meleePressed: justPressed(11), // R3
      sprintHeld: isPressed(10) || isPressed(4), // L3 or LB
    };

    this.prevButtons = buttons.map((b) => Boolean(b.pressed));
    return frame;
  }
}

export function pollBrowserGamepad(decoder: GamepadStateDecoder, sensitivity = 1.0): GamepadInputFrame {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return EMPTY_GAMEPAD_FRAME;
  }
  const pads = navigator.getGamepads();
  for (let i = 0; i < pads.length; i++) {
    const gp = pads[i];
    if (gp && gp.connected) {
      return decoder.decode(gp.axes, gp.buttons, sensitivity);
    }
  }
  return EMPTY_GAMEPAD_FRAME;
}

export function triggerGamepadRumble(durationMs: number, strongMagnitude: number, weakMagnitude = 0.25): void {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
  const pads = navigator.getGamepads();
  for (let i = 0; i < pads.length; i++) {
    const gp = pads[i];
    const actuator = gp?.vibrationActuator;
    if (actuator && typeof actuator.playEffect === 'function') {
      void actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: Math.max(20, Math.min(400, durationMs)),
          strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
          weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
        })
        .catch(() => {
          // Rumble unsupported by device
        });
      break;
    }
  }
}
