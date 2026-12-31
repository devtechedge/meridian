import * as THREE from 'three';
import { ReticleShape } from '../types';

/**
 * Generates a procedural custom reticle texture for 3D optic lenses.
 */
export function createCustomReticleCanvas(
  shape: ReticleShape = 'dot',
  colorHex = '#ff4b4b',
  size = 128
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const mid = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const safeColor = /^#[0-9a-fA-F]{6}$/.test(colorHex) ? colorHex : '#ff4b4b';
  ctx.strokeStyle = safeColor;
  ctx.fillStyle = safeColor;
  ctx.shadowColor = safeColor;
  ctx.shadowBlur = 10;
  ctx.lineWidth = Math.max(2, size * 0.032);
  ctx.lineCap = 'round';

  if (shape === 'dot') {
    ctx.beginPath();
    ctx.arc(mid, mid, size * 0.055, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'circle_dot') {
    ctx.beginPath();
    ctx.arc(mid, mid, size * 0.24, 0, Math.PI * 2);
    ctx.stroke();
    // 4 subtle tick marks
    const ticks = [
      [mid, mid - size * 0.24, mid, mid - size * 0.34],
      [mid, mid + size * 0.24, mid, mid + size * 0.34],
      [mid - size * 0.24, mid, mid - size * 0.34, mid],
      [mid + size * 0.24, mid, mid + size * 0.34, mid],
    ];
    for (const [x1, y1, x2, y2] of ticks) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(mid, mid, size * 0.04, 0, Math.PI * 2);
    ctx.fill();
  } else if (shape === 'chevron') {
    ctx.beginPath();
    ctx.moveTo(mid - size * 0.16, mid + size * 0.12);
    ctx.lineTo(mid, mid - size * 0.06);
    ctx.lineTo(mid + size * 0.16, mid + size * 0.12);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.5, size * 0.018);
    ctx.beginPath();
    ctx.moveTo(mid, mid + size * 0.1);
    ctx.lineTo(mid, mid + size * 0.32);
    ctx.stroke();
  } else {
    // cross
    const gap = size * 0.07;
    const len = size * 0.28;
    ctx.beginPath();
    ctx.moveTo(mid - len, mid);
    ctx.lineTo(mid - gap, mid);
    ctx.moveTo(mid + gap, mid);
    ctx.lineTo(mid + len, mid);
    ctx.moveTo(mid, mid - len);
    ctx.lineTo(mid, mid - gap);
    ctx.moveTo(mid, mid + gap);
    ctx.lineTo(mid, mid + len);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mid, mid, size * 0.025, 0, Math.PI * 2);
    ctx.fill();
  }

  return c;
}

/**
 * Generates a procedural weapon edge-wear & scratch overlay alpha map
 * scaled by normalized wear (0 = Factory New, 1 = Battle-Scarred).
 */
export function createWeaponWearCanvas(wear = 0, size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const w = Math.max(0, Math.min(1, wear));

  // Base dark gray (almost no exposed metal at wear=0)
  const baseVal = Math.round(w * 28);
  ctx.fillStyle = `rgb(${baseVal},${baseVal},${baseVal})`;
  ctx.fillRect(0, 0, size, size);

  if (w <= 0.03) return c;

  // Deterministic pseudo-random scratches & edge chipping
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  // Edge scuffing bands
  const edgeAlpha = Math.min(0.95, w * 0.9);
  ctx.fillStyle = `rgba(215, 222, 232, ${edgeAlpha * 0.55})`;
  for (let i = 0; i < Math.floor(40 + w * 140); i++) {
    const onX = rand() < 0.5;
    const x = onX ? (rand() < 0.5 ? rand() * 14 : size - rand() * 14) : rand() * size;
    const y = onX ? rand() * size : (rand() < 0.5 ? rand() * 14 : size - rand() * 14);
    const rw = 2 + rand() * (6 + w * 10);
    const rh = 1 + rand() * 4;
    ctx.fillRect(x, y, rw, rh);
  }

  // Fine brushed scratches
  ctx.strokeStyle = `rgba(235, 240, 248, ${edgeAlpha * 0.7})`;
  const scratchCount = Math.floor(20 + w * 130);
  for (let i = 0; i < scratchCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * (24 + w * 32);
    const ang = (rand() - 0.5) * 0.45;
    ctx.lineWidth = 0.7 + rand() * 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  return c;
}

/**
 * Generates a progressive cracked glass canvas texture for 4 stages (0 intact .. 3 shattered).
 */
export function createGlassCrackTexture(stage: 0 | 1 | 2 | 3, size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  if (stage === 0) {
    // Subtle clean pane tint with edge reflection
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, 'rgba(186, 230, 253, 0.24)');
    g.addColorStop(0.5, 'rgba(224, 242, 254, 0.14)');
    g.addColorStop(1, 'rgba(125, 211, 252, 0.26)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Frosted cracked tint
  ctx.fillStyle = stage === 1 ? 'rgba(200, 235, 255, 0.30)' : 'rgba(220, 242, 255, 0.44)';
  ctx.fillRect(0, 0, size, size);

  const mid = size * 0.5;
  const rays = stage === 1 ? 8 : stage === 2 ? 18 : 26;
  ctx.strokeStyle = stage === 1 ? 'rgba(240, 249, 255, 0.72)' : 'rgba(255, 255, 255, 0.92)';

  for (let i = 0; i < rays; i++) {
    const ang = (i / rays) * Math.PI * 2 + (i % 3) * 0.12;
    const maxR = stage === 1 ? size * 0.28 : size * 0.62;
    ctx.lineWidth = i % 3 === 0 ? 2.1 : 1.1;
    ctx.beginPath();
    ctx.moveTo(mid, mid);
    const jx = mid + Math.cos(ang + 0.08) * maxR * 0.45;
    const jy = mid + Math.sin(ang + 0.08) * maxR * 0.45;
    ctx.lineTo(jx, jy);
    ctx.lineTo(mid + Math.cos(ang) * maxR, mid + Math.sin(ang) * maxR);
    ctx.stroke();
  }

  // Concentric spiderweb rings on stage 2+
  if (stage >= 2) {
    for (const rFrac of [0.14, 0.26, 0.4]) {
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i <= rays; i++) {
        const ang = (i / rays) * Math.PI * 2;
        const r = size * rFrac * (0.9 + ((i * 7) % 5) * 0.04);
        const px = mid + Math.cos(ang) * r;
        const py = mid + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Impact puncture core
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(mid, mid, stage === 1 ? 5 : 9, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an emissive weapon barrel heat tint RGB from normalized glow (0..1).
 */
export function computeBarrelGlowColor(glow: number, out: THREE.Color): void {
  const g = Math.max(0, Math.min(1, glow));
  // Smooth ramp: dark charcoal -> cherry red -> hot orange -> amber-yellow
  if (g < 0.45) {
    const t = g / 0.45;
    out.setRGB(t * 0.85, t * 0.14, t * 0.03);
  } else {
    const t = (g - 0.45) / 0.55;
    out.setRGB(0.85 + t * 0.15, 0.14 + t * 0.58, 0.03 + t * 0.14);
  }
}
