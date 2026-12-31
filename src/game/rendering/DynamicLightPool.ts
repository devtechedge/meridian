import * as THREE from 'three';

interface ActiveLightPulse {
  light: THREE.PointLight;
  life: number;
  maxLife: number;
  peakIntensity: number;
}

/**
 * Pooled dynamic point-light manager keeping exactly N pre-allocated lights
 * in the scene graph so muzzle flashes, explosions, welding arcs, and burning
 * barrels illuminate surroundings with zero runtime shader recompilation stutter.
 */
export class DynamicLightPool {
  private pool: ActiveLightPulse[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene, count = 6, disableOnSoftware = false) {
    const alloc = disableOnSoftware ? 2 : Math.max(1, Math.min(8, count));
    for (let i = 0; i < alloc; i++) {
      const light = new THREE.PointLight(0xffcf88, 0, 12, 2);
      light.castShadow = false;
      scene.add(light);
      this.pool.push({ light, life: 0, maxLife: 0.1, peakIntensity: 0 });
    }
  }

  public spawnPulse(
    pos: { x: number; y: number; z: number },
    colorHex: number,
    intensity: number,
    distance: number,
    durationSec: number
  ): void {
    if (this.pool.length === 0) return;
    // Prefer an expired slot; otherwise round-robin recycle oldest slot
    let slot = this.pool.find((p) => p.life <= 0);
    if (!slot) {
      slot = this.pool[this.cursor % this.pool.length];
      this.cursor++;
    }
    slot.light.position.set(pos.x, pos.y, pos.z);
    slot.light.color.setHex(colorHex);
    slot.light.distance = distance;
    slot.light.intensity = intensity;
    slot.peakIntensity = intensity;
    slot.maxLife = Math.max(0.04, durationSec);
    slot.life = slot.maxLife;
  }

  public step(dt: number): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (p.life <= 0) continue;
      p.life = Math.max(0, p.life - dt);
      const t = p.life / p.maxLife;
      p.light.intensity = p.peakIntensity * t * t;
    }
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].life = 0;
      this.pool[i].light.intensity = 0;
    }
  }

  public dispose(scene: THREE.Scene): void {
    for (let i = 0; i < this.pool.length; i++) {
      scene.remove(this.pool[i].light);
    }
    this.pool = [];
  }
}
