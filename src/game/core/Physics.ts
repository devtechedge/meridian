import { AABB, BoxGeometryDef, DestructibleDef, HitZone, Vec3 } from '../types';

export interface RayHitResult {
  distance: number;
  point: Vec3;
  normal: Vec3;
  aabb: AABB;
  exitDistance: number;
}

export interface FloorPitBounds {
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
}

const _floorAABB: AABB = {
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
};

const _scratchDir: Vec3 = { x: 0, y: 0, z: 0 };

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

/**
 * Checks whether a cylinder at `pos` with `radius` has vertical clearance for `targetHeight`.
 */
export function canStand(
  pos: Vec3,
  radius: number,
  targetHeight: number,
  colliders: AABB[]
): boolean {
  const topY = pos.y + targetHeight;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active || b.isRamp) continue;
    if (pos.x + radius <= b.minX || pos.x - radius >= b.maxX) continue;
    if (pos.z + radius <= b.minZ || pos.z - radius >= b.maxZ) continue;
    if (b.minY < topY - 0.02 && b.maxY > pos.y + 0.15) {
      return false;
    }
  }
  return true;
}

/**
 * Samples the highest walkable surface beneath `(x, y, z)` including ramps, platforms, and sunken pits.
 */
export function sampleFloorHeight(
  x: number,
  z: number,
  y: number,
  colliders: AABB[],
  pit?: FloorPitBounds
): number {
  let floorY =
    pit && Math.abs(x - pit.x) <= pit.w * 0.5 && Math.abs(z - pit.z) <= pit.d * 0.5
      ? pit.y
      : 0;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active) continue;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    if (b.isRamp) {
      const rh = computeRampHeight(b, x, z);
      if (rh !== null && rh <= y + 0.9 && rh > floorY) floorY = rh;
    } else if (b.maxY <= y + 0.65 && b.maxY > floorY) {
      floorY = b.maxY;
    }
  }
  return floorY;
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
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  pit?: FloorPitBounds
): PlayerMoveResult {
  const safeDt = Math.min(0.05, Math.max(0, dt));
  let x = pos.x;
  let y = pos.y;
  let z = pos.z;
  // Clamp vertical speed to terminal velocity to eliminate tunneling on frame hitches
  let nextVy = Math.max(-52, vy - 23.0 * safeDt);
  const stepHeight = 0.52;
  let canMantle = false;
  let mantleTargetY = y;
  let pendingStepY = y;

  const hasStepHeadroom = (testX: number, testZ: number, targetY: number): boolean => {
    const topY = targetY + height;
    for (let j = 0; j < colliders.length; j++) {
      const c = colliders[j];
      if (!c.active || c.isRamp) continue;
      if (testX + radius <= c.minX || testX - radius >= c.maxX) continue;
      if (testZ + radius <= c.minZ || testZ - radius >= c.maxZ) continue;
      if (c.minY < topY - 0.02 && c.maxY > targetY + 0.1) return false;
    }
    return true;
  };

  // Horizontal resolution using minimum penetration axis to prevent diagonal corner snapping
  const resolveHorizontal = () => {
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (!b.active || b.isRamp) continue;
      if (b.minY >= y + height || b.maxY <= y + 0.05) continue;

      const closestX = Math.max(b.minX, Math.min(x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(z, b.maxZ));
      const diffX = x - closestX;
      const diffZ = z - closestZ;
      const distSq = diffX * diffX + diffZ * diffZ;

      if (distSq < radius * radius) {
        // Step up low curbs automatically only when ceiling headroom allows
        if (b.maxY - y <= stepHeight && b.maxY > pendingStepY && hasStepHeadroom(x, z, b.maxY)) {
          pendingStepY = b.maxY;
          continue;
        }
        // Waist-high mantle opportunity
        if (b.mantleable && b.maxY - y <= 1.45 && b.maxY - y > stepHeight) {
          canMantle = true;
          mantleTargetY = Math.max(mantleTargetY, b.maxY);
        }

        const dist = Math.sqrt(distSq);
        if (dist > 1e-6) {
          const push = radius - dist;
          x += (diffX / dist) * push;
          z += (diffZ / dist) * push;
        } else {
          // Center is inside box: push out along shallowest axis
          const penLeft = Math.abs(x - b.minX);
          const penRight = Math.abs(b.maxX - x);
          const penBack = Math.abs(z - b.minZ);
          const penFront = Math.abs(b.maxZ - z);
          const minPen = Math.min(penLeft, penRight, penBack, penFront);
          if (minPen === penLeft) x = b.minX - radius;
          else if (minPen === penRight) x = b.maxX + radius;
          else if (minPen === penBack) z = b.minZ - radius;
          else z = b.maxZ + radius;
        }
      }
    }
  };

  x += dx;
  resolveHorizontal();
  z += dz;
  resolveHorizontal();

  // Commit step-up after both axes resolve so Y isn't prematurely mutated
  if (pendingStepY > y) {
    y = pendingStepY;
  }

  // Clamp to map bounds
  x = Math.max(bounds.minX + radius, Math.min(bounds.maxX - radius, x));
  z = Math.max(bounds.minZ + radius, Math.min(bounds.maxZ - radius, z));

  // Base floor supports sunken areas (e.g., Drydock water pit at y = -0.18)
  let floorY =
    pit && Math.abs(x - pit.x) <= pit.w * 0.5 && Math.abs(z - pit.z) <= pit.d * 0.5
      ? pit.y
      : 0;
  let groundMaterial: AABB['material'] = 'concrete';

  // Vertical integration with unified radius and ceiling clamp
  const prevTop = y + height;
  let nextY = y + nextVy * safeDt;
  const minFootY = Math.min(y, nextY);

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active) continue;
    if (x + radius < b.minX || x - radius > b.maxX) continue;
    if (z + radius < b.minZ || z - radius > b.maxZ) continue;

    if (b.isRamp) {
      const rh = computeRampHeight(b, x, z);
      if (rh !== null && rh <= y + 0.9 && rh >= floorY) {
        floorY = rh;
        groundMaterial = b.material;
      }
      continue;
    }

    // Platform beneath feet (swept tolerance prevents tunneling through thin decks)
    if (b.maxY <= y + stepHeight + 0.15 && b.maxY >= floorY && b.maxY >= minFootY - 0.5) {
      floorY = b.maxY;
      groundMaterial = b.material;
    }

    // Ceiling bump
    if (nextVy > 0 && b.minY >= prevTop - 0.15 && b.minY <= nextY + height) {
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

function writeHitResult(
  out: RayHitResult | undefined,
  distance: number,
  exitDistance: number,
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  aabb: AABB
): RayHitResult {
  if (out) {
    out.distance = distance;
    out.exitDistance = exitDistance;
    out.point.x = px;
    out.point.y = py;
    out.point.z = pz;
    out.normal.x = nx;
    out.normal.y = ny;
    out.normal.z = nz;
    out.aabb = aabb;
    return out;
  }
  return {
    distance,
    exitDistance,
    point: { x: px, y: py, z: pz },
    normal: { x: nx, y: ny, z: nz },
    aabb,
  };
}

/**
 * Exact ray vs wedge-ramp intersection so bullets, LOS, and TPP camera spring-arms pass cleanly
 * through the open airspace above sloped ramps while hitting the slope plane, base, and back face.
 */
function rayIntersectRamp(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: AABB,
  maxDist: number,
  out?: RayHitResult
): RayHitResult | null {
  if (!box.rampDir) return null;
  const w = Math.max(0.001, box.maxX - box.minX);
  const h = Math.max(0.001, box.maxY - box.minY);
  const d = Math.max(0.001, box.maxZ - box.minZ);

  let bestT = maxDist;
  let exitT = 0;
  let found = false;
  let bnx = 0;
  let bny = 1;
  let bnz = 0;

  const eps = 1e-4;
  const testCandidate = (t: number, nx: number, ny: number, nz: number) => {
    if (t < 0 || t > maxDist) return;
    const px = ox + dx * t;
    const py = oy + dy * t;
    const pz = oz + dz * t;
    if (
      px < box.minX - eps ||
      px > box.maxX + eps ||
      pz < box.minZ - eps ||
      pz > box.maxZ + eps ||
      py < box.minY - eps ||
      py > box.maxY + eps
    ) {
      return;
    }
    const rh = computeRampHeight(box, Math.max(box.minX, Math.min(box.maxX, px)), Math.max(box.minZ, Math.min(box.maxZ, pz)));
    if (rh === null || py > rh + 0.025) return;
    if (t > exitT) exitT = t;
    if (t < bestT) {
      bestT = t;
      bnx = nx;
      bny = ny;
      bnz = nz;
      found = true;
    }
  };

  // 1. Sloped top plane: y = minY + slope
  let denom = dy;
  let num = box.minY - oy;
  let snx = 0;
  let sny = 1;
  let snz = 0;
  if (box.rampDir === 'nz') {
    const slope = h / d;
    denom = dy + slope * dz;
    num = box.minY + slope * (box.maxZ - oz) - oy;
    snz = slope;
  } else if (box.rampDir === 'pz') {
    const slope = h / d;
    denom = dy - slope * dz;
    num = box.minY + slope * (oz - box.minZ) - oy;
    snz = -slope;
  } else if (box.rampDir === 'px') {
    const slope = h / w;
    denom = dy - slope * dx;
    num = box.minY + slope * (ox - box.minX) - oy;
    snx = -slope;
  } else {
    const slope = h / w;
    denom = dy + slope * dx;
    num = box.minY + slope * (box.maxX - ox) - oy;
    snx = slope;
  }
  const nLen = Math.hypot(snx, sny, snz);
  snx /= nLen;
  sny /= nLen;
  snz /= nLen;
  if (Math.abs(denom) > 1e-7) {
    testCandidate(num / denom, snx, sny, snz);
  }

  // 2. Bottom base plane y = minY
  if (Math.abs(dy) > 1e-7) testCandidate((box.minY - oy) / dy, 0, -1, 0);

  // 3. Vertical back wall and side triangular walls
  if (Math.abs(dz) > 1e-7) {
    testCandidate((box.minZ - oz) / dz, 0, 0, -1);
    testCandidate((box.maxZ - oz) / dz, 0, 0, 1);
  }
  if (Math.abs(dx) > 1e-7) {
    testCandidate((box.minX - ox) / dx, -1, 0, 0);
    testCandidate((box.maxX - ox) / dx, 1, 0, 0);
  }

  if (!found) return null;
  if (exitT < bestT) exitT = bestT;
  return writeHitResult(
    out,
    bestT,
    exitT,
    ox + dx * bestT,
    oy + dy * bestT,
    oz + dz * bestT,
    bnx,
    bny,
    bnz,
    box
  );
}

/**
 * Fast slab-method ray vs AABB (with exact wedge handling for ramps and outward normals when
 * originating inside a solid). Supports optional scratch output to avoid hot-path allocations.
 */
export function rayIntersectAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: AABB,
  maxDist: number,
  out?: RayHitResult
): RayHitResult | null {
  if (box.isRamp && box.rampDir) {
    return rayIntersectRamp(ox, oy, oz, dx, dy, dz, box, maxDist, out);
  }

  let tmin = -Infinity;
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

  if (tmax < 0 || tmin > maxDist) return null;

  // Ray originates inside box: clamp distance to 0 and compute outward normal to closest face
  if (tmin < 0) {
    tmin = 0;
    const dMinX = Math.abs(ox - box.minX);
    const dMaxX = Math.abs(box.maxX - ox);
    const dMinY = Math.abs(oy - box.minY);
    const dMaxY = Math.abs(box.maxY - oy);
    const dMinZ = Math.abs(oz - box.minZ);
    const dMaxZ = Math.abs(box.maxZ - oz);
    const closestFace = Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
    nx = 0;
    ny = 0;
    nz = 0;
    if (closestFace === dMinX) nx = -1;
    else if (closestFace === dMaxX) nx = 1;
    else if (closestFace === dMinY) ny = -1;
    else if (closestFace === dMaxY) ny = 1;
    else if (closestFace === dMinZ) nz = -1;
    else nz = 1;
  }

  return writeHitResult(
    out,
    tmin,
    tmax,
    ox + dx * tmin,
    oy + dy * tmin,
    oz + dz * tmin,
    nx,
    ny,
    nz,
    box
  );
}

