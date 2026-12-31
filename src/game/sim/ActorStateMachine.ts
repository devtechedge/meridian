import { FireMode, WeaponStats } from '../types';

export interface ChamberAmmoState {
  magAmmo: number;
  chamberRound: boolean; // +1 tactical reload bonus
  reserveAmmo: number;
  magSize: number;
}

export interface ReloadSpec {
  isEmptyReload: boolean;
  durationSec: number;
  stageTimestamps: [number, number, number]; // magOut, magIn, boltRelease/ready
}

export interface WeaponErgonomics {
  adsSpeedMult: number;
  sprintToFireMult: number;
  swayMult: number;
  moveInertiaMult: number;
}

export interface DownedState {
  active: boolean;
  bleedoutSec: number;
  reviveProgress: number; // 0..1
  reviverId: string | null;
}

export function computeEffectiveAmmoCount(state: ChamberAmmoState): number {
  return state.magAmmo + (state.chamberRound ? 1 : 0);
}

/**
 * Computes tactical vs empty reload timings. Tactical reloads retain the +1 round in the chamber
 * and skip the charging-handle / bolt-release stage.
 */
export function beginTacticalReload(
  state: ChamberAmmoState,
  baseReloadSec: number
): ReloadSpec | null {
  if (state.reserveAmmo <= 0) return null;
  if (state.magAmmo >= state.magSize && state.chamberRound) return null;
  if (state.magAmmo >= state.magSize && !state.chamberRound) {
    // Allow chambering when full mag sits behind empty chamber
    const d = Math.max(0.45, baseReloadSec * 0.45);
    return {
      isEmptyReload: true,
      durationSec: d,
      stageTimestamps: [d * 0.1, d * 0.25, d * 0.85],
    };
  }

  const isEmptyReload = !state.chamberRound && state.magAmmo <= 0;
  const durationSec = Math.max(
    0.65,
    isEmptyReload ? baseReloadSec * 1.18 : baseReloadSec * 0.88
  );
  return {
    isEmptyReload,
    durationSec,
    stageTimestamps: isEmptyReload
      ? [durationSec * 0.28, durationSec * 0.62, durationSec * 0.88]
      : [durationSec * 0.32, durationSec * 0.72, durationSec * 0.96],
  };
}

export function finishTacticalReload(
  state: ChamberAmmoState,
  isEmptyReload: boolean
): ChamberAmmoState {
  const needed = Math.max(0, state.magSize - state.magAmmo);
  const take = Math.min(needed, state.reserveAmmo);
  let magAmmo = state.magAmmo + take;
  let reserveAmmo = state.reserveAmmo - take;
  let chamberRound = state.chamberRound;

  if (!chamberRound && magAmmo > 0) {
    // Chamber one round from the loaded magazine on empty reload
    magAmmo -= 1;
    chamberRound = true;
  } else if (!isEmptyReload && !chamberRound && reserveAmmo > 0 && magAmmo === state.magSize) {
    chamberRound = true;
    reserveAmmo -= 1;
  }

  return {
    magAmmo,
    chamberRound,
    reserveAmmo,
    magSize: state.magSize,
  };
}

export function consumeShotAmmo(state: ChamberAmmoState): { ok: boolean; next: ChamberAmmoState } {
  if (state.chamberRound) {
    if (state.magAmmo > 0) {
      // Bolt cycles next round from magazine into chamber
      return {
        ok: true,
        next: {
          ...state,
          magAmmo: state.magAmmo - 1,
          chamberRound: true,
        },
      };
    }
    return {
      ok: true,
      next: { ...state, chamberRound: false },
    };
  }
  if (state.magAmmo > 0) {
    return {
      ok: true,
      next: { ...state, magAmmo: state.magAmmo - 1, chamberRound: false },
    };
  }
  return { ok: false, next: state };
}

export function cycleFireMode(current: FireMode, allowed: readonly FireMode[]): FireMode {
  if (allowed.length === 0) return current;
  const idx = allowed.indexOf(current);
  return allowed[(idx + 1) % allowed.length];
}

export function stepBarrelGlow(
  currentGlow: number,
  barrelHeat: number,
  dt: number
): number {
  const target = Math.max(0, Math.min(1, (barrelHeat - 0.35) / 0.65));
  const rate = target > currentGlow ? 5.5 : 1.35;
  return currentGlow + (target - currentGlow) * Math.min(1, dt * rate);
}

export function computeWeaponErgonomics(stats: WeaponStats): WeaponErgonomics {
  const weight = Math.max(1.0, Math.min(9.5, stats.weightKg ?? (100 - stats.mobility) * 0.08 + 1.8));
  const norm = (weight - 2.0) / 6.0; // 0 light pistol/SMG .. 1 heavy LMG/sniper
  return {
    adsSpeedMult: Math.max(0.62, Math.min(1.3, 1.15 - norm * 0.48)),
    sprintToFireMult: Math.max(0.65, Math.min(1.3, 1.12 - norm * 0.44)),
    swayMult: Math.max(0.65, Math.min(1.45, 0.78 + norm * 0.56)),
    moveInertiaMult: Math.max(0.72, Math.min(1.35, 0.85 + norm * 0.42)),
  };
}

export function createDownedState(): DownedState {
  return { active: false, bleedoutSec: 18, reviveProgress: 0, reviverId: null };
}

export function stepDownedState(
  state: DownedState,
  dt: number,
  beingRevivedBy: string | null
): 'alive' | 'downed' | 'revived' | 'bled_out' {
  if (!state.active) return 'alive';
  if (beingRevivedBy) {
    state.reviverId = beingRevivedBy;
    state.reviveProgress = Math.min(1, state.reviveProgress + dt / 2.8);
    if (state.reviveProgress >= 1) {
      state.active = false;
      state.reviveProgress = 0;
      state.reviverId = null;
      return 'revived';
    }
    return 'downed';
  }
  state.reviverId = null;
  state.reviveProgress = Math.max(0, state.reviveProgress - dt * 0.4);
  state.bleedoutSec = Math.max(0, state.bleedoutSec - dt);
  if (state.bleedoutSec <= 0) {
    state.active = false;
    return 'bled_out';
  }
  return 'downed';
}
