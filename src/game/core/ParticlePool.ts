import * as THREE from 'three';
import { Vec3 } from '../types';

interface TracerItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  active: boolean;
}

interface DebrisParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
  gravity: number;
  active: boolean;
  isSmoke: boolean;
}

interface DecalItem {
  mesh: THREE.Mesh;
  life: number;
  active: boolean;
}

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _start = new THREE.Vector3();
const _end = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _normal = new THREE.Vector3();

/**
 * Zero-GC pooled tracers, sparks, debris shards, brass casings, smoke plumes, and surface bullet decals.
 */
export class ParticlePool {
  private group = new THREE.Group();
  private tracers: TracerItem[] = [];
  private debris: DebrisParticle[] = [];
  private decals: DecalItem[] = [];
  private decalCursor = 0;
  private tracerCursor = 0;
  private debrisCursor = 0;

  private tracerGeo: THREE.CylinderGeometry;
  private sparkGeo: THREE.BoxGeometry;
  private smokeGeo: THREE.SphereGeometry;
  private decalGeo: THREE.PlaneGeometry;

  private matTracerPlayer: THREE.MeshBasicMaterial;
  private matTracerEnemy: THREE.MeshBasicMaterial;
  private matSparkAmber: THREE.MeshBasicMaterial;
  private matBrass: THREE.MeshStandardMaterial;
  private matGlassShard: THREE.MeshStandardMaterial;
  private matWoodChip: THREE.MeshStandardMaterial;
  private matConcreteChip: THREE.MeshStandardMaterial;
  private matSmoke: THREE.MeshBasicMaterial;
  private matDecal: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, maxParticles = 120) {
    this.group.name = 'ParticlePool';
    scene.add(this.group);

    this.tracerGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 4);
    this.sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.14);
    this.smokeGeo = new THREE.SphereGeometry(0.55, 7, 6);
    this.decalGeo = new THREE.PlaneGeometry(0.14, 0.14);

    this.matTracerPlayer = new THREE.MeshBasicMaterial({
      color: 0xffd27d,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.matTracerEnemy = new THREE.MeshBasicMaterial({
      color: 0xff6b5a,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.matSparkAmber = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    this.matBrass = new THREE.MeshStandardMaterial({ color: 0xd4a63a, roughness: 0.35, metalness: 0.85 });
    this.matGlassShard = new THREE.MeshStandardMaterial({
      color: 0xa5e4f5,
      transparent: true,
      opacity: 0.72,
      roughness: 0.1,
      metalness: 0.25,
    });
    this.matWoodChip = new THREE.MeshStandardMaterial({ color: 0x8f653b, roughness: 0.85 });
    this.matConcreteChip = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.9 });
    this.matSmoke = new THREE.MeshBasicMaterial({
      color: 0xb0bac4,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.matDecal = new THREE.MeshBasicMaterial({
      color: 0x16181c,
      transparent: true,
      opacity: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    });

    // Pre-allocate tracers
    for (let i = 0; i < 32; i++) {
      const m = new THREE.Mesh(this.tracerGeo, this.matTracerPlayer);
      m.visible = false;
      this.group.add(m);
      this.tracers.push({ mesh: m, life: 0, maxLife: 0.1, active: false });
    }

    // Pre-allocate debris/sparks/smoke
    for (let i = 0; i < maxParticles; i++) {
      const m = new THREE.Mesh(this.sparkGeo, this.matSparkAmber);
      m.visible = false;
      this.group.add(m);
      this.debris.push({
        mesh: m,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        life: 0,
        maxLife: 0.5,
        gravity: -16,
        active: false,
        isSmoke: false,
      });
    }

    // Pre-allocate surface bullet decals
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(this.decalGeo, this.matDecal);
      m.visible = false;
      this.group.add(m);
      this.decals.push({ mesh: m, life: 0, active: false });
    }
  }

  public spawnTracer(from: Vec3, to: Vec3, isEnemy = false, life = 0.085): void {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;

    _start.set(from.x, from.y, from.z);
    _end.set(to.x, to.y, to.z);
    _dir.subVectors(_end, _start);
    const len = Math.max(0.2, _dir.length());
    _mid.addVectors(_start, _end).multiplyScalar(0.5);

    t.mesh.material = isEnemy ? this.matTracerEnemy : this.matTracerPlayer;
    t.mesh.position.copy(_mid);
    t.mesh.scale.set(1, len, 1);
    _dir.normalize();
    t.mesh.quaternion.setFromUnitVectors(_up, _dir);
    t.mesh.visible = true;
    t.life = life;
    t.maxLife = life;
    t.active = true;
  }

  public spawnImpact(
    pos: Vec3,
    normal: Vec3,
    kind: 'spark' | 'wood' | 'glass' | 'concrete' | 'blood' = 'spark',
    count = 5
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.debris[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
      p.mesh.geometry = this.sparkGeo;
      p.mesh.material =
        kind === 'glass'
          ? this.matGlassShard
          : kind === 'wood'
            ? this.matWoodChip
            : kind === 'concrete'
              ? this.matConcreteChip
              : this.matSparkAmber;
      p.mesh.position.set(pos.x, pos.y, pos.z);
      const scale = kind === 'glass' ? 1.5 : kind === 'wood' ? 1.3 : 0.7;
      p.mesh.scale.setScalar(scale * (0.65 + Math.random() * 0.7));
      const speed = 2.4 + Math.random() * 5.2;
      p.vx = (normal.x + (Math.random() - 0.5) * 1.4) * speed;
      p.vy = (normal.y + Math.random() * 1.1) * speed;
      p.vz = (normal.z + (Math.random() - 0.5) * 1.4) * speed;
      p.rx = (Math.random() - 0.5) * 14;
      p.ry = (Math.random() - 0.5) * 14;
      p.gravity = kind === 'spark' ? -9 : -18;
      p.maxLife = kind === 'spark' ? 0.22 : 0.65;
      p.life = p.maxLife;
      p.isSmoke = false;
      p.active = true;
      p.mesh.visible = true;
    }

    if (kind === 'concrete' || kind === 'wood' || kind === 'spark') {
      const d = this.decals[this.decalCursor];
      this.decalCursor = (this.decalCursor + 1) % this.decals.length;
      d.mesh.position.set(pos.x + normal.x * 0.015, pos.y + normal.y * 0.015, pos.z + normal.z * 0.015);
      _normal.set(normal.x, normal.y, normal.z);
      d.mesh.lookAt(
        d.mesh.position.x + _normal.x,
        d.mesh.position.y + _normal.y,
        d.mesh.position.z + _normal.z
      );
      d.mesh.visible = true;
      d.life = 14;
      d.active = true;
    }
  }

  public spawnCasing(pos: Vec3, rightDir: Vec3): void {
    const p = this.debris[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
    p.mesh.geometry = this.sparkGeo;
    p.mesh.material = this.matBrass;
    p.mesh.position.set(pos.x, pos.y, pos.z);
    p.mesh.scale.set(0.45, 0.45, 0.9);
    p.vx = rightDir.x * (2.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.6;
    p.vy = 1.6 + Math.random() * 1.0;
    p.vz = rightDir.z * (2.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.6;
    p.rx = 18;
    p.ry = 14;
    p.gravity = -14;
    p.maxLife = 0.85;
    p.life = p.maxLife;
    p.isSmoke = false;
    p.active = true;
    p.mesh.visible = true;
  }

  public spawnExplosion(pos: Vec3, radius = 4.5): void {
    this.spawnImpact(pos, { x: 0, y: 1, z: 0 }, 'spark', 18);
    this.spawnSmokeCloud(pos, Math.min(8, Math.round(radius * 1.4)));
  }

  public spawnSmokeCloud(pos: Vec3, count = 6): void {
    for (let i = 0; i < count; i++) {
      const p = this.debris[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
      p.mesh.geometry = this.smokeGeo;
      p.mesh.material = this.matSmoke;
      p.mesh.position.set(
        pos.x + (Math.random() - 0.5) * 2.2,
        pos.y + 0.6 + Math.random() * 1.1,
        pos.z + (Math.random() - 0.5) * 2.2
      );
      p.mesh.scale.setScalar(0.9 + Math.random() * 0.9);
      p.vx = (Math.random() - 0.5) * 0.8;
      p.vy = 0.35 + Math.random() * 0.55;
      p.vz = (Math.random() - 0.5) * 0.8;
      p.rx = 0;
      p.ry = 0;
      p.gravity = 0;
      p.maxLife = 3.2 + Math.random() * 1.8;
      p.life = p.maxLife;
      p.isSmoke = true;
      p.active = true;
      p.mesh.visible = true;
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        t.mesh.visible = false;
      }
    }

    for (let i = 0; i < this.debris.length; i++) {
      const p = this.debris[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.isSmoke) {
        const s = 1 + (1 - p.life / p.maxLife) * 2.2;
        p.mesh.scale.setScalar(s);
      } else {
        if (p.mesh.position.y < 0.03) {
          p.mesh.position.y = 0.03;
          p.vy = Math.abs(p.vy) * 0.32;
          p.vx *= 0.6;
          p.vz *= 0.6;
        }
        p.mesh.rotation.x += p.rx * dt;
        p.mesh.rotation.y += p.ry * dt;
      }
    }

    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        d.mesh.visible = false;
      }
    }
  }

  public clear(): void {
    for (const t of this.tracers) {
      t.active = false;
      t.mesh.visible = false;
    }
    for (const p of this.debris) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const d of this.decals) {
      d.active = false;
      d.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.tracerGeo.dispose();
    this.sparkGeo.dispose();
    this.smokeGeo.dispose();
    this.decalGeo.dispose();
    this.matTracerPlayer.dispose();
    this.matTracerEnemy.dispose();
    this.matSparkAmber.dispose();
    this.matBrass.dispose();
    this.matGlassShard.dispose();
    this.matWoodChip.dispose();
    this.matConcreteChip.dispose();
    this.matSmoke.dispose();
    this.matDecal.dispose();
    this.group.parent?.remove(this.group);
  }
}
