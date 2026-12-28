import { AABB, BoxGeometryDef, DestructibleDef, HitZone, Vec3 } from '../types';

export interface RayHitResult {
  distance: number;
  point: Vec3;
  normal: Vec3;
  aabb: AABB;
  exitDistance: number;
}

export function boxDefToAABB(b: BoxGeometryDef): AABB {
  return {
    id: b.id,
    minX: b.x - b.w * 0.5,
    maxX: b.x + b.w * 0.5,
    minY: b.y,
    maxY: b.y + b.h,
    minZ: b.z - b.d * 0.5,
    maxZ: b.z + b.d * 0.5,
    material: b.material,
    penetrable: Boolean(b.penetrable),
    isRamp: b.isRamp,
    rampDir: b.rampDir,
    mantleable: b.mantleable,
    active: true,
  };
}

export function destructibleToAABB(d: DestructibleDef): AABB {
  return {
    id: `dest_${d.id}`,
    minX: d.x - d.w * 0.5,
    maxX: d.x + d.w * 0.5,
    minY: d.y,
    maxY: d.y + d.h,
    minZ: d.z - d.d * 0.5,
    maxZ: d.z + d.d * 0.5,
    material:
      d.kind === 'glass'
        ? 'glass'
        : d.kind === 'crate'
          ? 'wood'
          : d.kind === 'conduit'
            ? 'conduit'
            : 'concrete',
    penetrable: d.kind === 'glass' || d.kind === 'crate',
    destructibleId: d.id,
    active: true,
  };
}

export function computeRampHeight(box: AABB, x: number, z: number): number | null {
  if (!box.isRamp || !box.rampDir) return null;
  if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) return null;
  let t = 0;
  if (box.rampDir === 'nz') {
    t = (box.maxZ - z) / Math.max(0.001, box.maxZ - box.minZ);
  } else if (box.rampDir === 'pz') {
    t = (z - box.minZ) / Math.max(0.001, box.maxZ - box.minZ);
  } else if (box.rampDir === 'px') {
    t = (x - box.minX) / Math.max(0.001, box.maxX - box.minX);
  } else {
    t = (box.maxX - x) / Math.max(0.001, box.maxX - box.minX);
  }
  t = Math.max(0, Math.min(1, t));
  return box.minY + t * (box.maxY - box.minY);
}

export interface PlayerMoveResult {
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
  canMantle: boolean;
  mantleTargetY: number;
  groundMaterial: AABB['material'];
}

export function resolvePlayerPhysics(
  pos: Vec3,
  vy: number,
  dx: number,
  dz: number,
  radius: number,
  height: number,
  dt: number,
  colliders: AABB[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
): PlayerMoveResult {
  let x = pos.x;
  let y = pos.y;
  let z = pos.z;
  let nextVy = vy - 23.0 * dt;
  const stepHeight = 0.52;
  let canMantle = false;
  let mantleTargetY = y;

  // Separate X and Z resolution for crisp wall sliding
  const tryMoveAxis = (axis: 'x' | 'z', delta: number) => {
    if (Math.abs(delta) < 1e-6) return;
    if (axis === 'x') x += delta;
    else z += delta;

    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (!b.active) continue;
      if (b.isRamp) continue;
      if (b.minY >= y + height || b.maxY <= y + 0.05) continue;

      const closestX = Math.max(b.minX, Math.min(x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(z, b.maxZ));
      const diffX = x - closestX;
      const diffZ = z - closestZ;
      const distSq = diffX * diffX + diffZ * diffZ;

      if (distSq < radius * radius) {
        // Step up low curbs automatically
        if (b.maxY - y <= stepHeight) {
          y = b.maxY;
          continue;
        }
        // Check waist-high mantle opportunity
        if (b.mantleable && b.maxY - y <= 1.45 && b.maxY - y > stepHeight) {
          canMantle = true;
          mantleTargetY = Math.max(mantleTargetY, b.maxY);
        }
        if (axis === 'x') {
          if (x < (b.minX + b.maxX) * 0.5) x = b.minX - radius;
          else x = b.maxX + radius;
        } else {
          if (z < (b.minZ + b.maxZ) * 0.5) z = b.minZ - radius;
          else z = b.maxZ + radius;
        }
      }
    }
  };

  tryMoveAxis('x', dx);
  tryMoveAxis('z', dz);

  // Clamp to map bounds
  x = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  z = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, z));

  // Vertical integration + ground/ramp/platform checks
  let nextY = y + nextVy * dt;
  let floorY = 0;
  let groundMaterial: AABB['material'] = 'concrete';

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active) continue;
    if (x + radius * 0.6 < b.minX || x - radius * 0.6 > b.maxX) continue;
    if (z + radius * 0.6 < b.minZ || z - radius * 0.6 > b.maxZ) continue;

    if (b.isRamp) {
      const rh = computeRampHeight(b, x, z);
      if (rh !== null && rh <= y + 0.9 && rh >= floorY) {
        floorY = rh;
        groundMaterial = b.material;
      }
      continue;
    }

    // Platform beneath feet
    if (b.maxY <= y + stepHeight + 0.15 && b.maxY >= floorY) {
      floorY = b.maxY;
      groundMaterial = b.material;
    }

    // Ceiling bump
    if (nextVy > 0 && b.minY >= y + height - 0.15 && b.minY <= nextY + height) {
      nextY = b.minY - height;
      nextVy = 0;
    }
  }

  let grounded = false;
  if (nextY <= floorY) {
    nextY = floorY;
    nextVy = 0;
    grounded = true;
  }

  return {
    x,
    y: nextY,
    z,
    vy: nextVy,
    grounded,
    canMantle,
    mantleTargetY,
    groundMaterial,
  };
}

