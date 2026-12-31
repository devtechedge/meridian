import { BlastDoorDef, Vec3 } from '../types';

export interface FuelBarrelState {
  id: string;
  pos: Vec3;
  hp: number;
  maxHp: number;
  punctured: boolean;
  fuseSec: number;
  exploded: boolean;
  jetDir: Vec3;
}

export interface OilFirePool {
  id: string;
  pos: Vec3;
  radius: number;
  remainingSec: number;
  dps: number;
}

export interface JunctionBoxState {
  id: string;
  pos: Vec3;
  hp: number;
  destroyed: boolean;
  empRadius: number;
  arcRemainingSec: number;
}

export interface BlastDoorState {
  def: BlastDoorDef;
  openProgress: number; // 0 closed .. 1 open
  targetOpen: boolean;
  breached: boolean;
  hp: number;
}

export interface GlassPaneCrackState {
  id: string;
  hp: number;
  maxHp: number;
  crackStage: 0 | 1 | 2 | 3; // 3 = shattered
}

export interface DestructionTickEvents {
  explodedBarrels: FuelBarrelState[];
  chainTriggeredIds: string[];
  empBursts: Array<{ pos: Vec3; radius: number }>;
  oilDamageChecks: OilFirePool[];
}

export function computeGlassCrackStage(hp: number, maxHp: number): 0 | 1 | 2 | 3 {
  if (hp <= 0) return 3;
  const ratio = hp / Math.max(1, maxHp);
  if (ratio <= 0.38) return 2;
  if (ratio <= 0.85) return 1;
  return 0;
}

export function applyFuelBarrelDamage(
  barrel: FuelBarrelState,
  damage: number,
  hitNormal: Vec3
): { triggeredExplosion: boolean; newlyPunctured: boolean } {
  if (barrel.exploded || damage <= 0) {
    return { triggeredExplosion: false, newlyPunctured: false };
  }
  barrel.hp -= damage;
  let newlyPunctured = false;
  if (barrel.hp <= 0) {
    barrel.exploded = true;
    barrel.fuseSec = 0;
    return { triggeredExplosion: true, newlyPunctured: false };
  }
  if (!barrel.punctured && barrel.hp < barrel.maxHp * 0.72) {
    barrel.punctured = true;
    barrel.fuseSec = 2.6;
    barrel.jetDir = { x: hitNormal.x, y: Math.max(0.2, hitNormal.y), z: hitNormal.z };
    newlyPunctured = true;
  }
  return { triggeredExplosion: false, newlyPunctured };
}

export function applyJunctionBoxDamage(
  box: JunctionBoxState,
  damage: number
): boolean {
  if (box.destroyed || damage <= 0) return false;
  box.hp -= damage;
  if (box.hp <= 0) {
    box.destroyed = true;
    box.arcRemainingSec = 4.5;
    return true;
  }
  return false;
}

export function createBlastDoorState(def: BlastDoorDef): BlastDoorState {
  return {
    def,
    openProgress: 0,
    targetOpen: false,
    breached: false,
    hp: def.breachable ? 120 : 9999,
  };
}

export function toggleBlastDoor(door: BlastDoorState): void {
  if (door.breached) return;
  door.targetOpen = !door.targetOpen;
}

export function stepBlastDoors(doors: BlastDoorState[], dt: number): void {
  const speed = 1.6;
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i];
    const target = d.breached ? 1 : d.targetOpen ? 1 : 0;
    if (d.openProgress < target) {
      d.openProgress = Math.min(target, d.openProgress + dt * speed);
    } else if (d.openProgress > target) {
      d.openProgress = Math.max(target, d.openProgress - dt * speed);
    }
  }
}

export function getBlastDoorCurrentCenter(door: BlastDoorState): Vec3 {
  const offset = door.openProgress * door.def.slideDistance;
  return {
    x: door.def.x + (door.def.slideAxis === 'x' ? offset : 0),
    y: door.def.y,
    z: door.def.z + (door.def.slideAxis === 'z' ? offset : 0),
  };
}

/**
 * Steps punctured fuel barrels, chain detonations, burning oil pools, and arcing junction boxes.
 */
export function stepDestructionWorld(
  barrels: FuelBarrelState[],
  oilPools: OilFirePool[],
  junctionBoxes: JunctionBoxState[],
  dt: number
): DestructionTickEvents {
  const explodedBarrels: FuelBarrelState[] = [];
  const chainTriggeredIds: string[] = [];
  const empBursts: Array<{ pos: Vec3; radius: number }> = [];

  for (let i = 0; i < barrels.length; i++) {
    const b = barrels[i];
    if (b.exploded || !b.punctured) continue;
    b.fuseSec -= dt;
    if (b.fuseSec <= 0) {
      b.exploded = true;
      b.hp = 0;
      explodedBarrels.push(b);
      oilPools.push({
        id: `oil_${b.id}`,
        pos: { x: b.pos.x, y: b.pos.y, z: b.pos.z },
        radius: 3.4,
        remainingSec: 8.5,
        dps: 18,
      });
    }
  }

  // Chain-detonate neighboring barrels within blast pressure radius
  for (let i = 0; i < explodedBarrels.length; i++) {
    const src = explodedBarrels[i];
    for (let j = 0; j < barrels.length; j++) {
      const other = barrels[j];
      if (other.exploded) continue;
      const dist = Math.hypot(other.pos.x - src.pos.x, other.pos.z - src.pos.z);
      if (dist < 6.2) {
        other.punctured = true;
        other.fuseSec = Math.min(other.fuseSec > 0 ? other.fuseSec : 99, 0.35 + dist * 0.06);
        chainTriggeredIds.push(other.id);
      }
    }
  }

  for (let i = oilPools.length - 1; i >= 0; i--) {
    oilPools[i].remainingSec -= dt;
    if (oilPools[i].remainingSec <= 0) {
      oilPools.splice(i, 1);
    }
  }

  for (let i = 0; i < junctionBoxes.length; i++) {
    const jb = junctionBoxes[i];
    if (!jb.destroyed || jb.arcRemainingSec <= 0) continue;
    const prev = jb.arcRemainingSec;
    jb.arcRemainingSec = Math.max(0, jb.arcRemainingSec - dt);
    // Emit EMP burst right when newly knocked out
    if (prev >= 4.49) {
      empBursts.push({ pos: jb.pos, radius: jb.empRadius });
    }
  }

  return {
    explodedBarrels,
    chainTriggeredIds,
    empBursts,
    oilDamageChecks: oilPools.slice(),
  };
}
