import { AABB, Vec3 } from '../types';

export interface OcclusionResult {
  ratio: number; // 0 (clear LOS) .. 1 (heavily occluded)
  lowPassHz: number; // 850..19500
  gainScale: number; // 0.36..1.0
  solidCount: number;
}

/**
 * Pure ray-vs-AABB occlusion estimator used to muffle distant gunfire,
 * explosions, and footsteps behind concrete/metal cover without allocating garbage.
 */
export function computeAudioOcclusion(
  listenerPos: Vec3,
  sourcePos: Vec3,
  colliders: readonly AABB[],
  maxWalls = 3
): OcclusionResult {
  const dx = sourcePos.x - listenerPos.x;
  const dy = sourcePos.y - listenerPos.y;
  const dz = sourcePos.z - listenerPos.z;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq < 1e-4) {
    return { ratio: 0, lowPassHz: 19500, gainScale: 1.0, solidCount: 0 };
  }

  let solidCount = 0;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active || b.isRamp) continue;
    // Ignore thin low curbs and glass panels for audio muffling
    if (b.maxY - b.minY < 0.7 || b.material === 'glass') continue;

    let tMin = 0.0;
    let tMax = 1.0;

    if (Math.abs(dx) < 1e-6) {
      if (listenerPos.x < b.minX || listenerPos.x > b.maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (b.minX - listenerPos.x) * inv;
      let t2 = (b.maxX - listenerPos.x) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dy) < 1e-6) {
      if (listenerPos.y < b.minY || listenerPos.y > b.maxY) continue;
    } else {
      const inv = 1 / dy;
      let t1 = (b.minY - listenerPos.y) * inv;
      let t2 = (b.maxY - listenerPos.y) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dz) < 1e-6) {
      if (listenerPos.z < b.minZ || listenerPos.z > b.maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (b.minZ - listenerPos.z) * inv;
      let t2 = (b.maxZ - listenerPos.z) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    solidCount++;
    if (solidCount >= maxWalls) break;
  }

  const ratio = Math.min(1, solidCount / maxWalls);
  const lowPassHz = Math.round(19500 * Math.pow(0.055, ratio));
  const gainScale = Math.round((1.0 - ratio * 0.62) * 100) / 100;
  return { ratio, lowPassHz, gainScale, solidCount };
}
