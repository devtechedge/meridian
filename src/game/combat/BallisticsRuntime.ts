import { Vec3 } from '../types';

export interface SmokeVolume {
  x: number;
  y: number;
  z: number;
  radius: number;
  remaining: number;
}

export interface GrenadeKinematicsState {
  pos: Vec3;
  vel: Vec3;
  fuse: number;
  bounces: number;
}

/**
 * Pure ballistics helpers for grenade parabolic bounce integration,
 * blast falloff damage, and smoke-cloud line-of-sight occlusion.
 */
export function stepGrenadeKinematics(
  state: GrenadeKinematicsState,
  dt: number,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  floorY = 0.12
): { detonate: boolean; bounced: boolean } {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  state.fuse -= safeDt;
  state.vel.y -= 18 * safeDt;
  let nx = state.pos.x + state.vel.x * safeDt;
  const ny = state.pos.y + state.vel.y * safeDt;
  let nz = state.pos.z + state.vel.z * safeDt;
  let bounced = false;

  if (ny <= floorY) {
    state.pos.y = floorY;
    if (Math.abs(state.vel.y) > 0.8) bounced = true;
    state.vel.y = Math.abs(state.vel.y) * 0.42;
    state.vel.x *= 0.65;
    state.vel.z *= 0.65;
    state.bounces++;
  } else {
    state.pos.y = ny;
  }

  const minX = bounds.minX + 0.5;
  const maxX = bounds.maxX - 0.5;
  const minZ = bounds.minZ + 0.5;
  const maxZ = bounds.maxZ - 0.5;

  if (nx < minX || nx > maxX) {
    nx = Math.max(minX, Math.min(maxX, nx));
    state.vel.x = -state.vel.x * 0.52;
    bounced = true;
  }
  if (nz < minZ || nz > maxZ) {
    nz = Math.max(minZ, Math.min(maxZ, nz));
    state.vel.z = -state.vel.z * 0.52;
    bounced = true;
  }

  state.pos.x = nx;
  state.pos.z = nz;
  return { detonate: state.fuse <= 0, bounced };
}

export function isSegmentSmokeOccluded(
  a: Vec3,
  b: Vec3,
  smokeZones: readonly SmokeVolume[]
): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-4) return false;
  for (let i = 0; i < smokeZones.length; i++) {
    const s = smokeZones[i];
    if (s.remaining <= 0) continue;
    const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / lenSq));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    if (Math.hypot(px - s.x, pz - s.z) < s.radius) {
      return true;
    }
  }
  return false;
}

export function computeBlastFalloffDamage(distance: number, radius: number, maxDamage: number): number {
  if (distance >= radius || radius <= 0) return 0;
  const ratio = 1 - Math.max(0, distance) / radius;
  return Math.round(maxDamage * Math.pow(ratio, 1.35));
}
