import { SquadDirector } from '../ai/SquadDirector';
import { MapId, Vec3, WeaponClass } from '../types';
import {
  BallisticProjectile,
  stepBallisticProjectile,
} from './BallisticsEngine';
import {
  BlastDoorState,
  FuelBarrelState,
  JunctionBoxState,
  OilFirePool,
  stepBlastDoors,
  stepDestructionWorld,
} from './DestructionRuntime';
import { SeededRng } from './SeededRng';
import { stepSuppression } from './CombatResolver';
import { ActiveMapEventSnapshot, MapEventDirector } from '../world/MapEventDirector';

export interface SimInputFrame {
  tick: number;
  moveForward: number; // -1..1
  moveRight: number; // -1..1
  yawDelta: number;
  pitchDelta: number;
  firing: boolean;
  jumping: boolean;
  crouching: boolean;
  sprinting: boolean;
}

export interface SimActorState {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  armor: number;
  ammo: number;
  suppression: number;
  alive: boolean;
}

export interface SimWorldSnapshot {
  tick: number;
  elapsedSec: number;
  rngState: number;
  scoreHelio: number;
  scoreBrine: number;
  actors: SimActorState[];
  projectiles: BallisticProjectile[];
  barrels: FuelBarrelState[];
  oilPools: OilFirePool[];
  junctionBoxes: JunctionBoxState[];
  doors: BlastDoorState[];
  activeEvent: ActiveMapEventSnapshot | null;
}

/**
 * Pure headless 60 Hz deterministic simulation kernel with zero THREE or DOM imports.
 * Guarantees byte-identical outputs across identical seeds and InputFrame streams.
 */
export class SimulationKernel {
  public readonly fixedDt = 1 / 60;
  private rng: SeededRng;
  private tickCount = 0;
  private elapsedSec = 0;
  private nextProjId = 1;
  private scoreHelio = 0;
  private scoreBrine = 0;
  private actors: SimActorState[] = [];
  private projectiles: BallisticProjectile[] = [];
  private barrels: FuelBarrelState[] = [];
  private oilPools: OilFirePool[] = [];
  private junctionBoxes: JunctionBoxState[] = [];
  private doors: BlastDoorState[] = [];
  private squadDirector = new SquadDirector();
  private eventDirector: MapEventDirector;
  private windVec: Vec3 = { x: 2.5, y: 0, z: -1.1 };

  constructor(seed: number, mapId: MapId | 'range' = 'drydock') {
    this.rng = new SeededRng(seed);
    this.eventDirector = new MapEventDirector(mapId);
    this.actors = [
      {
        id: 'player',
        x: 0,
        y: 0,
        z: 24,
        vx: 0,
        vy: 0,
        vz: 0,
        yaw: 0,
        pitch: 0,
        hp: 100,
        armor: 0,
        ammo: 30,
        suppression: 0,
        alive: true,
      },
    ];
  }

  public spawnProjectile(params: {
    shooterId: string;
    weaponClass: WeaponClass;
    pos: Vec3;
    vel: Vec3;
    damage: number;
    maxRange: number;
  }): BallisticProjectile {
    const p: BallisticProjectile = {
      id: this.nextProjId++,
      shooterId: params.shooterId,
      weaponClass: params.weaponClass,
      pos: { ...params.pos },
      prevPos: { ...params.pos },
      vel: { ...params.vel },
      damage: params.damage,
      penetrationPower: 0.45,
      wallbangMultiplier: 0.65,
      distanceTraveled: 0,
      maxRange: params.maxRange,
      ageSec: 0,
      wallbangs: 0,
      ricochets: 0,
      active: true,
    };
    this.projectiles.push(p);
    return p;
  }

  public setWind(wind: Vec3): void {
    this.windVec = { ...wind };
  }

  public addBarrel(barrel: FuelBarrelState): void {
    this.barrels.push({ ...barrel, pos: { ...barrel.pos }, jetDir: { ...barrel.jetDir } });
  }

  public addJunctionBox(box: JunctionBoxState): void {
    this.junctionBoxes.push({ ...box, pos: { ...box.pos } });
  }

