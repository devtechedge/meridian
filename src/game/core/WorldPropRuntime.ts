import * as THREE from 'three';
import {
  BlastDoorState,
  FuelBarrelState,
  JunctionBoxState,
  OilFirePool,
  applyFuelBarrelDamage,
  applyJunctionBoxDamage,
  createBlastDoorState,
  getBlastDoorCurrentCenter,
  stepBlastDoors,
  stepDestructionWorld,
  toggleBlastDoor,
} from '../sim/DestructionRuntime';
import { SearchBombSite } from '../modes/SearchAndDestroyMode';
import { ActiveMapEventSnapshot } from '../world/MapEventDirector';
import { AABB, MapDefinition, Vec3 } from '../types';
import { disposeObjectTree } from '../rendering/Disposal';

interface DoorVisual {
  state: BlastDoorState;
  mesh: THREE.Group;
  aabb: AABB;
}

interface BarrelVisual {
  state: FuelBarrelState;
  mesh: THREE.Group;
  flameCone: THREE.Mesh;
}

interface JunctionVisual {
  state: JunctionBoxState;
  mesh: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
}

interface OilPoolVisual {
  id: string;
  mesh: THREE.Mesh;
  flickerPhase: number;
}

export interface WorldPropTickCallbacks {
  onBarrelExplode: (pos: Vec3) => void;
  onBarrelPuncture: (pos: Vec3) => void;
  onEmpBurst: (pos: Vec3, radius: number) => void;
  onDoorToggle: (pos: Vec3, opening: boolean) => void;
  onC4Beep: (pos: Vec3, urgency: number) => void;
  onEventCue: (kind: 'train_horn' | 'crane_klaxon' | 'emp_wave' | 'surge_wave') => void;
  onOilPoolDamage: (pos: Vec3, radius: number, dps: number, dt: number) => void;
}

/**
 * Manages live 3D interactive world props, multi-stage destruction, blast doors,
 * animated mid-match map events, and physical S&D bomb sites A/B + C4 briefcase.
 */
export class WorldPropRuntime {
  private group = new THREE.Group();
  private barrels: BarrelVisual[] = [];
  private junctionBoxes: JunctionVisual[] = [];
  private doors: DoorVisual[] = [];
  private oilPools: OilFirePool[] = [];
  private oilVisuals = new Map<string, OilPoolVisual>();

  // Map event 3D meshes
  private craneGroup: THREE.Group | null = null;
  private craneBeaconMat: THREE.MeshBasicMaterial | null = null;
  private trainGroup: THREE.Group | null = null;
  private surgeWaveMesh: THREE.Mesh | null = null;
  private empDomeMesh: THREE.Mesh | null = null;
  private lastEventPhase: 'idle' | 'telegraph' | 'active' | 'done' = 'idle';

  // S&D bomb sites & planted C4
  private bombSiteMeshes: THREE.Group[] = [];
  private c4Group: THREE.Group | null = null;
  private c4LedMat: THREE.MeshBasicMaterial | null = null;
  private c4BeepAccum = 0;

  private elapsed = 0;
  private localEmpTimer = 0;

  public attachTo(parent: THREE.Object3D): void {
    if (this.group.parent !== parent) {
      parent.add(this.group);
    }
  }

  public clear(): void {
    disposeObjectTree(this.group, (m) => Boolean(m.userData?.shared), true);
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.barrels = [];
    this.junctionBoxes = [];
    this.doors = [];
    this.oilPools = [];
    this.oilVisuals.clear();
    this.craneGroup = null;
    this.craneBeaconMat = null;
    this.trainGroup = null;
    this.surgeWaveMesh = null;
    this.empDomeMesh = null;
    this.bombSiteMeshes = [];
    this.c4Group = null;
    this.c4LedMat = null;
    this.lastEventPhase = 'idle';
    this.localEmpTimer = 0;
    this.c4BeepAccum = 0;
  }