/**
 * Fast slab-method ray vs AABB intersection. Returns entry/exit distances & hit normal.
 */
export function rayIntersectAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: AABB,
  maxDist: number
): RayHitResult | null {
  let tmin = 0;
  let tmax = maxDist;
  let nx = 0;
  let ny = 0;
  let nz = 0;

  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (ox < box.minX || ox > box.maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (box.minX - ox) * inv;
    let t2 = (box.maxX - ox) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = sign;
      ny = 0;
      nz = 0;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dy) < 1e-8) {
    if (oy < box.minY || oy > box.maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (box.minY - oy) * inv;
    let t2 = (box.maxY - oy) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = sign;
      nz = 0;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (oz < box.minZ || oz > box.maxZ) return null;
  } else {
    const inv = 1 / dz;
    let t1 = (box.minZ - oz) * inv;
    let t2 = (box.maxZ - oz) * inv;
    let sign = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = 0;
      nz = sign;
    }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (tmin < 0 || tmin > maxDist) return null;

  return {
    distance: tmin,
    exitDistance: tmax,
    point: {
      x: ox + dx * tmin,
      y: oy + dy * tmin,
      z: oz + dz * tmin,
    },
    normal: { x: nx, y: ny, z: nz },
    aabb: box,
  };
}

export function raycastWorld(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  colliders: AABB[],
  ignoreGlass = false
): RayHitResult | null {
  let closest: RayHitResult | null = null;
  let bestDist = maxDist;

  // Floor plane y = 0
  if (dir.y < -1e-6 && origin.y > 0) {
    const tFloor = -origin.y / dir.y;
    if (tFloor > 0 && tFloor < bestDist) {
      bestDist = tFloor;
      closest = {
        distance: tFloor,
        exitDistance: tFloor,
        point: {
          x: origin.x + dir.x * tFloor,
          y: 0,
          z: origin.z + dir.z * tFloor,
        },
        normal: { x: 0, y: 1, z: 0 },
        aabb: {
          id: 'floor',
          minX: -999,
          maxX: 999,
          minY: -1,
          maxY: 0,
          minZ: -999,
          maxZ: 999,
          material: 'concrete',
          penetrable: false,
          active: true,
        },
      };
    }
  }

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active) continue;
    if (ignoreGlass && b.material === 'glass') continue;
    const hit = rayIntersectAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, b, bestDist);
    if (hit && hit.distance < bestDist) {
      bestDist = hit.distance;
      closest = hit;
    }
  }

  return closest;
}

export function hasLineOfSight(a: Vec3, b: Vec3, colliders: AABB[]): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return true;
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  const hit = raycastWorld(a, dir, dist - 0.15, colliders, true);
  return hit === null;
}

/**
 * Pure vertical hit-zone classifier relative to actor base Y and stance height.
 */
export function classifyHitZone(hitY: number, actorBaseY: number, actorHeight: number): HitZone {
  const rel = (hitY - actorBaseY) / Math.max(0.5, actorHeight);
  if (rel >= 0.78) return 'head';
  if (rel >= 0.48) return 'upper_torso';
  if (rel >= 0.28) return 'lower_torso';
  return 'limb';
}

export function getHitZoneMultiplier(
  zone: HitZone,
  headMult: number,
  upperMult: number,
  lowerMult: number,
  limbMult: number
): number {
  switch (zone) {
    case 'head':
      return headMult;
    case 'upper_torso':
      return upperMult;
    case 'lower_torso':
      return lowerMult;
    case 'limb':
      return limbMult;
  }
}

/**
 * Anti-spawn-trap scorer: prefers spawn points far from alive enemies.
 */
export function chooseBestSpawn(candidates: Vec3[], enemyPositions: Vec3[]): Vec3 {
  if (candidates.length === 0) return { x: 0, y: 0, z: 0 };
  if (enemyPositions.length === 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  let best = candidates[0];
  let bestScore = -Infinity;

  for (const sp of candidates) {
    let minDist = Infinity;
    for (const ep of enemyPositions) {
      const d = Math.hypot(sp.x - ep.x, sp.z - ep.z);
      if (d < minDist) minDist = d;
    }
    const score = minDist + Math.random() * 4.5;
    if (score > bestScore) {
      bestScore = score;
      best = sp;
    }
  }
  return best;
}

export function getStanceHeight(stance: 'stand' | 'crouch' | 'prone' | 'slide'): number {
  switch (stance) {
    case 'stand':
      return 1.78;
    case 'crouch':
      return 1.2;
    case 'slide':
      return 0.92;
    case 'prone':
      return 0.62;
  }
}

export function getEyeOffset(stance: 'stand' | 'crouch' | 'prone' | 'slide'): number {
  switch (stance) {
    case 'stand':
      return 1.62;
    case 'crouch':
      return 1.06;
    case 'slide':
      return 0.8;
    case 'prone':
      return 0.45;
  }
}