const _candidateHit: RayHitResult = {
  distance: 0,
  exitDistance: 0,
  point: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: 0 },
  aabb: _floorAABB,
};

export function raycastWorld(
  origin: Vec3,
  dir: Vec3,
  maxDist: number,
  colliders: AABB[],
  ignoreGlass = false,
  out?: RayHitResult
): RayHitResult | null {
  let hasHit = false;
  let bestDist = maxDist;
  let bestExit = maxDist;
  let bpx = 0;
  let bpy = 0;
  let bpz = 0;
  let bnx = 0;
  let bny = 1;
  let bnz = 0;
  let bestAABB: AABB = _floorAABB;

  // Floor plane y = 0 (shared singleton AABB, zero allocation)
  if (dir.y < -1e-6 && origin.y > 0) {
    const tFloor = -origin.y / dir.y;
    if (tFloor > 0 && tFloor < bestDist) {
      hasHit = true;
      bestDist = tFloor;
      bestExit = tFloor;
      bpx = origin.x + dir.x * tFloor;
      bpy = 0;
      bpz = origin.z + dir.z * tFloor;
      bnx = 0;
      bny = 1;
      bnz = 0;
      bestAABB = _floorAABB;
    }
  }

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active) continue;
    if (ignoreGlass && b.material === 'glass') continue;
    const hit = rayIntersectAABB(
      origin.x,
      origin.y,
      origin.z,
      dir.x,
      dir.y,
      dir.z,
      b,
      bestDist,
      _candidateHit
    );
    if (hit && hit.distance < bestDist) {
      hasHit = true;
      bestDist = hit.distance;
      bestExit = hit.exitDistance;
      bpx = hit.point.x;
      bpy = hit.point.y;
      bpz = hit.point.z;
      bnx = hit.normal.x;
      bny = hit.normal.y;
      bnz = hit.normal.z;
      bestAABB = b;
    }
  }

  if (!hasHit) return null;
  return writeHitResult(out, bestDist, bestExit, bpx, bpy, bpz, bnx, bny, bnz, bestAABB);
}

