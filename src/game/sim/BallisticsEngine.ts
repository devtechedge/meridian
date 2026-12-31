import { MaterialSurface, Vec3, WeaponClass } from '../types';

export const INSTANT_RAYCAST_RANGE_M = 12;
export const GRAVITY_MPS2 = 9.81;

export interface BallisticCoefficientSpec {
  dragCoeff: number; // per meter air resistance factor
  windScale: number; // sensitivity to crosswind m/s
  gravityScale: number;
  supersonicMps: number;
}

export const BALLISTIC_COEFFS: Record<WeaponClass, BallisticCoefficientSpec> = {
  AR: { dragCoeff: 0.0022, windScale: 0.045, gravityScale: 1.0, supersonicMps: 343 },
  BR: { dragCoeff: 0.0017, windScale: 0.036, gravityScale: 1.0, supersonicMps: 343 },
  SMG: { dragCoeff: 0.0044, windScale: 0.068, gravityScale: 1.05, supersonicMps: 343 },
  SG: { dragCoeff: 0.0095, windScale: 0.11, gravityScale: 1.15, supersonicMps: 343 },
  LMG: { dragCoeff: 0.002, windScale: 0.042, gravityScale: 1.0, supersonicMps: 343 },
  SR: { dragCoeff: 0.001, windScale: 0.024, gravityScale: 0.96, supersonicMps: 343 },
  PISTOL: { dragCoeff: 0.0052, windScale: 0.075, gravityScale: 1.08, supersonicMps: 343 },
};

export interface MaterialPenetrationProfile {
  /** Base resistance cost per meter of thickness (0..2). Higher stops rounds sooner. */
  resistancePerMeter: number;
  /** Maximum thickness (m) a high-power round can punch through. */
  maxPenThicknessM: number;
  /** Shallow-angle cosine threshold below which steel/concrete ricochets. */
  ricochetDotMax: number;
  /** Speed retention multiplier on ricochet. */
  ricochetSpeedKeep: number;
  /** Whether a penetrated surface emits splinter/dust exit spall. */
  hasExitSpall: boolean;
}

export const MATERIAL_PENETRATION: Record<MaterialSurface, MaterialPenetrationProfile> = {
  glass: { resistancePerMeter: 0.25, maxPenThicknessM: 0.5, ricochetDotMax: 0.0, ricochetSpeedKeep: 0.0, hasExitSpall: true },
  drywall: { resistancePerMeter: 0.55, maxPenThicknessM: 0.45, ricochetDotMax: 0.0, ricochetSpeedKeep: 0.0, hasExitSpall: true },
  wood: { resistancePerMeter: 0.85, maxPenThicknessM: 0.65, ricochetDotMax: 0.05, ricochetSpeedKeep: 0.35, hasExitSpall: true },
  sheet_metal: { resistancePerMeter: 1.15, maxPenThicknessM: 0.35, ricochetDotMax: 0.16, ricochetSpeedKeep: 0.55, hasExitSpall: true },
  conduit: { resistancePerMeter: 1.35, maxPenThicknessM: 0.4, ricochetDotMax: 0.14, ricochetSpeedKeep: 0.5, hasExitSpall: true },
  container_amber: { resistancePerMeter: 1.5, maxPenThicknessM: 0.45, ricochetDotMax: 0.2, ricochetSpeedKeep: 0.58, hasExitSpall: true },
  container_teal: { resistancePerMeter: 1.5, maxPenThicknessM: 0.45, ricochetDotMax: 0.2, ricochetSpeedKeep: 0.58, hasExitSpall: true },
  container_slate: { resistancePerMeter: 1.5, maxPenThicknessM: 0.45, ricochetDotMax: 0.2, ricochetSpeedKeep: 0.58, hasExitSpall: true },
  tile: { resistancePerMeter: 2.0, maxPenThicknessM: 0.18, ricochetDotMax: 0.18, ricochetSpeedKeep: 0.46, hasExitSpall: true },
  brick: { resistancePerMeter: 2.25, maxPenThicknessM: 0.25, ricochetDotMax: 0.14, ricochetSpeedKeep: 0.42, hasExitSpall: true },
  caution: { resistancePerMeter: 2.4, maxPenThicknessM: 0.22, ricochetDotMax: 0.18, ricochetSpeedKeep: 0.5, hasExitSpall: true },
  metal: { resistancePerMeter: 2.8, maxPenThicknessM: 0.22, ricochetDotMax: 0.24, ricochetSpeedKeep: 0.62, hasExitSpall: true },
  concrete: { resistancePerMeter: 3.1, maxPenThicknessM: 0.24, ricochetDotMax: 0.22, ricochetSpeedKeep: 0.48, hasExitSpall: true },
  asphalt: { resistancePerMeter: 3.4, maxPenThicknessM: 0.15, ricochetDotMax: 0.22, ricochetSpeedKeep: 0.46, hasExitSpall: false },
  armored_steel: { resistancePerMeter: 5.0, maxPenThicknessM: 0.08, ricochetDotMax: 0.32, ricochetSpeedKeep: 0.68, hasExitSpall: false },
};

export interface BallisticProjectile {
  id: number;
  shooterId: string;
  weaponClass: WeaponClass;
  pos: Vec3;
  prevPos: Vec3;
  vel: Vec3;
  damage: number;
  penetrationPower: number;
  wallbangMultiplier: number;
  distanceTraveled: number;
  maxRange: number;
  ageSec: number;
  wallbangs: number;
  ricochets: number;
  isSupersonicPassedCamera?: boolean;
  active: boolean;
}

