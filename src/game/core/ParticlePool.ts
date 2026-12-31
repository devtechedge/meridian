import * as THREE from 'three';
import { TextureFactory } from '../rendering/TextureFactory';
import { Vec3, WeaponClass } from '../types';

export type FloorLookupFn = (x: number, z: number, y: number) => number;

interface TracerSlot {
  active: boolean;
  isEnemy: boolean;
  life: number;
  maxLife: number;
  midX: number;
  midY: number;
  midZ: number;
  len: number;
  quat: THREE.Quaternion;
}

interface SparkSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rotX: number;
  rotY: number;
  scale: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface CasingSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rotX: number;
  rotY: number;
  life: number;
  maxLife: number;
  gravity: number;
  sx: number;
  sy: number;
}

interface SmokeSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  rollZ: number;
  rollSpeed: number;
  life: number;
  maxLife: number;
}

interface DecalSlot {
  mesh: THREE.Mesh;
  active: boolean;
  isGlass: boolean;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
}

const _up = new THREE.Vector3(0, 1, 0);
const _forward = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();
const _start = new THREE.Vector3();
const _end = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _rollQuat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0);
const _color = new THREE.Color();

const COLOR_SPARK_AMBER = 0xffbe5e;
const COLOR_SPARK_ARMOR = 0x67e8f9;
const COLOR_CHIP_GLASS = 0xbce6f5;
const COLOR_CHIP_WOOD = 0x7c5a37;
const COLOR_CHIP_CONCRETE = 0x86898d;
const COLOR_CHIP_BLOOD = 0x8b2e2e;

function buildGlassCrackTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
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
 * cracks, billowing smoke puffs, armor sparks, and spalled debris.
 * Tracers, sparks, chips, and casings use isolated InstancedMeshes; smoke uses its own fading pool.
 */
export class ParticlePool {
  private group = new THREE.Group();
  private floorLookup: FloorLookupFn | null = null;

  private readonly maxTracers = 32;
  private readonly maxSparks: number;
  private readonly maxChips: number;
  private readonly maxCasings = 48;
  private readonly maxSmoke = 36;
  private readonly maxDecals = 48;

  private tracers: TracerSlot[] = [];
  private sparks: SparkSlot[] = [];
  private chips: SparkSlot[] = [];
  private casings: CasingSlot[] = [];
  private smokes: SmokeSlot[] = [];
  private decals: DecalSlot[] = [];

  private tracerCursor = 0;
  private sparkCursor = 0;
  private chipCursor = 0;
  private casingCursor = 0;
  private smokeCursor = 0;
  private decalCursor = 0;

  private tracerGeo: THREE.CylinderGeometry;
  private sparkGeo: THREE.BoxGeometry;
  private casingGeo: THREE.CylinderGeometry;
  private smokeGeo: THREE.PlaneGeometry;
  private decalGeo: THREE.PlaneGeometry;
  private glassCrackTex: THREE.CanvasTexture | null = null;

  private matTracerPlayer: THREE.MeshBasicMaterial;
  private matTracerEnemy: THREE.MeshBasicMaterial;
  private matSpark: THREE.MeshBasicMaterial;
  private matChip: THREE.MeshStandardMaterial;
  private matBrass: THREE.MeshStandardMaterial;
  private matDecal: THREE.MeshBasicMaterial;
  private matGlassCrack: THREE.MeshBasicMaterial;

  private tracerPlayerInst: THREE.InstancedMesh;
  private tracerEnemyInst: THREE.InstancedMesh;
  private sparkInst: THREE.InstancedMesh;
  private chipInst: THREE.InstancedMesh;
  private casingInst: THREE.InstancedMesh;

  private tracerPlayerDirty = false;
  private tracerEnemyDirty = false;
  private sparkDirty = false;
  private chipDirty = false;
  private casingDirty = false;

