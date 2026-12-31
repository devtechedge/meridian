import { Vec3 } from '../types';

export interface TwoBoneIKResult {
  hipAngleX: number;
  kneeAngleX: number;
  reachable: boolean;
  clampedDistance: number;
}

export interface UpperBodyAimOffset {
  spinePitch: number;
  spineYaw: number;
  headPitch: number;
  headYaw: number;
}

export interface RagdollBodyState {
  pos: Vec3;
  vel: Vec3;
  rotX: number;
  rotZ: number;
  angVelX: number;
  angVelZ: number;
  ageSec: number;
  settled: boolean;
}

/**
 * Analytical 2-bone IK solver (law of cosines) for ramp foot-grounding
 * and left-hand foregrip/handguard anchoring. Zero allocations.
 */
export function solveTwoBoneIK(
  targetDistance: number,
  upperLen: number,
  lowerLen: number,
  bendSign: 1 | -1 = 1
): TwoBoneIKResult {
  const safeU = Math.max(0.01, upperLen);
  const safeL = Math.max(0.01, lowerLen);
  const minReach = Math.abs(safeU - safeL) + 0.005;
  const maxReach = safeU + safeL - 0.005;
  const d = Math.max(minReach, Math.min(maxReach, targetDistance));
  const reachable = targetDistance >= minReach && targetDistance <= maxReach;

  const cosHip = (safeU * safeU + d * d - safeL * safeL) / (2 * safeU * d);
  const cosKnee = (safeU * safeU + safeL * safeL - d * d) / (2 * safeU * safeL);
  const clampedHip = Math.max(-1, Math.min(1, cosHip));
  const clampedKnee = Math.max(-1, Math.min(1, cosKnee));

  const hipAngleX = bendSign * Math.acos(clampedHip);
  const kneeAngleX = -bendSign * (Math.PI - Math.acos(clampedKnee));

  return {
    hipAngleX,
    kneeAngleX,
    reachable,
    clampedDistance: d,
  };
}

/**
 * Computes foot height adjustment offset so boots plant flush on ramps and uneven pits.
 */
export function computeFootGroundOffset(
  actorBaseY: number,
  sampledGroundY: number,
  maxStepM = 0.42
): number {
  const delta = sampledGroundY - actorBaseY;
  return Math.max(-maxStepM, Math.min(maxStepM, delta));
}

/**
 * Distributes vertical pitch and horizontal lean/twist across spine and head for TPP realism.
 */
export function computeUpperBodyAimOffset(
  pitchRad: number,
  leanAmount: number
): UpperBodyAimOffset {
  const safePitch = Math.max(-1.25, Math.min(1.25, pitchRad));
  const safeLean = Math.max(-1, Math.min(1, leanAmount));
  return {
    spinePitch: safePitch * 0.48,
    spineYaw: safeLean * 0.14,
    headPitch: safePitch * 0.52,
    headYaw: safeLean * 0.08,
  };
}

/**
 * Creates an impulse-driven articulated ragdoll body state oriented by the killing shot vector.
 */
export function createRagdollState(
  pos: Vec3,
  impulseDir: Vec3,
  impulseStrength = 5.2,
  isHeadshot = false
): RagdollBodyState {
  const len = Math.hypot(impulseDir.x, impulseDir.y, impulseDir.z) || 1;
  const nx = impulseDir.x / len;
  const nz = impulseDir.z / len;
  const mult = isHeadshot ? 1.35 : 1.0;
  return {
    pos: { x: pos.x, y: pos.y + 0.05, z: pos.z },
    vel: {
      x: nx * impulseStrength * 0.55 * mult,
      y: Math.max(0.8, (isHeadshot ? 1.9 : 1.1) + Math.abs(impulseDir.y) * 1.2),
      z: nz * impulseStrength * 0.55 * mult,
    },
    rotX: 0,
    rotZ: 0,
    angVelX: nz * (isHeadshot ? 5.8 : 4.2),
    angVelZ: -nx * (isHeadshot ? 4.4 : 3.1),
    ageSec: 0,
    settled: false,
  };
}

/**
 * Steps ragdoll settlement against floor height with linear/angular damping.
 */
export function stepRagdollState(state: RagdollBodyState, floorY: number, dt: number): void {
  if (state.settled || dt <= 0) return;
  const safeDt = Math.min(0.05, dt);
  state.ageSec += safeDt;

  state.vel.y -= 16.5 * safeDt;
  state.pos.x += state.vel.x * safeDt;
  state.pos.y += state.vel.y * safeDt;
  state.pos.z += state.vel.z * safeDt;

  state.rotX = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, state.rotX + state.angVelX * safeDt));
  state.rotZ = Math.max(-Math.PI * 0.48, Math.min(Math.PI * 0.48, state.rotZ + state.angVelZ * safeDt));

  if (state.pos.y <= floorY + 0.18) {
    state.pos.y = floorY + 0.18;
    state.vel.y = Math.abs(state.vel.y) > 0.6 ? -state.vel.y * 0.25 : 0;
    state.vel.x *= Math.exp(-9.5 * safeDt);
    state.vel.z *= Math.exp(-9.5 * safeDt);
    state.angVelX *= Math.exp(-7.5 * safeDt);
    state.angVelZ *= Math.exp(-7.5 * safeDt);
  }

  const speed = Math.hypot(state.vel.x, state.vel.y, state.vel.z);
  const ang = Math.hypot(state.angVelX, state.angVelZ);
  if ((speed < 0.08 && ang < 0.1 && state.ageSec > 0.45) || state.ageSec > 4.2) {
    state.settled = true;
  }
}
