import * as THREE from 'three';
import { HitZone, RangeDrillId } from '../types';

export interface DrillTargetEntry {
  id: string;
  mesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  phase: number;
  strafeAmp: number;
  strafeSpeed: number;
}

/**
 * Manages interactive 3D targets for Firing Range drills (Flick, Tracking, Recoil)
 * without reloading map geometry.
 */
export class RangeDrillController {
  private group = new THREE.Group();
  private targets: DrillTargetEntry[] = [];
  private activeDrill: RangeDrillId = 'free';
  private bodyGeo = new THREE.BoxGeometry(0.68, 1.05, 0.14);
  private headGeo = new THREE.BoxGeometry(0.32, 0.32, 0.16);
  private bodyMat = new THREE.MeshStandardMaterial({
    color: 0xe8a33a,
    roughness: 0.45,
    metalness: 0.25,
    emissive: 0x3b2205,
    emissiveIntensity: 0.35,
  });
  private headMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.35,
    metalness: 0.2,
    emissive: 0x5c0c0c,
    emissiveIntensity: 0.45,
  });
  private clock = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.group.name = 'range_drill_targets';
    this.group.visible = false;
    this.scene.add(this.group);
  }

  public configureDrill(drillId: RangeDrillId): void {
    this.activeDrill = drillId;
    this.clearTargets();
    this.clock = 0;

    if (drillId === 'free') {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    if (drillId === 'flick') {
      const slots: Array<[number, number, number]> = [
        [-4.5, 1.45, -14],
        [0, 1.75, -18],
        [4.5, 1.45, -14],
      ];
      slots.forEach(([x, y, z], idx) => this.spawnTarget(`flick_${idx}`, x, y, z, 35, 0, 0, idx * 1.3));
    } else if (drillId === 'tracking') {
      this.spawnTarget('track_0', 0, 1.55, -16, 400, 5.2, 1.65, 0);
    } else if (drillId === 'recoil') {
      this.spawnTarget('recoil_0', 0, 1.55, -15, 2500, 0, 0, 0);
    }
  }

  private spawnTarget(
    id: string,
    x: number,
    y: number,
    z: number,
    maxHp: number,
    strafeAmp: number,
    strafeSpeed: number,
    phase: number
  ): void {
    const body = new THREE.Mesh(this.bodyGeo, this.bodyMat);
    body.position.set(x, y, z);
    body.userData.drillTargetId = id;
    body.userData.drillZone = 'upper_torso';

    const head = new THREE.Mesh(this.headGeo, this.headMat);
    head.position.set(0, 0.7, 0);
    head.userData.drillTargetId = id;
    head.userData.drillZone = 'head';
    body.add(head);

    this.group.add(body);
    this.targets.push({
      id,
      mesh: body,
      headMesh: head,
      baseX: x,
      baseY: y,
      baseZ: z,
      hp: maxHp,
      maxHp,
      alive: true,
      respawnTimer: 0,
      phase,
      strafeAmp,
      strafeSpeed,
    });
  }

  public step(dt: number): void {
    if (this.activeDrill === 'free') return;
    this.clock += Math.max(0, Math.min(0.1, dt));

    for (const t of this.targets) {
      if (!t.alive) {
        t.respawnTimer -= dt;
        if (t.respawnTimer <= 0) {
          t.alive = true;
          t.hp = t.maxHp;
          t.mesh.visible = true;
          if (this.activeDrill === 'flick') {
            t.baseX = (Math.random() - 0.5) * 11;
            t.baseY = 1.15 + Math.random() * 1.1;
            t.baseZ = -(11 + Math.random() * 11);
            t.mesh.position.set(t.baseX, t.baseY, t.baseZ);
          }
        }
        continue;
      }

      if (t.strafeAmp > 0) {
        t.mesh.position.x = t.baseX + Math.sin(this.clock * t.strafeSpeed + t.phase) * t.strafeAmp;
        t.mesh.position.y = t.baseY + Math.sin(this.clock * 1.1 + t.phase) * 0.25;
      }
    }
  }

  public raycast(
    raycaster: THREE.Raycaster,
    maxDist: number
  ): { target: DrillTargetEntry; zone: HitZone; point: THREE.Vector3; distance: number } | null {
    if (this.activeDrill === 'free' || this.targets.length === 0) return null;
    const objects: THREE.Object3D[] = [];
    for (const t of this.targets) {
      if (!t.alive) continue;
      objects.push(t.headMesh, t.mesh);
    }
    if (objects.length === 0) return null;

    const hits = raycaster.intersectObjects(objects, false);
    for (const hit of hits) {
      if (hit.distance > maxDist) break;
      const tid = hit.object.userData.drillTargetId as string | undefined;
      const zone = (hit.object.userData.drillZone as HitZone | undefined) ?? 'upper_torso';
      const entry = this.targets.find((item) => item.id === tid);
      if (entry && entry.alive) {
        return { target: entry, zone, point: hit.point, distance: hit.distance };
      }
    }
    return null;
  }

  public applyHit(entry: DrillTargetEntry, damage: number): { downed: boolean } {
    if (!entry.alive) return { downed: false };
    entry.hp -= damage;
    if (entry.hp <= 0) {
      entry.alive = false;
      entry.mesh.visible = false;
      entry.respawnTimer = this.activeDrill === 'flick' ? 0.35 : 0.8;
      return { downed: true };
    }
    return { downed: false };
  }

  public getPrimaryCenter(): THREE.Vector3 | null {
    const first = this.targets.find((t) => t.alive);
    return first ? first.mesh.position : null;
  }

  public clearTargets(): void {
    for (const t of this.targets) {
      this.group.remove(t.mesh);
    }
    this.targets = [];
  }

  public dispose(): void {
    this.clearTargets();
    this.scene.remove(this.group);
    this.bodyGeo.dispose();
    this.headGeo.dispose();
    this.bodyMat.dispose();
    this.headMat.dispose();
  }
}