  public getLocalEmpIntensity(): number {
    return this.localEmpTimer > 0 ? Math.min(0.85, this.localEmpTimer * 0.25) : 0;
  }

  public buildForMap(
    mapDef: MapDefinition,
    colliders: AABB[],
    isSearchMode: boolean,
    bombSites?: SearchBombSite[]
  ): void {
    this.clear();

    // 1. Spawn tactical fuel barrels around map flanks/mid if not already in mapDef.destructibles
    const barrelPositions = this.resolveBarrelPositions(mapDef);
    const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.48, metalness: 0.42 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.35 });
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff7b1a,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    barrelPositions.forEach((bp, idx) => {
      const id = `fuel_barrel_${idx}`;
      const g = new THREE.Group();
      g.position.set(bp.x, bp.y, bp.z);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 12), redMat.clone());
      body.position.y = 0.525;
      body.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.372, 0.372, 0.16, 12), bandMat.clone());
      band.position.y = 0.56;
      const flameCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.85, 8), flameMat.clone());
      flameCone.position.set(0.38, 0.72, 0);
      flameCone.rotation.z = -Math.PI * 0.38;
      flameCone.visible = false;
      g.add(body, band, flameCone);
      this.group.add(g);

      const aabb: AABB = {
        id,
        minX: bp.x - 0.38,
        maxX: bp.x + 0.38,
        minY: bp.y,
        maxY: bp.y + 1.08,
        minZ: bp.z - 0.38,
        maxZ: bp.z + 0.38,
        material: 'sheet_metal',
        penetrable: true,
        destructibleId: id,
        active: true,
      };
      colliders.push(aabb);
      this.barrels.push({
        state: {
          id,
          pos: { x: bp.x, y: bp.y, z: bp.z },
          hp: 55,
          maxHp: 55,
          punctured: false,
          fuseSec: 0,
          exploded: false,
          jetDir: { x: 1, y: 0.4, z: 0 },
        },
        mesh: g,
        flameCone,
      });
    });

    redMat.dispose();
    bandMat.dispose();
    flameMat.dispose();

    // 2. Spawn interactive EMP junction box
    const jbPos = this.resolveJunctionPosition(mapDef);
    if (jbPos) {
      const id = 'junction_box_0';
      const g = new THREE.Group();
      g.position.set(jbPos.x, jbPos.y, jbPos.z);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.95, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.46, metalness: 0.72 })
      );
      box.position.y = 0.48;
      const ledMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.35), ledMat);
      led.position.set(0, 0.76, 0);
      g.add(box, led);
      this.group.add(g);

      colliders.push({
        id,
        minX: jbPos.x - 0.38,
        maxX: jbPos.x + 0.38,
        minY: jbPos.y,
        maxY: jbPos.y + 0.98,
        minZ: jbPos.z - 0.22,
        maxZ: jbPos.z + 0.22,
        material: 'sheet_metal',
        penetrable: false,
        destructibleId: id,
        active: true,
      });
      this.junctionBoxes.push({
        state: {
          id,
          pos: { ...jbPos },
          hp: 45,
          destroyed: false,
          empRadius: 16,
          arcRemainingSec: 0,
        },
        mesh: g,
        ledMat,
      });
    }

    // 3. Interactive sliding blast doors from mapDef.doors (or 1 default flanking blast door)
    const doorDefs =
      mapDef.doors && mapDef.doors.length > 0
        ? mapDef.doors
        : mapDef.id !== 'range'
          ? [
              {
                id: 'blast_door_mid',
                x: mapDef.id === 'iron_crossing' ? 14 : 9.5,
                y: 0,
                z: mapDef.id === 'breakwater' ? -4 : 0,
                w: 3.2,
                h: 2.8,
                d: 0.38,
                slideAxis: 'x' as const,
                slideDistance: 2.8,
                breachable: true,
              },
            ]
          : [];

    for (const def of doorDefs) {
      const state = createBlastDoorState(def);
      const dg = new THREE.Group();
      dg.position.set(def.x, def.y, def.z);
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(def.w, def.h, def.d),
        new THREE.MeshStandardMaterial({ color: 0x3b4450, roughness: 0.42, metalness: 0.82 })
      );
      slab.position.y = def.h * 0.5;
      slab.castShadow = true;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(def.w * 0.96, 0.22, def.d + 0.04),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.48, metalness: 0.25 })
      );
      stripe.position.y = 1.1;
      dg.add(slab, stripe);
      this.group.add(dg);

      const aabb: AABB = {
        id: `door_${def.id}`,
        minX: def.x - def.w * 0.5,
        maxX: def.x + def.w * 0.5,
        minY: def.y,
        maxY: def.y + def.h,
        minZ: def.z - def.d * 0.5,
        maxZ: def.z + def.d * 0.5,
        material: 'armored_steel',
        penetrable: false,
        active: true,
      };
      colliders.push(aabb);
      this.doors.push({ state, mesh: dg, aabb });
    }

    // 4. Build map-specific animated 3D event props
    this.buildMapEventProps(mapDef);

    // 5. Build physical S&D Bomb Sites A/B & planted C4 briefcase
    if (isSearchMode && bombSites && bombSites.length >= 2) {
      this.buildBombSites(bombSites);
    }
  }

  private resolveBarrelPositions(mapDef: MapDefinition): Vec3[] {
    if (mapDef.id === 'range') return [];
    if (mapDef.id === 'drydock') {
      return [
        { x: -6.2, y: 0, z: -2.4 },
        { x: -4.8, y: 0, z: -2.1 },
        { x: 7.4, y: 0, z: 6.2 },
      ];
    }
    if (mapDef.id === 'iron_crossing') {
      return [
        { x: -9.0, y: 0, z: 6.5 },
        { x: -7.5, y: 0, z: 6.1 },
        { x: 8.2, y: 0, z: -6.8 },
      ];
    }
    if (mapDef.id === 'breakwater') {
      return [
        { x: -5.4, y: 0, z: 5.5 },
        { x: -4.0, y: 0, z: 5.8 },
        { x: 6.0, y: 0, z: -6.2 },
      ];
    }
    // relay
    return [
      { x: -6.5, y: 0, z: -5.2 },
      { x: -5.1, y: 0, z: -4.7 },
      { x: 6.8, y: 0, z: 5.0 },
    ];
  }

  private resolveJunctionPosition(mapDef: MapDefinition): Vec3 | null {
    if (mapDef.id === 'range') return null;
    if (mapDef.id === 'drydock') return { x: 4.5, y: 0.4, z: -9.5 };
    if (mapDef.id === 'relay') return { x: -1.5, y: 0.4, z: -8.5 };
    if (mapDef.id === 'iron_crossing') return { x: 5.2, y: 0.4, z: 8.5 };
    return { x: -4.8, y: 0.4, z: -8.0 };
  }

  private buildMapEventProps(mapDef: MapDefinition): void {
    if (mapDef.id === 'drydock') {
      const g = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(5.6, 2.6, 2.8),
        new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.56, metalness: 0.45 })
      );
      box.castShadow = true;
      const cableMat = new THREE.MeshBasicMaterial({ color: 0x1f2937 });
      for (const sx of [-2.4, 2.4]) {
        for (const sz of [-1.0, 1.0]) {
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 16, 4), cableMat);
          cable.position.set(sx, 9.2, sz);
          g.add(cable);
        }
      }
      this.craneBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), this.craneBeaconMat);
      beacon.position.set(0, 1.6, 0);
      g.add(box, beacon);
      g.position.set(0, 15, 0);
      g.visible = false;
      this.group.add(g);
      this.craneGroup = g;
    } else if (mapDef.id === 'iron_crossing') {
      const g = new THREE.Group();
      const steel = new THREE.MeshStandardMaterial({ color: 0x2a3441, roughness: 0.42, metalness: 0.8 });
      const loco = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.6, 3.1), steel);
      loco.position.set(5.5, 1.8, 0);
      const car1 = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 2.9), new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.65, metalness: 0.35 }));
      car1.position.set(-2.2, 1.6, 0);
      const car2 = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.1, 2.9), new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.5 }));
      car2.position.set(-9.4, 1.55, 0);
      const headlight = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      headlight.position.set(9.15, 2.35, 0);
      g.add(loco, car1, car2, headlight);
      g.position.set(-45, 0, 0);
      g.visible = false;
      this.group.add(g);
      this.trainGroup = g;
    } else if (mapDef.id === 'breakwater') {
      const wave = new THREE.Mesh(
        new THREE.BoxGeometry(52, 2.6, 4.2),
        new THREE.MeshStandardMaterial({
          color: 0x0e7490,
          transparent: true,
          opacity: 0.68,
          roughness: 0.14,
          metalness: 0.12,
        })
      );
      const crest = new THREE.Mesh(
        new THREE.BoxGeometry(52, 0.55, 1.6),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.78 })
      );
      crest.position.set(0, 1.45, 1.1);
      wave.add(crest);
      wave.position.set(0, 1.1, -30);
      wave.visible = false;
      this.group.add(wave);
      this.surgeWaveMesh = wave;
    } else if (mapDef.id === 'relay') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1, 20, 14),
        new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.24,
          wireframe: true,
          depthWrite: false,
        })
      );
      dome.position.set(0, 1.5, 0);
      dome.visible = false;
      this.group.add(dome);
      this.empDomeMesh = dome;
    }
  }

  private buildBombSites(sites: SearchBombSite[]): void {
    for (const s of sites) {
      const g = new THREE.Group();
      g.position.set(s.x, s.y + 0.04, s.z);
      const ringColor = s.id === 'A' ? 0xf59e0b : 0x22d3ee;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(s.radius - 0.18, s.radius, 12),
        new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
      );
      ring.rotation.x = -Math.PI / 2;
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.2, 2.4, 8),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 })
      );
      pillar.position.y = 1.2;
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.46, 0.46),
        new THREE.MeshBasicMaterial({ color: ringColor })
      );
      cap.position.y = 2.65;
      g.add(ring, pillar, cap);
      this.group.add(g);
      this.bombSiteMeshes.push(g);
    }

    // Planted C4 briefcase prop
    const c4 = new THREE.Group();
    const caseBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.16, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.55, metalness: 0.4 })
    );
    caseBody.position.y = 0.08;
    this.c4LedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), this.c4LedMat);
    led.position.set(0.1, 0.19, 0.06);
    c4.add(caseBody, led);
    c4.visible = false;
    this.group.add(c4);
    this.c4Group = c4;
  }

  public tryDamageById(
    id: string,
    damage: number,
    hitNormal: Vec3,
    cb: Pick<WorldPropTickCallbacks, 'onBarrelExplode' | 'onBarrelPuncture' | 'onEmpBurst'>
  ): boolean {
    const barrel = this.barrels.find((b) => b.state.id === id);
    if (barrel) {
      const res = applyFuelBarrelDamage(barrel.state, damage, hitNormal);
      if (res.newlyPunctured) {
        barrel.flameCone.visible = true;
        cb.onBarrelPuncture(barrel.state.pos);
      }
      if (res.triggeredExplosion) {
        barrel.mesh.visible = false;
        this.spawnOilPoolVisual({
          id: `oil_${barrel.state.id}`,
          pos: { ...barrel.state.pos },
          radius: 3.4,
          remainingSec: 8.5,
          dps: 18,
        });
        cb.onBarrelExplode(barrel.state.pos);
      }
      return true;
    }

    const jb = this.junctionBoxes.find((j) => j.state.id === id);
    if (jb) {
      const broke = applyJunctionBoxDamage(jb.state, damage);
      if (broke) {
        jb.ledMat.color.setHex(0xef4444);
        this.localEmpTimer = 4.5;
        cb.onEmpBurst(jb.state.pos, jb.state.empRadius);
      }
      return true;
    }
    return false;
  }

  public getNearbyDoorPrompt(pos: Vec3): { label: string; door: DoorVisual } | null {
    for (const d of this.doors) {
      if (d.state.breached) continue;
      const c = getBlastDoorCurrentCenter(d.state);
      if (Math.hypot(pos.x - c.x, pos.z - c.z) <= 3.6) {
        return {
          label: d.state.targetOpen ? '[T] Close Blast Door' : '[T] Open Blast Door',
          door: d,
        };
      }
    }
    return null;
  }

  public tryInteractDoor(pos: Vec3, onToggle: (pos: Vec3, opening: boolean) => void): boolean {
    const hit = this.getNearbyDoorPrompt(pos);
    if (!hit) return false;
    toggleBlastDoor(hit.door.state);
    onToggle(getBlastDoorCurrentCenter(hit.door.state), hit.door.state.targetOpen);
    return true;
  }

  public tryMeleeBreachDoor(pos: Vec3, onToggle: (pos: Vec3, opening: boolean) => void): boolean {
    for (const d of this.doors) {
      if (d.state.breached || !d.state.def.breachable) continue;
      const c = getBlastDoorCurrentCenter(d.state);
      if (Math.hypot(pos.x - c.x, pos.z - c.z) <= 3.2) {
        d.state.breached = true;
        d.state.targetOpen = true;
        onToggle(c, true);
        return true;
      }
    }
    return false;
  }

  private spawnOilPoolVisual(pool: OilFirePool): void {
    this.oilPools.push(pool);
    if (this.oilVisuals.has(pool.id)) return;
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(pool.radius, 18),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pool.pos.x, pool.pos.y + 0.045, pool.pos.z);
    this.group.add(mesh);
    this.oilVisuals.set(pool.id, { id: pool.id, mesh, flickerPhase: Math.random() * 6 });
  }

  public tick(
    dt: number,
    mapEvent: ActiveMapEventSnapshot | null,
    plantedSitePos: Vec3 | null,
    bombTimerSec: number,
    cb: WorldPropTickCallbacks
  ): void {
    this.elapsed += dt;
    if (this.localEmpTimer > 0) this.localEmpTimer = Math.max(0, this.localEmpTimer - dt);

    // Step destruction world (barrel fuses, chains, oil pools, junction arcs)
    const barrelStates = this.barrels.map((b) => b.state);
    const jbStates = this.junctionBoxes.map((j) => j.state);
    const ev = stepDestructionWorld(barrelStates, this.oilPools, jbStates, dt);

    for (const exp of ev.explodedBarrels) {
      const bv = this.barrels.find((b) => b.state.id === exp.id);
      if (bv) bv.mesh.visible = false;
      this.spawnOilPoolVisual({
        id: `oil_${exp.id}`,
        pos: { ...exp.pos },
        radius: 3.4,
        remainingSec: 8.5,
        dps: 18,
      });
      cb.onBarrelExplode(exp.pos);
    }
    for (const chainId of ev.chainTriggeredIds) {
      const bv = this.barrels.find((b) => b.state.id === chainId);
      if (bv) bv.flameCone.visible = true;
    }
    for (const burst of ev.empBursts) {
      this.localEmpTimer = 4.5;
      cb.onEmpBurst(burst.pos, burst.radius);
    }
    for (const oil of ev.oilDamageChecks) {
      cb.onOilPoolDamage(oil.pos, oil.radius, oil.dps, dt);
    }

    // Flicker punctured flames & oil pools; prune expired pools
    for (const bv of this.barrels) {
      if (!bv.state.exploded && bv.state.punctured) {
        const s = 0.8 + Math.sin(this.elapsed * 28) * 0.25;
        bv.flameCone.scale.set(s, s * 1.15, s);
      }
    }
    const activeIds = new Set(this.oilPools.map((o) => o.id));
    for (const [id, vis] of this.oilVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(vis.mesh);
        vis.mesh.geometry.dispose();
        (vis.mesh.material as THREE.Material).dispose();
        this.oilVisuals.delete(id);
      } else {
        const mat = vis.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.34 + Math.sin(this.elapsed * 11 + vis.flickerPhase) * 0.1;
      }
    }

    // Step blast doors & sync dynamic AABBs
    stepBlastDoors(this.doors.map((d) => d.state), dt);
    for (const d of this.doors) {
      const c = getBlastDoorCurrentCenter(d.state);
      d.mesh.position.set(c.x, c.y, c.z);
      d.aabb.minX = c.x - d.state.def.w * 0.5;
      d.aabb.maxX = c.x + d.state.def.w * 0.5;
      d.aabb.minZ = c.z - d.state.def.d * 0.5;
      d.aabb.maxZ = c.z + d.state.def.d * 0.5;
      d.aabb.active = !d.state.breached;
    }

    // Animate 3D map event meshes
    if (mapEvent) {
      if (mapEvent.phase !== this.lastEventPhase) {
        if (mapEvent.phase === 'telegraph') {
          if (mapEvent.id === 'freight_train') cb.onEventCue('train_horn');
          else if (mapEvent.id === 'crane_drop') cb.onEventCue('crane_klaxon');
        } else if (mapEvent.phase === 'active') {
          if (mapEvent.id === 'emp_pulse') cb.onEventCue('emp_wave');
          else if (mapEvent.id === 'storm_surge_wave') cb.onEventCue('surge_wave');
        }
        this.lastEventPhase = mapEvent.phase;
      }

      if (this.craneGroup && mapEvent.id === 'crane_drop') {
        this.craneGroup.visible = true;
        this.craneGroup.position.y = (mapEvent.craneContainerY ?? 0) + 1.3;
        if (this.craneBeaconMat) {
          const blink = Math.sin(this.elapsed * 12) > 0;
          this.craneBeaconMat.color.setHex(blink ? 0xf59e0b : 0x451a03);
        }
      }
      if (this.trainGroup && mapEvent.id === 'freight_train') {
        this.trainGroup.visible = mapEvent.phase === 'active';
        if (mapEvent.trainPosX !== null) {
          this.trainGroup.position.x = mapEvent.trainPosX;
        }
      }
      if (this.surgeWaveMesh && mapEvent.id === 'storm_surge_wave') {
        this.surgeWaveMesh.visible = mapEvent.phase === 'active';
        this.surgeWaveMesh.position.z = -28 + mapEvent.progress * 56;
        this.surgeWaveMesh.position.y = 0.8 + mapEvent.waterSurgeDepthM;
      }
      if (this.empDomeMesh && mapEvent.id === 'emp_pulse') {
        this.empDomeMesh.visible = mapEvent.phase === 'active';
        const radius = 2 + mapEvent.progress * 44;
        this.empDomeMesh.scale.setScalar(radius);
        this.empDomeMesh.rotation.y += dt * 0.8;
      }
    }

    // Animate S&D C4 briefcase & accelerating beep
    if (this.c4Group) {
      if (plantedSitePos) {
        this.c4Group.visible = true;
        this.c4Group.position.set(plantedSitePos.x, plantedSitePos.y, plantedSitePos.z);
        const urgency = 1 - Math.max(0, Math.min(1, bombTimerSec / 35));
        const interval = Math.max(0.14, 1.0 - urgency * 0.84);
        this.c4BeepAccum += dt;
        if (this.c4BeepAccum >= interval) {
          this.c4BeepAccum = 0;
          cb.onC4Beep(plantedSitePos, urgency);
        }
        if (this.c4LedMat) {
          this.c4LedMat.color.setHex(this.c4BeepAccum < 0.08 ? 0xff2222 : 0x450a0a);
        }
      } else {
        this.c4Group.visible = false;
        this.c4BeepAccum = 0;
      }
    }
  }
}