const _losScratchHit: RayHitResult = {
  distance: 0,
  exitDistance: 0,
  point: { x: 0, y: 0, z: 0 },
  normal: { x: 0, y: 0, z: 0 },
  aabb: _floorAABB,
};

export function hasLineOfSight(a: Vec3, b: Vec3, colliders: AABB[]): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return true;
  _scratchDir.x = dx / dist;
  _scratchDir.y = dy / dist;
  _scratchDir.z = dz / dist;
  const hit = raycastWorld(a, _scratchDir, dist - 0.15, colliders, true, _losScratchHit);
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
 * Anti-spawn-trap scorer: prefers spawn points far from alive enemies, elevated/separated
 * vertically, and occluded from enemy sightlines when colliders are provided.
 */
export function chooseBestSpawn(
  candidates: Vec3[],
  enemyPositions: Vec3[],
  colliders?: AABB[]
): Vec3 {
  if (candidates.length === 0) return { x: 0, y: 0, z: 0 };
  if (enemyPositions.length === 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  let best = candidates[0];
  let bestScore = -Infinity;
  const spEye: Vec3 = { x: 0, y: 0, z: 0 };
  const epEye: Vec3 = { x: 0, y: 0, z: 0 };

  for (const sp of candidates) {
    let minDist = Infinity;
    let exposedCount = 0;
    spEye.x = sp.x;
    spEye.y = sp.y + 1.5;
    spEye.z = sp.z;

    for (const ep of enemyPositions) {
      const d = Math.hypot(sp.x - ep.x, (sp.y - ep.y) * 1.4, sp.z - ep.z);
      if (d < minDist) minDist = d;
      if (colliders && d < 55) {
        epEye.x = ep.x;
        epEye.y = ep.y + 1.5;
        epEye.z = ep.z;
        if (hasLineOfSight(spEye, epEye, colliders)) {
          exposedCount++;
        }
      }
    }
    const losPenalty = exposedCount * 40;
    const score = minDist - losPenalty + Math.random() * 3.5;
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