  public addDoor(door: BlastDoorState): void {
    this.doors.push(door);
  }

  public getSquadDirector(): SquadDirector {
    return this.squadDirector;
  }

  public step(input: SimInputFrame): SimWorldSnapshot {
    const dt = this.fixedDt;
    this.tickCount += 1;
    this.elapsedSec += dt;

    // 1. Update player actor deterministically
    const p = this.actors[0];
    if (p && p.alive) {
      p.yaw += input.yawDelta;
      p.pitch = Math.max(-1.42, Math.min(1.42, p.pitch + input.pitchDelta));
      const speed = input.crouching ? 2.8 : input.sprinting ? 7.6 : 5.4;
      const fwdX = -Math.sin(p.yaw);
      const fwdZ = -Math.cos(p.yaw);
      const rightX = Math.cos(p.yaw);
      const rightZ = -Math.sin(p.yaw);
      const wishX = fwdX * input.moveForward + rightX * input.moveRight;
      const wishZ = fwdZ * input.moveForward + rightZ * input.moveRight;
      const norm = Math.hypot(wishX, wishZ) || 1;
      const mag = Math.min(1, Math.hypot(input.moveForward, input.moveRight));
      p.vx = (wishX / norm) * speed * mag;
      p.vz = (wishZ / norm) * speed * mag;
      p.x = Math.max(-31, Math.min(31, p.x + p.vx * dt));
      p.z = Math.max(-37, Math.min(37, p.z + p.vz * dt));
      if (input.jumping && p.y <= 0.001) {
        p.vy = 5.8;
      }
      p.vy -= 16.5 * dt;
      p.y += p.vy * dt;
      if (p.y < 0) {
        p.y = 0;
        p.vy = 0;
      }
      p.suppression = stepSuppression(p.suppression, dt);

      if (input.firing && p.ammo > 0 && this.tickCount % 6 === 0) {
        p.ammo -= 1;
        const spread = (this.rng.signed()) * 0.008;
        this.spawnProjectile({
          shooterId: p.id,
          weaponClass: 'AR',
          pos: { x: p.x, y: p.y + 1.55, z: p.z },
          vel: {
            x: (fwdX + spread) * 240,
            y: Math.sin(p.pitch) * 240,
            z: (fwdZ + spread) * 240,
          },
          damage: 28,
          maxRange: 140,
        });
      }
    }

    // 2. Step projectiles under gravity, drag, and wind
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      stepBallisticProjectile(pr, dt, this.windVec);
      if (!pr.active) {
        this.projectiles.splice(i, 1);
      }
    }

    // 3. Step destructibles, doors, heatmap, and map events
    stepDestructionWorld(this.barrels, this.oilPools, this.junctionBoxes, dt);
    stepBlastDoors(this.doors, dt);
    this.squadDirector.decayHeatmap(dt);
    const activeEvent = this.eventDirector.tick(dt);

    return this.getSnapshot(activeEvent);
  }

  public getSnapshot(activeEvent: ActiveMapEventSnapshot | null = null): SimWorldSnapshot {
    return {
      tick: this.tickCount,
      elapsedSec: this.elapsedSec,
      rngState: this.rng.getSeedState(),
      scoreHelio: this.scoreHelio,
      scoreBrine: this.scoreBrine,
      actors: this.actors.map((a) => ({ ...a })),
      projectiles: this.projectiles.map((pr) => ({
        ...pr,
        pos: { ...pr.pos },
        prevPos: { ...pr.prevPos },
        vel: { ...pr.vel },
      })),
      barrels: this.barrels.map((b) => ({ ...b, pos: { ...b.pos }, jetDir: { ...b.jetDir } })),
      oilPools: this.oilPools.map((o) => ({ ...o, pos: { ...o.pos } })),
      junctionBoxes: this.junctionBoxes.map((j) => ({ ...j, pos: { ...j.pos } })),
      doors: this.doors.map((d) => ({ ...d, def: { ...d.def } })),
      activeEvent,
    };
  }
}
