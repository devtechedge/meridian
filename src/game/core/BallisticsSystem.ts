import {
  BallisticProjectile,
  computeSoundPropagationDelaySec,
  distancePointToSegment,
  evaluateMaterialImpact,
  stepBallisticProjectile,
} from '../sim/BallisticsEngine';
import { AABB, FactionId, HitZone, MaterialSurface, Vec3, WeaponClass } from '../types';
import { raycastWorld } from './Physics';

export interface ActiveFlightShotMeta {
  proj: BallisticProjectile;
  shooterId: string;
  shooterFaction: FactionId;
  shooterIsPlayer: boolean;
  weaponCode: string;
  muzzlePos: Vec3;
  emitTracer: boolean;
  lastWallbang: boolean;
  lastRicochet: boolean;
  crackedCamera: boolean;
  isSupersonic: boolean;
}

export interface ProjectileImpactCallback {
  onActorHit: (
    meta: ActiveFlightShotMeta,
    actorId: string,
    point: Vec3,
    dir: Vec3,
    distance: number,
    zone: HitZone,
    wallbang: boolean
  ) => void;
  onWorldImpact: (
    meta: ActiveFlightShotMeta,
    point: Vec3,
    normal: Vec3,
    aabb: AABB,
    outcome: 'stop' | 'penetrate' | 'ricochet',
    exitSpall: boolean
  ) => void;
  onSupersonicPass: (point: Vec3, dist: number) => void;
}

export interface FlightActorTarget {
  id: string;
  faction: FactionId;
  alive: boolean;
  pos: Vec3;
  height: number;
  radius: number;
}

/**
 * Pooled hybrid ballistics runtime:
 * - Instant raycast for close-quarters shots <= 12m
 * - True physical 60 Hz projectiles beyond 12m with drag, gravity, AtmosphereSystem crosswind,
 *   thickness-based penetration/exit-spall, shallow-angle ricochet, and supersonic camera crack.
 */
export class BallisticsSystem {
  private readonly pool: ActiveFlightShotMeta[] = [];
  private nextId = 1;
  private readonly maxActive = 96;

  public clear(): void {
    this.pool.length = 0;
  }

  public getActiveCount(): number {
    return this.pool.length;
  }

  public spawnProjectile(params: {
    shooterId: string;
    shooterFaction: FactionId;
    shooterIsPlayer: boolean;
    weaponClass: WeaponClass;
    weaponCode: string;
    origin: Vec3;
    muzzlePos: Vec3;
    dir: Vec3;
    speedMps: number;
    damage: number;
    penetrationPower: number;
    wallbangMultiplier: number;
    maxRange: number;
    emitTracer: boolean;
    alreadyWallbanged?: boolean;
    alreadyRicocheted?: boolean;
  }): void {
    if (this.pool.length >= this.maxActive) {
      this.pool.shift();
    }
    const len = Math.hypot(params.dir.x, params.dir.y, params.dir.z) || 1;
    const dx = params.dir.x / len;
    const dy = params.dir.y / len;
    const dz = params.dir.z / len;
    // Scale down visual projectile speed slightly so flight drop/lead is perceptible & crisp in 60 Hz arenas
    const simSpeed = Math.max(85, Math.min(240, params.speedMps * 0.28));

    const proj: BallisticProjectile = {
      id: this.nextId++,
      shooterId: params.shooterId,
      weaponClass: params.weaponClass,
      pos: { x: params.origin.x, y: params.origin.y, z: params.origin.z },
      prevPos: { x: params.origin.x, y: params.origin.y, z: params.origin.z },
      vel: { x: dx * simSpeed, y: dy * simSpeed, z: dz * simSpeed },
      damage: params.damage,
      penetrationPower: params.penetrationPower,
      wallbangMultiplier: params.wallbangMultiplier,
      distanceTraveled: 0,
      maxRange: params.maxRange,
      ageSec: 0,
      wallbangs: params.alreadyWallbanged ? 1 : 0,
      ricochets: params.alreadyRicocheted ? 1 : 0,
      active: true,
    };

    this.pool.push({
      proj,
      shooterId: params.shooterId,
      shooterFaction: params.shooterFaction,
      shooterIsPlayer: params.shooterIsPlayer,
      weaponCode: params.weaponCode,
      muzzlePos: { ...params.muzzlePos },
      emitTracer: params.emitTracer,
      lastWallbang: Boolean(params.alreadyWallbanged),
      lastRicochet: Boolean(params.alreadyRicocheted),
      crackedCamera: false,
      isSupersonic: params.speedMps > 343,
    });
  }