export interface PenetrationOutcome {
  kind: 'stop' | 'penetrate' | 'ricochet';
  damageMult: number;
  speedMult: number;
  outDir: Vec3;
  exitSpall: boolean;
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Computes projectile displacement under gravity drop, quadratic-like linear drag,
 * and crosswind gusts coupled to AtmosphereSystem.
 */
export function stepBallisticProjectile(
  proj: BallisticProjectile,
  dt: number,
  windVec: Vec3
): void {
  if (!proj.active || dt <= 0) return;
  const spec = BALLISTIC_COEFFS[proj.weaponClass];
  proj.prevPos = { x: proj.pos.x, y: proj.pos.y, z: proj.pos.z };

  const speed = Math.hypot(proj.vel.x, proj.vel.y, proj.vel.z);
  const stepDist = speed * dt;
  const dragKeep = Math.max(0.15, Math.exp(-spec.dragCoeff * stepDist));

  proj.vel.x = proj.vel.x * dragKeep + windVec.x * spec.windScale * dt;
  proj.vel.z = proj.vel.z * dragKeep + windVec.z * spec.windScale * dt;
  proj.vel.y = proj.vel.y * dragKeep - GRAVITY_MPS2 * spec.gravityScale * dt;

  proj.pos.x += proj.vel.x * dt;
  proj.pos.y += proj.vel.y * dt;
  proj.pos.z += proj.vel.z * dt;

  proj.distanceTraveled += stepDist;
  proj.ageSec += dt;

  if (proj.distanceTraveled >= proj.maxRange || proj.ageSec > 4.0 || proj.pos.y < -15) {
    proj.active = false;
  }
}

/**
 * Evaluates shallow-angle ricochet vs thickness-based wallbang penetration vs stop.
 */
export function evaluateMaterialImpact(params: {
  inDir: Vec3;
  normal: Vec3;
  material: MaterialSurface;
  thicknessM: number;
  penetrationPower: number;
  wallbangMultiplier: number;
  alreadyWallbanged: boolean;
  alreadyRicocheted: boolean;
}): PenetrationOutcome {
  const dir = normalize3(params.inDir);
  const n = normalize3(params.normal);
  const profile = MATERIAL_PENETRATION[params.material];
  // Angle cosine between incoming ray and surface normal (0 = grazing, 1 = dead-on)
  const incidenceCos = Math.abs(dot3(dir, n));

  // Shallow grazing impact on hard surface -> ricochet
  if (
    !params.alreadyRicocheted &&
    profile.ricochetDotMax > 0 &&
    incidenceCos < profile.ricochetDotMax &&
    params.thicknessM > 0.04
  ) {
    const k = 2 * dot3(dir, n);
    const refl = normalize3({
      x: dir.x - k * n.x,
      y: dir.y - k * n.y + 0.03,
      z: dir.z - k * n.z,
    });
    return {
      kind: 'ricochet',
      damageMult: 0.42,
      speedMult: profile.ricochetSpeedKeep,
      outDir: refl,
      exitSpall: false,
    };
  }

  // Penetration / wallbang check
  const effectiveThick = Math.max(0.02, params.thicknessM);
  const penCost = effectiveThick * profile.resistancePerMeter;
  const maxAllowedPower = params.penetrationPower * 1.15;

  if (
    !params.alreadyWallbanged &&
    effectiveThick <= profile.maxPenThicknessM + params.penetrationPower * 0.25 &&
    penCost <= maxAllowedPower
  ) {
    const ratio = Math.max(0.1, Math.min(1, 1 - penCost / Math.max(0.01, maxAllowedPower)));
    const deflect = (1 - ratio) * 0.035;
    const outDir = normalize3({
      x: dir.x + n.x * -deflect,
      y: dir.y + deflect * 0.5,
      z: dir.z + n.z * -deflect,
    });
    return {
      kind: 'penetrate',
      damageMult: Math.max(0.18, params.wallbangMultiplier * (0.45 + 0.55 * ratio)),
      speedMult: 0.48 + 0.44 * ratio,
      outDir,
      exitSpall: profile.hasExitSpall,
    };
  }

  return {
    kind: 'stop',
    damageMult: 0,
    speedMult: 0,
    outDir: dir,
    exitSpall: false,
  };
}

/**
 * Closest-point distance check for triggering supersonic bullet crack/whiz near the camera.
 */
export function distancePointToSegment(p: Vec3, a: Vec3, b: Vec3): { dist: number; t: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z), t: 0 };
  }
  const t = Math.max(
    0,
    Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq)
  );
  const qx = a.x + abx * t;
  const qy = a.y + aby * t;
  const qz = a.z + abz * t;
  return { dist: Math.hypot(p.x - qx, p.y - qy, p.z - qz), t };
}

/**
 * Returns acoustic travel delay in seconds (distance / 343 m/s) capped for UX snappiness.
 */
export function computeSoundPropagationDelaySec(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 8) return 0;
  return Math.min(0.42, (distanceMeters - 8) / 343);
}

/**
 * Computes ballistic vertical drop estimate in meters for Gunsmith range curve previews.
 */
export function estimateBallisticDropMeters(
  distanceMeters: number,
  muzzleVelocityMps: number,
  weaponClass: WeaponClass
): number {
  if (distanceMeters <= 0 || muzzleVelocityMps <= 0) return 0;
  const spec = BALLISTIC_COEFFS[weaponClass];
  const avgSpeed = Math.max(80, muzzleVelocityMps * Math.exp(-spec.dragCoeff * distanceMeters * 0.5));
  const flightSec = distanceMeters / avgSpeed;
  return 0.5 * GRAVITY_MPS2 * spec.gravityScale * flightSec * flightSec;
}
