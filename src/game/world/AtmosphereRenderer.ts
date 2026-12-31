import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Procedural 3D branching lightning bolt renderer driven by AtmosphereSystem boltSeed.
 * Pools a single LineSegments mesh to avoid per-flash allocations or shader stalls.
 */
export class AtmosphereRenderer {
  private boltGroup = new THREE.Group();
  private boltLine: THREE.LineSegments;
  private boltMat: THREE.LineBasicMaterial;
  private lastSeed = -1;
  private positions: Float32Array;
  private readonly maxVertices = 64;

  constructor(scene: THREE.Scene) {
    this.boltGroup.name = 'static_surge_lightning_bolt';
    this.positions = new Float32Array(this.maxVertices * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setDrawRange(0, 0);
    this.boltMat = new THREE.LineBasicMaterial({
      color: 0xe6f6ff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.boltLine = new THREE.LineSegments(geo, this.boltMat);
    this.boltLine.frustumCulled = false;
    this.boltGroup.add(this.boltLine);
    scene.add(this.boltGroup);
  }

  public update(
    lightningFlash: number,
    boltSeed: number,
    mapCenterX: number,
    mapCenterZ: number
  ): void {
    const visible = lightningFlash > 0.08;
    this.boltGroup.visible = visible;
    if (!visible) {
      this.boltMat.opacity = 0;
      return;
    }

    if (boltSeed !== this.lastSeed) {
      this.lastSeed = boltSeed;
      this.rebuildBolt(boltSeed, mapCenterX, mapCenterZ);
    }

    this.boltMat.opacity = Math.min(1, lightningFlash * 1.15);
  }

  private rebuildBolt(seed: number, centerX: number, centerZ: number): void {
    const rand = mulberry32(seed);
    let writeIdx = 0;
    const pushSeg = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      if (writeIdx + 2 > this.maxVertices) return;
      const o = writeIdx * 3;
      this.positions[o] = x0;
      this.positions[o + 1] = y0;
      this.positions[o + 2] = z0;
      this.positions[o + 3] = x1;
      this.positions[o + 4] = y1;
      this.positions[o + 5] = z1;
      writeIdx += 2;
    };

    const angle = rand() * Math.PI * 2;
    const dist = 55 + rand() * 35;
    let cx = centerX + Math.cos(angle) * dist;
    let cy = 62;
    let cz = centerZ + Math.sin(angle) * dist;
    const segs = 10;

    for (let i = 0; i < segs; i++) {
      const nx = cx + (rand() - 0.5) * 6.5;
      const ny = cy - (5.2 + rand() * 2.2);
      const nz = cz + (rand() - 0.5) * 6.5;
      pushSeg(cx, cy, cz, nx, ny, nz);

      if (i >= 2 && i <= 7 && rand() > 0.45) {
        let bx = nx;
        let by = ny;
        let bz = nz;
        const bSegs = 2 + Math.floor(rand() * 2);
        for (let b = 0; b < bSegs; b++) {
          const bnx = bx + (rand() - 0.5) * 8.5;
          const bny = by - (3.8 + rand() * 2.4);
          const bnz = bz + (rand() - 0.5) * 8.5;
          pushSeg(bx, by, bz, bnx, bny, bnz);
          bx = bnx;
          by = bny;
          bz = bnz;
        }
      }

      cx = nx;
      cy = ny;
      cz = nz;
    }

    const posAttr = this.boltLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.boltLine.geometry.setDrawRange(0, writeIdx);
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.boltGroup);
    this.boltLine.geometry.dispose();
    this.boltMat.dispose();
  }
}

/**
 * Pure helper computing gentle wind-driven sway angle for hanging props/cables.
 */
export function computeWindSwayAngle(
  timeSec: number,
  windStrength: number,
  phaseOffset: number
): number {
  const amp = 0.025 + Math.max(0, Math.min(1, windStrength)) * 0.09;
  return Math.sin(timeSec * (1.8 + windStrength * 2.6) + phaseOffset) * amp;
}