  public step(
    dt: number,
    windVec: Vec3,
    colliders: readonly AABB[],
    actors: readonly FlightActorTarget[],
    cameraPos: Vec3,
    cb: ProjectileImpactCallback
  ): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    for (let i = this.pool.length - 1; i >= 0; i--) {
      const meta = this.pool[i];
      const p = meta.proj;
      stepBallisticProjectile(p, safeDt, windVec);

      const segX = p.pos.x - p.prevPos.x;
      const segY = p.pos.y - p.prevPos.y;
      const segZ = p.pos.z - p.prevPos.z;
      const segLen = Math.hypot(segX, segY, segZ);
      if (segLen < 1e-4) {
        if (!p.active) this.pool.splice(i, 1);
        continue;
      }
      const dir: Vec3 = { x: segX / segLen, y: segY / segLen, z: segZ / segLen };

      // Check supersonic near-miss crack against camera
      if (!meta.shooterIsPlayer && meta.isSupersonic && !meta.crackedCamera) {
        const res = distancePointToSegment(cameraPos, p.prevPos, p.pos);
        if (res.dist < 3.6 && res.dist > 0.2) {
          meta.crackedCamera = true;
          const cx = p.prevPos.x + segX * res.t;
          const cy = p.prevPos.y + segY * res.t;
          const cz = p.prevPos.z + segZ * res.t;
          cb.onSupersonicPass({ x: cx, y: cy, z: cz }, res.dist);
        }
      }

      // World raycast along this tick segment
      const worldHit = raycastWorld(p.prevPos, dir, segLen, colliders as AABB[], false);
      const maxHitDist = worldHit ? worldHit.distance : segLen;

      // Actor cylinder sweep along segment
      let bestActor: FlightActorTarget | null = null;
      let bestActorDist = maxHitDist;
      let bestActorPoint: Vec3 | null = null;
      let bestZone: HitZone = 'upper_torso';

      for (let aIdx = 0; aIdx < actors.length; aIdx++) {
        const a = actors[aIdx];
        if (!a.alive || a.id === meta.shooterId || a.faction === meta.shooterFaction) continue;
        const hit = rayCylinderDist(p.prevPos, dir, a.pos, a.radius, a.height, bestActorDist);
        if (hit) {
          bestActorDist = hit.distance;
          bestActor = a;
          bestActorPoint = hit.point;
          const relY = (hit.point.y - a.pos.y) / Math.max(0.5, a.height);
          bestZone = relY >= 0.78 ? 'head' : relY >= 0.48 ? 'upper_torso' : relY >= 0.3 ? 'lower_torso' : 'limb';
        }
      }

      if (bestActor && bestActorPoint) {
        cb.onActorHit(
          meta,
          bestActor.id,
          bestActorPoint,
          dir,
          p.distanceTraveled - segLen + bestActorDist,
          bestZone,
          meta.lastWallbang
        );
        p.active = false;
        this.pool.splice(i, 1);
        continue;
      }

      if (worldHit) {
        const aabb = worldHit.aabb;
        const thickness = estimateBoxThicknessAlongDir(aabb, dir);
        const outcome = evaluateMaterialImpact({
          inDir: dir,
          normal: worldHit.normal,
          material: aabb.material as MaterialSurface,
          thicknessM: thickness,
          penetrationPower: p.penetrationPower,
          wallbangMultiplier: p.wallbangMultiplier,
          alreadyWallbanged: p.wallbangs > 0,
          alreadyRicocheted: p.ricochets > 0,
        });

        cb.onWorldImpact(meta, worldHit.point, worldHit.normal, aabb, outcome.kind, outcome.exitSpall);

        if (outcome.kind === 'penetrate') {
          p.wallbangs++;
          meta.lastWallbang = true;
          p.damage *= outcome.damageMult;
          const curSpeed = Math.hypot(p.vel.x, p.vel.y, p.vel.z) * outcome.speedMult;
          p.vel = {
            x: outcome.outDir.x * curSpeed,
            y: outcome.outDir.y * curSpeed,
            z: outcome.outDir.z * curSpeed,
          };
          p.pos = {
            x: worldHit.point.x + outcome.outDir.x * (Math.min(0.45, thickness) + 0.08),
            y: worldHit.point.y + outcome.outDir.y * 0.08,
            z: worldHit.point.z + outcome.outDir.z * (Math.min(0.45, thickness) + 0.08),
          };
          continue;
        }

        if (outcome.kind === 'ricochet') {
          p.ricochets++;
          meta.lastRicochet = true;
          p.damage *= outcome.damageMult;
          const curSpeed = Math.hypot(p.vel.x, p.vel.y, p.vel.z) * outcome.speedMult;
          p.vel = {
            x: outcome.outDir.x * curSpeed,
            y: outcome.outDir.y * curSpeed,
            z: outcome.outDir.z * curSpeed,
          };
          p.pos = {
            x: worldHit.point.x + worldHit.normal.x * 0.08,
            y: worldHit.point.y + worldHit.normal.y * 0.08,
            z: worldHit.point.z + worldHit.normal.z * 0.08,
          };
          continue;
        }

        p.active = false;
      }

      if (!p.active) {
        this.pool.splice(i, 1);
      }
    }
  }

  public getSoundDelaySec(distM: number): number {
    return computeSoundPropagationDelaySec(distM);
  }
}

export function estimateBoxThicknessAlongDir(aabb: AABB, dir: Vec3): number {
  const sx = Math.max(0.05, aabb.maxX - aabb.minX);
  const sy = Math.max(0.05, aabb.maxY - aabb.minY);
  const sz = Math.max(0.05, aabb.maxZ - aabb.minZ);
  const ax = Math.abs(dir.x);
  const ay = Math.abs(dir.y);
  const az = Math.abs(dir.z);
  const denom = ax + ay + az || 1;
  return (sx * ax + sy * ay + sz * az) / denom;
}

function rayCylinderDist(
  origin: Vec3,
  dir: Vec3,
  base: Vec3,
  radius: number,
  height: number,
  maxDist: number
): { distance: number; point: Vec3 } | null {
  const ox = origin.x - base.x;
  const oz = origin.z - base.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < 1e-6) return null;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t = (-b - sq) / (2 * a);
  if (t < 0 || t > maxDist) return null;
  const hy = origin.y + dir.y * t;
  if (hy < base.y || hy > base.y + height) return null;
  return {
    distance: t,
    point: { x: origin.x + dir.x * t, y: hy, z: origin.z + dir.z * t },
  };
}
