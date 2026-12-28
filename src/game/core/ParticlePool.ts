import * as THREE from 'three';
import { TextureFactory } from '../rendering/TextureFactory';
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

function buildGlassCrackTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(225,245,255,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(64, 64, 5, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.25;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 5, 64 + Math.sin(a) * 5);
    ctx.lineTo(64 + Math.cos(a + 0.08) * 28, 64 + Math.sin(a + 0.08) * 28);
    ctx.lineTo(64 + Math.cos(a - 0.05) * (46 + (i % 3) * 7), 64 + Math.sin(a - 0.05) * (46 + (i % 3) * 7));
    ctx.stroke();
  }
  ctx.lineWidth = 0.9;
  for (const r of [16, 30]) {
    ctx.beginPath();
    ctx.arc(64, 64, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Zero-GC pooled tracers, cylindrical brass casings, cratered bullet decals, glass spiderweb
 * cracks, billowing smoke puffs, barrel heat ribbons, armor sparks, and spalled debris.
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
  private casingGeo: THREE.CylinderGeometry;
  private smokeGeo: THREE.PlaneGeometry;
  private decalGeo: THREE.PlaneGeometry;
  private glassCrackTex: THREE.CanvasTexture | null = null;

  private matTracerPlayer: THREE.MeshBasicMaterial;
  private matTracerEnemy: THREE.MeshBasicMaterial;
  private matSparkAmber: THREE.MeshBasicMaterial;
  private matArmorSpark: THREE.MeshBasicMaterial;
  private matMistCue: THREE.MeshBasicMaterial;
  private matBrass: THREE.MeshStandardMaterial;
  private matGlassShard: THREE.MeshStandardMaterial;
  private matWoodChip: THREE.MeshStandardMaterial;
  private matConcreteChip: THREE.MeshStandardMaterial;
  private matSmoke: THREE.MeshBasicMaterial;
  private matDecal: THREE.MeshBasicMaterial;
  private matGlassCrack: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, maxParticles = 120, textures?: TextureFactory) {
    this.group.name = 'ParticlePool';
    scene.add(this.group);

    this.tracerGeo = new THREE.CylinderGeometry(0.011, 0.011, 1, 6);
    this.sparkGeo = new THREE.BoxGeometry(0.032, 0.032, 0.14);
    this.casingGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.044, 8);
    this.smokeGeo = new THREE.PlaneGeometry(1.4, 1.4);
    this.decalGeo = new THREE.PlaneGeometry(0.18, 0.18);

    this.matTracerPlayer = new THREE.MeshBasicMaterial({
      color: 0xffe29c,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.matTracerEnemy = new THREE.MeshBasicMaterial({
      color: 0xff7054,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.matSparkAmber = new THREE.MeshBasicMaterial({
      color: 0xffbe5e,
      blending: THREE.AdditiveBlending,
    });
    this.matArmorSpark = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      blending: THREE.AdditiveBlending,
    });
    this.matMistCue = new THREE.MeshBasicMaterial({
      color: 0x8b2e2e,
      transparent: true,
      opacity: 0.72,
    });
    this.matBrass = new THREE.MeshStandardMaterial({ color: 0xd4ad42, roughness: 0.24, metalness: 0.95 });
    this.matGlassShard = new THREE.MeshStandardMaterial({
      color: 0xbce6f5,
      transparent: true,
      opacity: 0.72,
      roughness: 0.08,
      metalness: 0.25,
    });
    this.matWoodChip = new THREE.MeshStandardMaterial({ color: 0x7c5a37, roughness: 0.9 });
    this.matConcreteChip = new THREE.MeshStandardMaterial({ color: 0x86898d, roughness: 0.95 });
    this.matSmoke = new THREE.MeshBasicMaterial({
      color: 0xc2c8d0,
      map: textures ? textures.getSmokePuffTexture() : null,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.matDecal = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: textures ? textures.getBulletHoleTexture() : null,
      transparent: true,
      opacity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    });
    this.glassCrackTex = typeof document !== 'undefined' ? buildGlassCrackTexture() : null;
    this.matGlassCrack = new THREE.MeshBasicMaterial({
      color: 0xe6f6ff,
      map: this.glassCrackTex,
      transparent: true,
      opacity: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (let i = 0; i < 32; i++) {
      const m = new THREE.Mesh(this.tracerGeo, this.matTracerPlayer);
      m.visible = false;
      this.group.add(m);
      this.tracers.push({ mesh: m, life: 0, maxLife: 0.1, active: false });
    }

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

    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(this.decalGeo, this.matDecal);
      m.visible = false;
      this.group.add(m);
      this.decals.push({ mesh: m, life: 0, active: false });
    }
  }

  public getActiveParticleCount(): number {
    let n = 0;
    for (let i = 0; i < this.debris.length; i++) if (this.debris[i].active) n++;
    for (let i = 0; i < this.tracers.length; i++) if (this.tracers[i].active) n++;
    return n;
  }

  public spawnTracer(from: Vec3, to: Vec3, isEnemy = false, life = 0.08): void {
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
    kind: 'spark' | 'armor' | 'wood' | 'glass' | 'concrete' | 'blood' = 'spark',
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
              : kind === 'armor'
                ? this.matArmorSpark
                : kind === 'blood'
                  ? this.matMistCue
                  : this.matSparkAmber;
      p.mesh.position.set(pos.x, pos.y, pos.z);
      const scale = kind === 'glass' ? 1.5 : kind === 'wood' ? 1.3 : kind === 'blood' ? 1.1 : 0.72;
      p.mesh.scale.setScalar(scale * (0.6 + Math.random() * 0.7));
      const speed = kind === 'blood' ? 1.6 + Math.random() * 2.2 : 2.6 + Math.random() * 5.8;
      p.vx = (normal.x + (Math.random() - 0.5) * 1.4) * speed;
      p.vy = (normal.y + Math.random() * 1.1) * speed;
      p.vz = (normal.z + (Math.random() - 0.5) * 1.4) * speed;
      p.rx = (Math.random() - 0.5) * 16;
      p.ry = (Math.random() - 0.5) * 16;
      p.gravity = kind === 'spark' || kind === 'armor' ? -9 : kind === 'blood' ? -4 : -19;
      p.maxLife = kind === 'spark' || kind === 'armor' ? 0.22 : kind === 'blood' ? 0.28 : 0.65;
      p.life = p.maxLife;
      p.isSmoke = false;
      p.active = true;
      p.mesh.visible = true;
    }

    if (kind === 'concrete' || kind === 'wood' || kind === 'spark' || kind === 'glass') {
      const d = this.decals[this.decalCursor];
      this.decalCursor = (this.decalCursor + 1) % this.decals.length;
      d.mesh.material = kind === 'glass' ? this.matGlassCrack : this.matDecal;
      d.mesh.scale.setScalar(kind === 'glass' ? 2.4 : 1.0);
      d.mesh.position.set(pos.x + normal.x * 0.015, pos.y + normal.y * 0.015, pos.z + normal.z * 0.015);
      _normal.set(normal.x, normal.y, normal.z);
      d.mesh.lookAt(
        d.mesh.position.x + _normal.x,
        d.mesh.position.y + _normal.y,
        d.mesh.position.z + _normal.z
      );
      d.mesh.rotation.z = Math.random() * Math.PI * 2;
      d.mesh.visible = true;
      d.life = 20;
      d.active = true;
    }

    if (kind === 'concrete' || kind === 'wood' || kind === 'spark') {
      this.spawnSmokeCloud(pos, 1);
    }
  }

  public spawnBarrelSmoke(muzzlePos: Vec3): void {
    const p = this.debris[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
    p.mesh.geometry = this.smokeGeo;
    p.mesh.material = this.matSmoke;
    p.mesh.position.set(muzzlePos.x, muzzlePos.y + 0.02, muzzlePos.z);
    p.mesh.scale.setScalar(0.18);
    p.vx = (Math.random() - 0.5) * 0.25;
    p.vy = 0.55 + Math.random() * 0.35;
    p.vz = (Math.random() - 0.5) * 0.25;
    p.rx = 0;
    p.ry = (Math.random() - 0.5) * 0.8;
    p.gravity = 0;
    p.maxLife = 0.85;
    p.life = p.maxLife;
    p.isSmoke = true;
    p.active = true;
    p.mesh.visible = true;
  }

  public spawnCasing(pos: Vec3, rightDir: Vec3): void {
    const p = this.debris[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
    p.mesh.geometry = this.casingGeo;
    p.mesh.material = this.matBrass;
    p.mesh.position.set(pos.x, pos.y, pos.z);
    p.mesh.scale.setScalar(1);
    p.vx = rightDir.x * (2.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.6;
    p.vy = 1.6 + Math.random() * 1.0;
    p.vz = rightDir.z * (2.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.6;
    p.rx = 22;
    p.ry = 16;
    p.gravity = -15;
    p.maxLife = 1.2;
    p.life = p.maxLife;
    p.isSmoke = false;
    p.active = true;
    p.mesh.visible = true;
  }

  public spawnExplosion(pos: Vec3, radius = 4.5): void {
    this.spawnImpact(pos, { x: 0, y: 1, z: 0 }, 'spark', 20);
    this.spawnSmokeCloud(pos, Math.min(9, Math.round(radius * 1.6)));
  }

  public spawnSmokeCloud(pos: Vec3, count = 6): void {
    for (let i = 0; i < count; i++) {
      const p = this.debris[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % this.debris.length;
      p.mesh.geometry = this.smokeGeo;
      p.mesh.material = this.matSmoke;
      p.mesh.position.set(
        pos.x + (Math.random() - 0.5) * 1.4,
        pos.y + 0.35 + Math.random() * 0.7,
        pos.z + (Math.random() - 0.5) * 1.4
      );
      p.mesh.scale.setScalar(count <= 2 ? 0.55 : 1.0 + Math.random() * 0.9);
      p.vx = (Math.random() - 0.5) * 0.65;
      p.vy = 0.4 + Math.random() * 0.6;
      p.vz = (Math.random() - 0.5) * 0.65;
      p.rx = 0;
      p.ry = (Math.random() - 0.5) * 0.9;
      p.gravity = 0;
      p.maxLife = count <= 2 ? 1.1 : 3.6 + Math.random() * 1.8;
      p.life = p.maxLife;
      p.isSmoke = true;
      p.active = true;
      p.mesh.visible = true;
    }
  }

  public update(dt: number, cameraPos?: THREE.Vector3): void {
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
        const s = 0.9 + (1 - p.life / p.maxLife) * 2.2;
        p.mesh.scale.setScalar(s);
        if (cameraPos) p.mesh.lookAt(cameraPos);
      } else {
        if (p.mesh.position.y < 0.025) {
          p.mesh.position.y = 0.025;
          p.vy = Math.abs(p.vy) * 0.34;
          p.vx *= 0.62;
          p.vz *= 0.62;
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
    this.casingGeo.dispose();
    this.smokeGeo.dispose();
    this.decalGeo.dispose();
    this.glassCrackTex?.dispose();
    this.matTracerPlayer.dispose();
    this.matTracerEnemy.dispose();
    this.matSparkAmber.dispose();
    this.matArmorSpark.dispose();
    this.matMistCue.dispose();
    this.matBrass.dispose();
    this.matGlassShard.dispose();
    this.matWoodChip.dispose();
    this.matConcreteChip.dispose();
    this.matSmoke.dispose();
    this.matDecal.dispose();
    this.matGlassCrack.dispose();
    this.group.parent?.remove(this.group);
  }
}