  constructor(scene: THREE.Scene, maxParticles = 120, textures?: TextureFactory) {
    this.group.name = 'ParticlePool';
    scene.add(this.group);

    const safeMax = Math.max(24, Math.floor(maxParticles));
    this.maxSparks = Math.max(24, Math.floor(safeMax * 0.6));
    this.maxChips = Math.max(24, Math.floor(safeMax * 0.6));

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
    this.matSpark = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.matChip = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.12,
    });
    this.matBrass = new THREE.MeshStandardMaterial({
      color: 0xd4ad42,
      roughness: 0.24,
      metalness: 0.95,
    });

    const smokeTex = textures ? textures.getSmokePuffTexture() : null;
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
    this.glassCrackTex = buildGlassCrackTexture();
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

    // Instanced tracers (separate player & enemy additive streams)
    this.tracerPlayerInst = new THREE.InstancedMesh(this.tracerGeo, this.matTracerPlayer, this.maxTracers);
    this.tracerPlayerInst.frustumCulled = false;
    this.tracerEnemyInst = new THREE.InstancedMesh(this.tracerGeo, this.matTracerEnemy, this.maxTracers);
    this.tracerEnemyInst.frustumCulled = false;
    for (let i = 0; i < this.maxTracers; i++) {
      this.tracerPlayerInst.setMatrixAt(i, _zeroMat4);
      this.tracerEnemyInst.setMatrixAt(i, _zeroMat4);
      this.tracers.push({
        active: false,
        isEnemy: false,
        life: 0,
        maxLife: 0.1,
        midX: 0,
        midY: 0,
        midZ: 0,
        len: 1,
        quat: new THREE.Quaternion(),
      });
    }
    this.tracerPlayerInst.instanceMatrix.needsUpdate = true;
    this.tracerEnemyInst.instanceMatrix.needsUpdate = true;
    this.group.add(this.tracerPlayerInst, this.tracerEnemyInst);

    // Instanced sparks (isolated additive pool)
    this.sparkInst = new THREE.InstancedMesh(this.sparkGeo, this.matSpark, this.maxSparks);
    this.sparkInst.frustumCulled = false;
    for (let i = 0; i < this.maxSparks; i++) {
      this.sparkInst.setMatrixAt(i, _zeroMat4);
      this.sparkInst.setColorAt(i, _color.setHex(COLOR_SPARK_AMBER));
      this.sparks.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rotX: 0,
        rotY: 0,
        scale: 1,
        life: 0,
        maxLife: 0.22,
        gravity: -9,
      });
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;
    if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;
    this.group.add(this.sparkInst);

    // Instanced material chips (wood/concrete/glass/blood)
    this.chipInst = new THREE.InstancedMesh(this.sparkGeo, this.matChip, this.maxChips);
    this.chipInst.frustumCulled = false;
    for (let i = 0; i < this.maxChips; i++) {
      this.chipInst.setMatrixAt(i, _zeroMat4);
      this.chipInst.setColorAt(i, _color.setHex(COLOR_CHIP_CONCRETE));
      this.chips.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rotX: 0,
        rotY: 0,
        scale: 1,
        life: 0,
        maxLife: 0.65,
        gravity: -19,
      });
    }
    this.chipInst.instanceMatrix.needsUpdate = true;
    if (this.chipInst.instanceColor) this.chipInst.instanceColor.needsUpdate = true;
    this.group.add(this.chipInst);

    // Instanced brass casings (isolated pool so sparks/smoke never evict shells)
    this.casingInst = new THREE.InstancedMesh(this.casingGeo, this.matBrass, this.maxCasings);
    this.casingInst.frustumCulled = false;
    for (let i = 0; i < this.maxCasings; i++) {
      this.casingInst.setMatrixAt(i, _zeroMat4);
      this.casings.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rotX: 0,
        rotY: 0,
        life: 0,
        maxLife: 1.2,
        gravity: -15,
        sx: 1,
        sy: 1,
      });
    }
    this.casingInst.instanceMatrix.needsUpdate = true;
    this.group.add(this.casingInst);

    // Isolated smoke pool with per-puff opacity fade-out and startScale/endScale interpolation
    for (let i = 0; i < this.maxSmoke; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc2c8d0,
        map: smokeTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(this.smokeGeo, mat);
      m.visible = false;
      this.group.add(m);
      this.smokes.push({
        mesh: m,
        mat,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        drag: 1.8,
        startScale: 0.5,
        endScale: 2.0,
        baseOpacity: 0.42,
        rollZ: 0,
        rollSpeed: 0,
        life: 0,
        maxLife: 1.2,
      });
    }

    // Bullet holes & glass cracks
    for (let i = 0; i < this.maxDecals; i++) {
      const m = new THREE.Mesh(this.decalGeo, this.matDecal);
      m.visible = false;
      this.group.add(m);
      this.decals.push({ mesh: m, active: false, isGlass: false, x: 0, y: 0, z: 0, life: 0, maxLife: 20 });
    }
  }

  public setFloorLookup(fn: FloorLookupFn | null): void {
    this.floorLookup = fn;
  }

  public getActiveParticleCount(): number {
    let n = 0;
    for (let i = 0; i < this.tracers.length; i++) if (this.tracers[i].active) n++;
    for (let i = 0; i < this.sparks.length; i++) if (this.sparks[i].active) n++;
    for (let i = 0; i < this.chips.length; i++) if (this.chips[i].active) n++;
    for (let i = 0; i < this.casings.length; i++) if (this.casings[i].active) n++;
    for (let i = 0; i < this.smokes.length; i++) if (this.smokes[i].active) n++;
    for (let i = 0; i < this.decals.length; i++) if (this.decals[i].active) n++;
    return n;
  }

  public getPoolCounts(): {
    tracers: number;
    sparks: number;
    chips: number;
    casings: number;
    smokes: number;
    decals: number;
  } {
    let tracers = 0;
    let sparks = 0;
    let chips = 0;
    let casings = 0;
    let smokes = 0;
    let decals = 0;
    for (const t of this.tracers) if (t.active) tracers++;
    for (const s of this.sparks) if (s.active) sparks++;
    for (const c of this.chips) if (c.active) chips++;
    for (const c of this.casings) if (c.active) casings++;
    for (const s of this.smokes) if (s.active) smokes++;
    for (const d of this.decals) if (d.active) decals++;
    return { tracers, sparks, chips, casings, smokes, decals };
  }

  public clearDecalsInBox(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number
  ): void {
    const pad = 0.25;
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      if (
        d.x >= minX - pad &&
        d.x <= maxX + pad &&
        d.y >= minY - pad &&
        d.y <= maxY + pad &&
        d.z >= minZ - pad &&
        d.z <= maxZ + pad
      ) {
        d.active = false;
        d.mesh.visible = false;
      }
    }
  }

  public spawnTracer(from: Vec3, to: Vec3, isEnemy = false, life = 0.08): void {
    const idx = this.tracerCursor;
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    const t = this.tracers[idx];

    // Clear previous stream slot if switching ownership
    if (t.active && t.isEnemy !== isEnemy) {
      if (t.isEnemy) {
        this.tracerEnemyInst.setMatrixAt(idx, _zeroMat4);
        this.tracerEnemyDirty = true;
      } else {
        this.tracerPlayerInst.setMatrixAt(idx, _zeroMat4);
        this.tracerPlayerDirty = true;
      }
    }

    _start.set(from.x, from.y, from.z);
    _end.set(to.x, to.y, to.z);
    _dir.subVectors(_end, _start);
    const len = Math.max(0.2, _dir.length());
    _mid.addVectors(_start, _end).multiplyScalar(0.5);
    _dir.normalize();
    t.quat.setFromUnitVectors(_up, _dir);
    t.midX = _mid.x;
    t.midY = _mid.y;
    t.midZ = _mid.z;
    t.len = len;
    t.isEnemy = isEnemy;
    t.life = Math.max(0.01, life);
    t.maxLife = t.life;
    t.active = true;

    _scale.set(1, len, 1);
    _mat4.compose(_mid, t.quat, _scale);
    if (isEnemy) {
      this.tracerEnemyInst.setMatrixAt(idx, _mat4);
      this.tracerEnemyDirty = true;
    } else {
      this.tracerPlayerInst.setMatrixAt(idx, _mat4);
      this.tracerPlayerDirty = true;
    }
  }

  public spawnImpact(
    pos: Vec3,
    normal: Vec3,
    kind: 'spark' | 'armor' | 'wood' | 'glass' | 'concrete' | 'blood' = 'spark',
    count = 5,
    allowDecal = true
  ): void {
    const isAdditiveSpark = kind === 'spark' || kind === 'armor';
    const hexColor =
      kind === 'armor'
        ? COLOR_SPARK_ARMOR
        : kind === 'spark'
          ? COLOR_SPARK_AMBER
          : kind === 'glass'
            ? COLOR_CHIP_GLASS
            : kind === 'wood'
              ? COLOR_CHIP_WOOD
              : kind === 'blood'
                ? COLOR_CHIP_BLOOD
                : COLOR_CHIP_CONCRETE;

    const baseScale = kind === 'glass' ? 1.5 : kind === 'wood' ? 1.3 : kind === 'blood' ? 1.1 : 0.72;
    const gravity = isAdditiveSpark ? -9 : kind === 'blood' ? -4 : -19;
    const maxLife = isAdditiveSpark ? 0.22 : kind === 'blood' ? 0.28 : 0.65;

    for (let i = 0; i < count; i++) {
      const speed = kind === 'blood' ? 1.6 + Math.random() * 2.2 : 2.6 + Math.random() * 5.8;
      const vx = (normal.x + (Math.random() - 0.5) * 1.4) * speed;
      const vy = (normal.y + Math.random() * 1.1) * speed;
      const vz = (normal.z + (Math.random() - 0.5) * 1.4) * speed;
      const sc = baseScale * (0.6 + Math.random() * 0.7);

      if (isAdditiveSpark) {
        const idx = this.sparkCursor;
        this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;
        const p = this.sparks[idx];
        p.x = pos.x;
        p.y = pos.y;
        p.z = pos.z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.rx = (Math.random() - 0.5) * 16;
        p.ry = (Math.random() - 0.5) * 16;
        p.rotX = 0;
        p.rotY = 0;
        p.scale = sc;
        p.gravity = gravity;
        p.maxLife = maxLife;
        p.life = maxLife;
        p.active = true;
        this.sparkInst.setColorAt(idx, _color.setHex(hexColor));
        if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;
        this.writeSparkMatrix(this.sparkInst, idx, p);
        this.sparkDirty = true;
      } else {
        const idx = this.chipCursor;
        this.chipCursor = (this.chipCursor + 1) % this.chips.length;
        const p = this.chips[idx];
        p.x = pos.x;
        p.y = pos.y;
        p.z = pos.z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.rx = (Math.random() - 0.5) * 16;
        p.ry = (Math.random() - 0.5) * 16;
        p.rotX = 0;
        p.rotY = 0;
        p.scale = sc;
        p.gravity = gravity;
        p.maxLife = maxLife;
        p.life = maxLife;
        p.active = true;
        this.chipInst.setColorAt(idx, _color.setHex(hexColor));
        if (this.chipInst.instanceColor) this.chipInst.instanceColor.needsUpdate = true;
        this.writeSparkMatrix(this.chipInst, idx, p);
        this.chipDirty = true;
      }
    }

    if (allowDecal && (kind === 'concrete' || kind === 'wood' || kind === 'spark' || kind === 'glass')) {
      const d = this.decals[this.decalCursor];
      this.decalCursor = (this.decalCursor + 1) % this.decals.length;
      d.isGlass = kind === 'glass';
      d.mesh.material = d.isGlass ? this.matGlassCrack : this.matDecal;
      d.mesh.scale.setScalar(d.isGlass ? 2.4 : 1.0);
      _normal.set(normal.x, normal.y, normal.z);
      if (_normal.lengthSq() < 1e-6) {
        _normal.set(0, 1, 0);
      } else {
        _normal.normalize();
      }
      d.x = pos.x + _normal.x * 0.015;
      d.y = pos.y + _normal.y * 0.015;
      d.z = pos.z + _normal.z * 0.015;
      d.mesh.position.set(d.x, d.y, d.z);
      // Avoid lookAt gimbal flip on (0, ±1, 0) normals
      d.mesh.quaternion.setFromUnitVectors(_forward, _normal);
      _rollQuat.setFromAxisAngle(_forward, Math.random() * Math.PI * 2);
      d.mesh.quaternion.multiply(_rollQuat);
      d.mesh.visible = true;
      d.maxLife = 20;
      d.life = d.maxLife;
      d.active = true;
    }

    if (kind === 'concrete' || kind === 'wood' || kind === 'spark') {
      this.spawnSmokeCloud(pos, 1);
    }
  }

  public spawnBarrelSmoke(muzzlePos: Vec3): void {
    const p = this.smokes[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokes.length;
    p.mesh.position.set(muzzlePos.x, muzzlePos.y + 0.02, muzzlePos.z);
    p.startScale = 0.14;
    p.endScale = 0.62;
    p.baseOpacity = 0.34;
    p.mesh.scale.setScalar(p.startScale);
    p.mat.opacity = p.baseOpacity;
    p.vx = (Math.random() - 0.5) * 0.25;
    p.vy = 0.55 + Math.random() * 0.35;
    p.vz = (Math.random() - 0.5) * 0.25;
    p.drag = 2.2;
    p.rollZ = Math.random() * Math.PI * 2;
    p.rollSpeed = (Math.random() - 0.5) * 0.8;
    p.maxLife = 0.85;
    p.life = p.maxLife;
    p.active = true;
    p.mesh.visible = true;
  }

  public spawnCasing(pos: Vec3, rightDir: Vec3, weaponClass: WeaponClass = 'AR'): void {
    const idx = this.casingCursor;
    this.casingCursor = (this.casingCursor + 1) % this.casings.length;
    const p = this.casings[idx];
    p.x = pos.x;
    p.y = pos.y;
    p.z = pos.z;
    p.vx = rightDir.x * (2.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.6;
    p.vy = 1.6 + Math.random() * 1.0;
    p.vz = rightDir.z * (2.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.6;
    p.rx = 22;
    p.ry = 16;
    p.rotX = 0;
    p.rotY = 0;
    p.gravity = -15;
    p.maxLife = 1.2;
    p.life = p.maxLife;
    if (weaponClass === 'SG') {
      p.sx = 1.65;
      p.sy = 1.35;
      this.casingInst.setColorAt(idx, _color.setHex(0xff3b3b));
    } else if (weaponClass === 'SR') {
      p.sx = 1.15;
      p.sy = 1.62;
      this.casingInst.setColorAt(idx, _color.setHex(0xd4a94d));
    } else if (weaponClass === 'LMG') {
      p.sx = 1.2;
      p.sy = 1.3;
      this.casingInst.setColorAt(idx, _color.setHex(0xc89a3d));
    } else if (weaponClass === 'PISTOL' || weaponClass === 'SMG') {
      p.sx = 0.85;
      p.sy = 0.68;
      this.casingInst.setColorAt(idx, _color.setHex(0xd8b868));
    } else {
      p.sx = 1;
      p.sy = 1;
      this.casingInst.setColorAt(idx, _color.setHex(0xd1ab53));
    }
    if (this.casingInst.instanceColor) this.casingInst.instanceColor.needsUpdate = true;
    p.active = true;
    this.writeCasingMatrix(idx, p);
    this.casingDirty = true;
  }

  public spawnExplosion(pos: Vec3, radius = 4.5, allowDecal = false): void {
    this.spawnImpact(pos, { x: 0, y: 1, z: 0 }, 'spark', 20, allowDecal);
    this.spawnSmokeCloud(pos, Math.min(9, Math.round(radius * 1.6)));
  }

  public spawnSmokeCloud(pos: Vec3, count = 6): void {
    for (let i = 0; i < count; i++) {
      const p = this.smokes[this.smokeCursor];
      this.smokeCursor = (this.smokeCursor + 1) % this.smokes.length;
      p.mesh.position.set(
        pos.x + (Math.random() - 0.5) * 1.4,
        pos.y + 0.35 + Math.random() * 0.7,
        pos.z + (Math.random() - 0.5) * 1.4
      );
      const small = count <= 2;
      p.startScale = small ? 0.28 : 0.75 + Math.random() * 0.45;
      p.endScale = small ? 1.15 : 2.6 + Math.random() * 1.1;
      p.baseOpacity = small ? 0.36 : 0.48;
      p.mesh.scale.setScalar(p.startScale);
      p.mat.opacity = p.baseOpacity;
      p.vx = (Math.random() - 0.5) * 0.75;
      p.vy = 0.45 + Math.random() * 0.65;
      p.vz = (Math.random() - 0.5) * 0.75;
      p.drag = small ? 1.9 : 1.1;
      p.rollZ = Math.random() * Math.PI * 2;
      p.rollSpeed = (Math.random() - 0.5) * 0.55;
      p.maxLife = small ? 1.1 : 3.6 + Math.random() * 1.8;
      p.life = p.maxLife;
      p.active = true;
      p.mesh.visible = true;
    }
  }

  public update(dt: number, cameraPos?: THREE.Vector3): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life -= safeDt;
      if (t.life <= 0) {
        t.active = false;
        if (t.isEnemy) {
          this.tracerEnemyInst.setMatrixAt(i, _zeroMat4);
          this.tracerEnemyDirty = true;
        } else {
          this.tracerPlayerInst.setMatrixAt(i, _zeroMat4);
          this.tracerPlayerDirty = true;
        }
      } else {
        const taper = 0.4 + 0.6 * (t.life / t.maxLife);
        _pos.set(t.midX, t.midY, t.midZ);
        _scale.set(taper, t.len, taper);
        _mat4.compose(_pos, t.quat, _scale);
        if (t.isEnemy) {
          this.tracerEnemyInst.setMatrixAt(i, _mat4);
          this.tracerEnemyDirty = true;
        } else {
          this.tracerPlayerInst.setMatrixAt(i, _mat4);
          this.tracerPlayerDirty = true;
        }
      }
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      p.life -= safeDt;
      if (p.life <= 0) {
        p.active = false;
        this.sparkInst.setMatrixAt(i, _zeroMat4);
        this.sparkDirty = true;
        continue;
      }
      this.stepDynamicBody(p, safeDt, 0.025);
      this.writeSparkMatrix(this.sparkInst, i, p);
      this.sparkDirty = true;
    }

    for (let i = 0; i < this.chips.length; i++) {
      const p = this.chips[i];
      if (!p.active) continue;
      p.life -= safeDt;
      if (p.life <= 0) {
        p.active = false;
        this.chipInst.setMatrixAt(i, _zeroMat4);
        this.chipDirty = true;
        continue;
      }
      this.stepDynamicBody(p, safeDt, 0.025);
      this.writeSparkMatrix(this.chipInst, i, p);
      this.chipDirty = true;
    }

    for (let i = 0; i < this.casings.length; i++) {
      const p = this.casings[i];
      if (!p.active) continue;
      p.life -= safeDt;
      if (p.life <= 0) {
        p.active = false;
        this.casingInst.setMatrixAt(i, _zeroMat4);
        this.casingDirty = true;
        continue;
      }
      this.stepDynamicBody(p, safeDt, 0.015);
      this.writeCasingMatrix(i, p);
      this.casingDirty = true;
    }

    const smokeDrag = (drag: number) => Math.exp(-drag * safeDt);
    for (let i = 0; i < this.smokes.length; i++) {
      const p = this.smokes[i];
      if (!p.active) continue;
      p.life -= safeDt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const d = smokeDrag(p.drag);
      p.vx *= d;
      p.vy *= d;
      p.vz *= d;
      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.y += p.vy * safeDt;
      p.mesh.position.z += p.vz * safeDt;

      const u = 1 - p.life / p.maxLife;
      const s = p.startScale + (p.endScale - p.startScale) * Math.sqrt(u);
      p.mesh.scale.setScalar(s);
      // Smooth fade-in on first 10% and fade-out over the tail
      const fadeIn = Math.min(1, u / 0.1);
      const fadeOut = Math.max(0, 1 - Math.max(0, (u - 0.35) / 0.65));
      p.mat.opacity = p.baseOpacity * fadeIn * fadeOut;

      p.rollZ += p.rollSpeed * safeDt;
      if (cameraPos) {
        p.mesh.lookAt(cameraPos);
        _rollQuat.setFromAxisAngle(_forward, p.rollZ);
        p.mesh.quaternion.multiply(_rollQuat);
      }
    }

    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i];
      if (!d.active) continue;
      d.life -= safeDt;
      if (d.life <= 0) {
        d.active = false;
        d.mesh.visible = false;
      }
    }

    if (this.tracerPlayerDirty) {
      this.tracerPlayerInst.instanceMatrix.needsUpdate = true;
      this.tracerPlayerDirty = false;
    }
    if (this.tracerEnemyDirty) {
      this.tracerEnemyInst.instanceMatrix.needsUpdate = true;
      this.tracerEnemyDirty = false;
    }
    if (this.sparkDirty) {
      this.sparkInst.instanceMatrix.needsUpdate = true;
      this.sparkDirty = false;
    }
    if (this.chipDirty) {
      this.chipInst.instanceMatrix.needsUpdate = true;
      this.chipDirty = false;
    }
    if (this.casingDirty) {
      this.casingInst.instanceMatrix.needsUpdate = true;
      this.casingDirty = false;
    }
  }

  private stepDynamicBody(
    p: { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rotX: number; rotY: number; gravity: number },
    dt: number,
    minClearance: number
  ): void {
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    const floorY = (this.floorLookup ? this.floorLookup(p.x, p.z, p.y) : 0) + minClearance;
    if (p.y < floorY) {
      p.y = floorY;
      p.vy = Math.abs(p.vy) * 0.34;
      p.vx *= 0.62;
      p.vz *= 0.62;
      p.rx *= 0.72;
      p.ry *= 0.72;
    }
    p.rotX += p.rx * dt;
    p.rotY += p.ry * dt;
  }

  private writeSparkMatrix(inst: THREE.InstancedMesh, idx: number, p: SparkSlot): void {
    const fade = Math.max(0.15, p.life / p.maxLife);
    _pos.set(p.x, p.y, p.z);
    _euler.set(p.rotX, p.rotY, 0);
    _quat.setFromEuler(_euler);
    _scale.setScalar(p.scale * (0.45 + 0.55 * fade));
    _mat4.compose(_pos, _quat, _scale);
    inst.setMatrixAt(idx, _mat4);
  }

  private writeCasingMatrix(idx: number, p: CasingSlot): void {
    _pos.set(p.x, p.y, p.z);
    _euler.set(p.rotX, p.rotY, 0);
    _quat.setFromEuler(_euler);
    _scale.set(p.sx, p.sy, p.sx);
    _mat4.compose(_pos, _quat, _scale);
    this.casingInst.setMatrixAt(idx, _mat4);
  }

  public clear(): void {
    for (let i = 0; i < this.tracers.length; i++) {
      this.tracers[i].active = false;
      this.tracerPlayerInst.setMatrixAt(i, _zeroMat4);
      this.tracerEnemyInst.setMatrixAt(i, _zeroMat4);
    }
    this.tracerPlayerInst.instanceMatrix.needsUpdate = true;
    this.tracerEnemyInst.instanceMatrix.needsUpdate = true;
    this.tracerPlayerDirty = false;
    this.tracerEnemyDirty = false;

    for (let i = 0; i < this.sparks.length; i++) {
      this.sparks[i].active = false;
      this.sparkInst.setMatrixAt(i, _zeroMat4);
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;
    this.sparkDirty = false;

    for (let i = 0; i < this.chips.length; i++) {
      this.chips[i].active = false;
      this.chipInst.setMatrixAt(i, _zeroMat4);
    }
    this.chipInst.instanceMatrix.needsUpdate = true;
    this.chipDirty = false;

    for (let i = 0; i < this.casings.length; i++) {
      this.casings[i].active = false;
      this.casingInst.setMatrixAt(i, _zeroMat4);
    }
    this.casingInst.instanceMatrix.needsUpdate = true;
    this.casingDirty = false;

    for (const s of this.smokes) {
      s.active = false;
      s.mesh.visible = false;
    }
    for (const d of this.decals) {
      d.active = false;
      d.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.tracerPlayerInst.dispose();
    this.tracerEnemyInst.dispose();
    this.sparkInst.dispose();
    this.chipInst.dispose();
    this.casingInst.dispose();

    this.tracerGeo.dispose();
    this.sparkGeo.dispose();
    this.casingGeo.dispose();
    this.smokeGeo.dispose();
    this.decalGeo.dispose();
    this.glassCrackTex?.dispose();
    this.glassCrackTex = null;

    this.matTracerPlayer.dispose();
    this.matTracerEnemy.dispose();
    this.matSpark.dispose();
    this.matChip.dispose();
    this.matBrass.dispose();
    this.matDecal.dispose();
    this.matGlassCrack.dispose();
    for (const s of this.smokes) {
      s.mat.dispose();
    }

    this.tracers = [];
    this.sparks = [];
    this.chips = [];
    this.casings = [];
    this.smokes = [];
    this.decals = [];
    this.floorLookup = null;

    this.group.parent?.remove(this.group);
  }
}
