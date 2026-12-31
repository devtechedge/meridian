import * as THREE from 'three';
import { CAMOS } from '../data/weapons';
import { CamoId, MaterialSurface, ReticleShape } from '../types';
import {
  createCustomReticleCanvas,
  createGlassCrackTexture,
  createWeaponWearCanvas,
} from './SurfaceWearAndReticles';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hash2d(ix: number, iy: number, seed: number): number {
  let n = ix * 374761393 + iy * 668265263 + seed * 2147483647;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const px0 = ((x0 % period) + period) % period;
  const px1 = (px0 + 1) % period;
  const py0 = ((y0 % period) + period) % period;
  const py1 = (py0 + 1) % period;
  const a = hash2d(px0, py0, seed);
  const b = hash2d(px1, py0, seed);
  const c = hash2d(px0, py1, seed);
  const d = hash2d(px1, py1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += smoothNoise(u * freq, v * freq, freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return [c, ctx];
}

/**
 * Fast tileable tangent-space normal map builder using a flat Uint8Array height buffer,
 * precomputed wrapped row/column neighbor indices, and Math.sqrt normalization.
 */
function buildNormalFromHeight(heightCanvas: HTMLCanvasElement, strength = 2.5): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const heights = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < heights.length; i++, p += 4) {
    heights[i] = src[p];
  }
  return buildNormalFromBuffer(heights, w, h, strength);
}

function buildNormalFromBuffer(
  heights: Uint8Array,
  w: number,
  h: number,
  strength = 2.5
): HTMLCanvasElement {
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true })!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const inv255 = 1 / 255;
  const s = strength * inv255;

  const xPrev = new Int32Array(w);
  const xNext = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    xPrev[x] = x === 0 ? w - 1 : x - 1;
    xNext[x] = x === w - 1 ? 0 : x + 1;
  }

  for (let y = 0; y < h; y++) {
    const rPrev = (y === 0 ? h - 1 : y - 1) * w;
    const rCurr = y * w;
    const rNext = (y === h - 1 ? 0 : y + 1) * w;

    for (let x = 0; x < w; x++) {
      const xp = xPrev[x];
      const xn = xNext[x];

      const tl = heights[rPrev + xp];
      const t = heights[rPrev + x];
      const tr = heights[rPrev + xn];
      const l = heights[rCurr + xp];
      const r = heights[rCurr + xn];
      const bl = heights[rNext + xp];
      const b = heights[rNext + x];
      const br = heights[rNext + xn];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * s;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * s;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1.0);

      const idx = (rCurr + x) * 4;
      dst[idx] = ((-dx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 1] = ((-dy * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 2] = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

/**
 * Lightweight crevice ambient-occlusion map derived from heightfield curvature.
 * Darkens recessed joints, corrugation troughs, and brick mortar without shadow cost.
 */
function buildAoFromHeight(heightCanvas: HTMLCanvasElement, strength = 0.72): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true })!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;
  const rad = 3;

  for (let y = 0; y < h; y++) {
    const rCurr = y * w;
    const rUp = (y >= rad ? y - rad : y + h - rad) * w;
    const rDn = (y + rad < h ? y + rad : y + rad - h) * w;
    for (let x = 0; x < w; x++) {
      const xl = x >= rad ? x - rad : x + w - rad;
      const xr = x + rad < w ? x + rad : x + rad - w;
      const c = src[(rCurr + x) * 4];
      const avg =
        (src[(rCurr + xl) * 4] +
          src[(rCurr + xr) * 4] +
          src[(rUp + x) * 4] +
          src[(rDn + x) * 4]) *
        0.25;
      const cavity = Math.max(0, avg - c) / 255;
      const ao = Math.max(78, Math.min(255, ((1 - cavity * strength * 1.9) * 255 + 0.5) | 0));
      const idx = (rCurr + x) * 4;
      dst[idx] = ao;
      dst[idx + 1] = ao;
      dst[idx + 2] = ao;
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export class TextureFactory {
  private materialCache = new Map<MaterialSurface, THREE.MeshStandardMaterial>();
  private floorMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private camoCache = new Map<CamoId, THREE.MeshStandardMaterial>();
  private fabricCache = new Map<string, THREE.MeshStandardMaterial>();
  private extraMatCache = new Map<string, THREE.Material>();
  private sharedMaterialSet = new Set<THREE.Material>();
  private texturesToDispose: THREE.Texture[] = [];
  private materialsToDispose: THREE.Material[] = [];
  private maxAnisotropy = 1;
  private contactShadowMat: THREE.MeshBasicMaterial | null = null;
  private waterNormalTex: THREE.CanvasTexture | null = null;
  private watchDialTex: THREE.CanvasTexture | null = null;
  private muzzleFlashTex: THREE.CanvasTexture | null = null;
  private bulletHoleTex: THREE.CanvasTexture | null = null;
  private smokePuffTex: THREE.CanvasTexture | null = null;
  private softParticleTex: THREE.CanvasTexture | null = null;
  public skyUniforms: { uTime: { value: number } } | null = null;
  public waterUniforms: { uTime: { value: number }; uSunDir: { value: THREE.Vector3 } } | null = null;
  public puddleUniforms: { uTime: { value: number }; uSunDir: { value: THREE.Vector3 }; uStormBlend: { value: number } } | null = null;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
  }

  private trackSharedMaterial<T extends THREE.Material>(mat: T): T {
    this.sharedMaterialSet.add(mat);
    return mat;
  }

  private registerExtraMaterial<T extends THREE.Material>(key: string, mat: T): T {
    this.extraMatCache.set(key, mat);
    this.materialsToDispose.push(mat);
    return this.trackSharedMaterial(mat);
  }

  private wrapTex(canvas: HTMLCanvasElement, isColor: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = this.maxAnisotropy;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    this.texturesToDispose.push(tex);
    return tex;
  }

  /**
   * Generates a physically rich sky/horizon/ground reflection environment for PMREMGenerator
   * so metallic weapons, scopes, visors, and damp concrete reflect a realistic world.
   */
  public createSkyEnvironmentScene(
    topHex = '#1a3652',
    horizonHex = '#b5c2cc',
    sunHex = '#ffdfb0',
    groundHex = '#1b2028'
  ): THREE.Scene {
    const envScene = new THREE.Scene();

    // Surrounding atmospheric gradient sphere
    const [c, ctx] = makeCanvas(256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, topHex);
    g.addColorStop(0.42, '#5c7890');
    g.addColorStop(0.5, horizonHex);
    g.addColorStop(0.54, '#2f353d');
    g.addColorStop(1, groundHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(20, 24, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })
    );
    envScene.add(sphere);

    // Bright solar softbox disc for sharp metallic specular highlights
    const sunPanel = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 12, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(sunHex).multiplyScalar(3.2) })
    );
    sunPanel.position.set(10, 9, 8);
    envScene.add(sunPanel);

    // Secondary cool sky bounce softbox opposite the sun
    const coolPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0x93c5fd).multiplyScalar(1.3), side: THREE.DoubleSide })
    );
    coolPanel.position.set(-12, 7, -6);
    coolPanel.lookAt(0, 0, 0);
    envScene.add(coolPanel);

    // Overhead cloud strip
    const topStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdde8f2).multiplyScalar(1.1), side: THREE.DoubleSide })
    );
    topStrip.position.set(0, 14, 0);
    topStrip.rotation.x = Math.PI / 2;
    envScene.add(topStrip);

    // Warm industrial ground bounce ring
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(18, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(groundHex) })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -4;
    envScene.add(ground);

    return envScene;
  }

  /**
   * Studio armorer environment for Gunsmith 3D weapon preview with crisp softbox reflections.
   */
  public createStudioEnvironmentScene(): THREE.Scene {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x101620);

    const makeBox = (w: number, h: number, color: number, intensity: number, pos: [number, number, number]) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).multiplyScalar(intensity),
          side: THREE.DoubleSide,
        })
      );
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    };

    makeBox(10, 3.2, 0xfff0d8, 3.2, [6, 5, 5]);   // warm key strip
    makeBox(12, 2.2, 0x99d9f2, 2.2, [-6, 4, -5]); // cool cyan rim strip
    makeBox(14, 2.5, 0xe2e8f0, 2.4, [0, 9, 0]);   // overhead softbox
    makeBox(8, 2.0, 0xf59e0b, 1.4, [5, -1, -6]);  // subtle warm amber back kick
    return envScene;
  }

  /**
   * Woven ballistic nylon / Cordura fabric PBR material for operator rigs & viewmodel sleeves.
   */
  public getFabricMaterial(hexColor: number, roughness = 0.86, metalness = 0.08): THREE.MeshStandardMaterial {
    const key = `${hexColor}_${roughness}_${metalness}`;
    const cached = this.fabricCache.get(key);
    if (cached) return cached;

    const S = 128;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const base = new THREE.Color(hexColor);
    const r0 = Math.round(base.r * 255);
    const g0 = Math.round(base.g * 255);
    const b0 = Math.round(base.b * 255);
    const img = ctx.createImageData(S, S);
    const himg = hctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        // Cross-hatch ripstop ballistic weave
        const rip = (x % 16 === 0 || y % 16 === 0) ? 1.15 : 1.0;
        const micro = ((x + y) % 2 === 0 ? 0.94 : 1.06) * rip;
        const grain = 0.9 + hash2d(x, y, 71) * 0.16;
        const mult = micro * grain;
        const idx = (y * S + x) * 4;
        img.data[idx] = Math.min(255, Math.round(r0 * mult));
        img.data[idx + 1] = Math.min(255, Math.round(g0 * mult));
        img.data[idx + 2] = Math.min(255, Math.round(b0 * mult));
        img.data[idx + 3] = 255;

        const hv = Math.min(255, Math.max(0, Math.round((micro - 0.85) * 320 + hash2d(x, y, 91) * 40)));
        himg.data[idx] = hv;
        himg.data[idx + 1] = hv;
        himg.data[idx + 2] = hv;
        himg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    hctx.putImageData(himg, 0, 0);
    const norm = buildNormalFromHeight(h, 1.8);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true, 3, 3),
      normalMap: this.wrapTex(norm, false, 3, 3),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness,
      metalness,
    });
    this.fabricCache.set(key, mat);
    this.materialsToDispose.push(mat);
    return this.trackSharedMaterial(mat);
  }

  public getSurfaceMaterial(surface: MaterialSurface): THREE.MeshStandardMaterial {
    const cached = this.materialCache.get(surface);
    if (cached) return cached;

    let mat: THREE.MeshStandardMaterial;
    switch (surface) {
      case 'concrete':
        mat = this.buildConcreteMaterial();
        break;
      case 'asphalt':
        mat = this.buildAsphaltMaterial();
        break;
      case 'metal':
        mat = this.buildMetalMaterial();
        break;
      case 'container_amber':
      case 'container_teal':
      case 'container_slate':
        mat = this.buildContainerMaterial(surface);
        break;
      case 'caution':
        mat = this.buildCautionMaterial();
        break;
      case 'tile':
        mat = this.buildTileMaterial();
        break;
      case 'wood':
        mat = this.buildWoodMaterial();
        break;
      case 'glass':
        mat = this.buildGlassMaterial();
        break;
      case 'conduit':
        mat = this.buildConduitMaterial();
        break;
      case 'brick':
        mat = this.buildBrickMaterial();
        break;
      case 'drywall':
        mat = (this.getSurfaceMaterial('concrete') as THREE.MeshStandardMaterial).clone();
        mat.color.set('#c6c3bb');
        mat.roughness = 0.94;
        mat.metalness = 0.02;
        break;
      case 'sheet_metal':
        mat = (this.getSurfaceMaterial('metal') as THREE.MeshStandardMaterial).clone();
        mat.color.set('#8f99a3');
        mat.roughness = 0.42;
        mat.metalness = 0.78;
        break;
      case 'armored_steel':
        mat = (this.getSurfaceMaterial('metal') as THREE.MeshStandardMaterial).clone();
        mat.color.set('#3f4852');
        mat.roughness = 0.36;
        mat.metalness = 0.88;
        break;
    }

    this.materialCache.set(surface, mat);
    return this.trackSharedMaterial(mat);
  }

  private buildConcreteMaterial(): THREE.MeshStandardMaterial {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const [rm, rmctx] = makeCanvas(S);
    const cImg = ctx.createImageData(S, S);
    const hImg = hctx.createImageData(S, S);
    const rImg = rmctx.createImageData(S, S);

    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const macro = fbmTileable(u, v, 4, 4, 101);
        const micro = fbmTileable(u, v, 16, 2, 137);
        const puddleNoise = fbmTileable(u, v, 3, 3, 211);
        const isDamp = Math.max(0, Math.min(1, (puddleNoise - 0.6) * 5.2));
        const stain = Math.max(0, fbmTileable(u, v, 6, 3, 307) - 0.58) * 1.4;
        const grit = (hash2d(x, y, 17) - 0.5) * 0.08;

        let lum = 0.45 + (macro - 0.5) * 0.22 + (micro - 0.5) * 0.1 + grit;
        lum *= 1 - isDamp * 0.34 - stain * 0.26;
        const r = Math.min(255, Math.max(0, ((lum + stain * 0.035) * 255 + 0.5) | 0));
        const g = Math.min(255, Math.max(0, ((lum + 0.008) * 255 + 0.5) | 0));
        const b = Math.min(255, Math.max(0, ((lum + 0.016 + isDamp * 0.02) * 255 + 0.5) | 0));
        const hVal = isDamp > 0.5 ? 114 : ((macro * 0.45 + micro * 0.55 + grit) * 228 + 0.5) | 0;
        const rv = Math.min(255, Math.max(14, ((0.92 - isDamp * 0.86 + (micro - 0.5) * 0.09) * 255 + 0.5) | 0));

        const idx = (y * S + x) * 4;
        cImg.data[idx] = r;
        cImg.data[idx + 1] = g;
        cImg.data[idx + 2] = b;
        cImg.data[idx + 3] = 255;

        hImg.data[idx] = hVal;
        hImg.data[idx + 1] = hVal;
        hImg.data[idx + 2] = hVal;
        hImg.data[idx + 3] = 255;

        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(cImg, 0, 0);
    hctx.putImageData(hImg, 0, 0);
    rmctx.putImageData(rImg, 0, 0);

    ctx.strokeStyle = 'rgba(34,37,42,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, S - 2, S - 2);
    ctx.beginPath();
    ctx.moveTo(0, S / 2);
    ctx.lineTo(S, S / 2);
    ctx.moveTo(S / 2, 0);
    ctx.lineTo(S / 2, S);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(20,23,28,0.12)';
    ctx.lineWidth = 10;
    ctx.strokeRect(4, 4, S - 8, S - 8);
    ctx.fillStyle = 'rgba(18,20,24,0.06)';
    ctx.fillRect(0, 96, S, 36);
    ctx.fillRect(0, 340, S, 34);

    hctx.strokeStyle = '#3c3c3c';
    hctx.lineWidth = 6;
    hctx.strokeRect(2, 2, S - 4, S - 4);
    hctx.beginPath();
    hctx.moveTo(0, S / 2);
    hctx.lineTo(S, S / 2);
    hctx.moveTo(S / 2, 0);
    hctx.lineTo(S / 2, S);
    hctx.stroke();

    const rand = seededRand(113);
    for (let i = 0; i < 6; i++) {
      const sx = rand() * S;
      const sy = rand() * S;
      ctx.strokeStyle = 'rgba(30,32,36,0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * 90, sy + (rand() - 0.5) * 90);
      ctx.stroke();
    }

    const norm = buildNormalFromHeight(h, 2.8);
    const ao = buildAoFromHeight(h, 0.72);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.wrapTex(rm, false),
      aoMap: this.wrapTex(ao, false),
      aoMapIntensity: 0.65,
      roughness: 1.0,
      metalness: 0.08,
    });
  }

  private buildAsphaltMaterial(): THREE.MeshStandardMaterial {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const [rm, rmctx] = makeCanvas(S);
    const cImg = ctx.createImageData(S, S);
    const hImg = hctx.createImageData(S, S);
    const rImg = rmctx.createImageData(S, S);

    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const macro = fbmTileable(u, v, 4, 3, 202);
        const wet = Math.max(0, Math.min(1, (fbmTileable(u, v, 3, 3, 241) - 0.58) * 5.0));
        const spec = hash2d(x, y, 223);
        const grain = (spec - 0.5) * 0.14;
        const lum = (0.19 + (macro - 0.5) * 0.07 + grain) * (1 - wet * 0.3);
        const idx = (y * S + x) * 4;
        cImg.data[idx] = Math.min(255, Math.max(0, (lum * 255 + 0.5) | 0));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, ((lum + 0.006) * 255 + 0.5) | 0));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, ((lum + 0.014) * 255 + 0.5) | 0));
        cImg.data[idx + 3] = 255;

        const hv = wet > 0.6 ? 120 : (110 + grain * 260 + 0.5) | 0;
        hImg.data[idx] = hv;
        hImg.data[idx + 1] = hv;
        hImg.data[idx + 2] = hv;
        hImg.data[idx + 3] = 255;

        const rv = Math.min(255, Math.max(24, ((0.88 - wet * 0.68) * 255 + 0.5) | 0));
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(cImg, 0, 0);
    hctx.putImageData(hImg, 0, 0);
    rmctx.putImageData(rImg, 0, 0);

    ctx.fillStyle = 'rgba(218,176,88,0.16)';
    ctx.fillRect(0, S / 2 - 12, S, 24);
    const norm = buildNormalFromHeight(h, 2.4);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: this.wrapTex(rm, false),
      roughness: 1.0,
      metalness: 0.12,
    });
  }

  private buildMetalMaterial(): THREE.MeshStandardMaterial {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const [rm, rmctx] = makeCanvas(S);
    const r = seededRand(303);

    ctx.fillStyle = '#47515c';
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#808080';
    hctx.fillRect(0, 0, S, S);
    rmctx.fillStyle = '#707070';
    rmctx.fillRect(0, 0, S, S);

    for (let y = 0; y < S; y += 2) {
      const alpha = 0.025 + r() * 0.065;
      ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
      ctx.fillRect(0, y, S, 1.5);
      const rv = 70 + Math.floor(r() * 55);
      rmctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rmctx.fillRect(0, y, S, 2);
    }

    hctx.fillStyle = '#b4b4b4';
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let y = 16; y < S; y += 32) {
      for (let x = 16; x < S; x += 32) {
        hctx.save();
        hctx.translate(x, y);
        hctx.rotate(((x + y) / 32) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4);
        hctx.fillRect(-7, -2, 14, 4);
        hctx.restore();
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(((x + y) / 32) % 2 === 0 ? Math.PI / 4 : -Math.PI / 4);
        ctx.fillRect(-7, -2, 14, 4);
        ctx.restore();
      }
    }

    ctx.strokeStyle = 'rgba(14,18,24,0.82)';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, S - 8, S / 2 - 8);
    ctx.strokeRect(4, S / 2 + 4, S - 8, S / 2 - 8);

    hctx.strokeStyle = '#181818';
    hctx.lineWidth = 7;
    hctx.strokeRect(4, 4, S - 8, S / 2 - 8);
    hctx.strokeRect(4, S / 2 + 4, S - 8, S / 2 - 8);

    ctx.strokeStyle = 'rgba(210,224,238,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(8, 8, S - 16, S / 2 - 16);
    ctx.strokeRect(8, S / 2 + 8, S - 16, S / 2 - 16);

    for (let x = 28; x < S - 20; x += 44) {
      for (const y of [22, S / 2 - 22, S / 2 + 22, S - 22]) {
        ctx.fillStyle = '#6c7987';
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        hctx.fillStyle = '#f0f0f0';
        hctx.beginPath();
        hctx.arc(x, y, 5, 0, Math.PI * 2);
        hctx.fill();
      }
    }

    for (let i = 0; i < 12; i++) {
      const px = r() * S;
      const py = r() * S;
      const rad = 22 + r() * 48;
      const grad = ctx.createRadialGradient(px, py, 2, px, py, rad);
      grad.addColorStop(0, 'rgba(18,14,10,0.34)');
      grad.addColorStop(1, 'rgba(18,14,10,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }

    const norm = buildNormalFromHeight(h, 3.0);
    const ao = buildAoFromHeight(h, 0.78);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.wrapTex(rm, false),
      aoMap: this.wrapTex(ao, false),
      aoMapIntensity: 0.7,
      roughness: 1.0,
      metalness: 0.76,
    });
  }

  private buildContainerMaterial(
    surface: 'container_amber' | 'container_teal' | 'container_slate'
  ): THREE.MeshStandardMaterial {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const [rm, rmctx] = makeCanvas(S);
    const r = seededRand(surface === 'container_amber' ? 401 : surface === 'container_teal' ? 402 : 403);
    const baseColor =
      surface === 'container_amber'
        ? '#a9621c'
        : surface === 'container_teal'
          ? '#1e4f5c'
          : '#343e49';
    const lightColor =
      surface === 'container_amber'
        ? 'rgba(255,215,160,0.16)'
        : surface === 'container_teal'
          ? 'rgba(140,220,235,0.14)'
          : 'rgba(195,210,225,0.12)';
    const serial =
      surface === 'container_amber'
        ? 'MRDN 408912'
        : surface === 'container_teal'
          ? 'KSLU 229405'
          : 'HRZN 774108';

    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#606060';
    hctx.fillRect(0, 0, S, S);
    rmctx.fillStyle = '#888888';
    rmctx.fillRect(0, 0, S, S);

    const ribW = 32;
    for (let x = 0; x < S; x += ribW) {
      const g = ctx.createLinearGradient(x, 0, x + ribW, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.34)');
      g.addColorStop(0.22, lightColor);
      g.addColorStop(0.55, lightColor);
      g.addColorStop(0.78, 'rgba(0,0,0,0.28)');
      g.addColorStop(1, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, ribW, S);

      const hg = hctx.createLinearGradient(x, 0, x + ribW, 0);
      hg.addColorStop(0, '#222222');
      hg.addColorStop(0.22, '#e6e6e6');
      hg.addColorStop(0.65, '#e6e6e6');
      hg.addColorStop(0.88, '#222222');
      hg.addColorStop(1, '#222222');
      hctx.fillStyle = hg;
      hctx.fillRect(x, 0, ribW, S);
    }

    ctx.fillStyle = 'rgba(18,22,28,0.72)';
    ctx.fillRect(0, 0, S, 26);
    ctx.fillRect(0, S - 28, S, 28);
    ctx.fillRect(0, 0, 18, S);
    ctx.fillRect(S - 18, 0, 18, S);
    hctx.fillStyle = '#f2f2f2';
    hctx.fillRect(0, 0, S, 24);
    hctx.fillRect(0, S - 26, S, 26);

    for (let i = 0; i < 65; i++) {
      const rx = r() * S;
      const rh = 35 + r() * 140;
      const rg = ctx.createLinearGradient(rx, 24, rx, 24 + rh);
      rg.addColorStop(0, 'rgba(92,38,14,0.42)');
      rg.addColorStop(1, 'rgba(92,38,14,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(rx, 24, 2 + r() * 5, rh);
      rmctx.fillStyle = '#dcdcdc';
      rmctx.fillRect(rx, 24, 3, rh * 0.7);
    }
    const botGrime = ctx.createLinearGradient(0, S - 110, 0, S);
    botGrime.addColorStop(0, 'rgba(20,16,12,0)');
    botGrime.addColorStop(1, 'rgba(24,18,12,0.52)');
    ctx.fillStyle = botGrime;
    ctx.fillRect(0, S - 110, S, 110);

    for (let i = 0; i < 240; i++) {
      const cx = r() * S;
      const cy = r() * S;
      ctx.fillStyle = r() > 0.45 ? 'rgba(65,30,14,0.28)' : 'rgba(215,225,235,0.16)';
      ctx.fillRect(cx, cy, 2 + r() * 8, 2 + r() * 4);
    }

    ctx.fillStyle = 'rgba(235,240,245,0.72)';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(serial, 42, 78);
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = 'rgba(235,240,245,0.52)';
    ctx.fillText('ISO 22G1 · MAX 30,480 KG', 42, 102);

    ctx.fillStyle = 'rgba(235,175,35,0.85)';
    ctx.fillRect(S - 92, 54, 48, 36);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3;
    ctx.strokeRect(S - 92, 54, 48, 36);

    const norm = buildNormalFromHeight(h, 4.2);
    const ao = buildAoFromHeight(h, 0.85);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: this.wrapTex(rm, false),
      aoMap: this.wrapTex(ao, false),
      aoMapIntensity: 0.75,
      roughness: 1.0,
      metalness: 0.48,
    });
  }

  private buildCautionMaterial(): THREE.MeshStandardMaterial {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    ctx.fillStyle = '#c88718';
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#909090';
    hctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#171b22';
    for (let i = -S; i < S * 2; i += 96) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 48, 0);
      ctx.lineTo(i + 48 + S, S);
      ctx.lineTo(i + S, S);
      ctx.closePath();
      ctx.fill();
    }
    const r = seededRand(505);
    for (let i = 0; i < 850; i++) {
      const sx = r() * S;
      const sy = r() * S;
      ctx.fillStyle = r() > 0.35 ? 'rgba(18,16,14,0.22)' : 'rgba(205,215,225,0.12)';
      ctx.fillRect(sx, sy, 3 + r() * 8, 2 + r() * 5);
      hctx.fillStyle = r() > 0.5 ? '#707070' : '#a8a8a8';
      hctx.fillRect(sx, sy, 4, 3);
    }
    const norm = buildNormalFromHeight(h, 2.0);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.64,
      metalness: 0.28,
    });
  }

  private buildTileMaterial(): THREE.MeshStandardMaterial {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const [rm, rmctx] = makeCanvas(S);
    ctx.fillStyle = '#2a3038';
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#242424';
    hctx.fillRect(0, 0, S, S);
    rmctx.fillStyle = '#dcdcdc';
    rmctx.fillRect(0, 0, S, S);
    const r = seededRand(606);
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const shade = 74 + Math.floor(r() * 26);
        ctx.fillStyle = `rgb(${shade},${shade + 6},${shade + 13})`;
        ctx.fillRect(gx * 128 + 4, gy * 128 + 4, 120, 120);
        hctx.fillStyle = '#c8c8c8';
        hctx.fillRect(gx * 128 + 5, gy * 128 + 5, 118, 118);
        const rv = 55 + Math.floor(r() * 35);
        rmctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rmctx.fillRect(gx * 128 + 5, gy * 128 + 5, 118, 118);
      }
    }
    const norm = buildNormalFromHeight(h, 2.8);
    const ao = buildAoFromHeight(h, 0.72);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: this.wrapTex(rm, false),
      aoMap: this.wrapTex(ao, false),
      aoMapIntensity: 0.65,
      roughness: 1.0,
      metalness: 0.25,
    });
  }

  private buildWoodMaterial(): THREE.MeshStandardMaterial {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const r = seededRand(707);
    ctx.fillStyle = '#7e5630';
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#808080';
    hctx.fillRect(0, 0, S, S);

    for (let p = 0; p < 6; p++) {
      const py = (p * S) / 6;
      const ph = S / 6;
      const tint = Math.round((r() - 0.5) * 24);
      ctx.fillStyle = `rgb(${126 + tint},${86 + Math.round(tint * 0.7)},${48 + Math.round(tint * 0.5)})`;
      ctx.fillRect(0, py + 2, S, ph - 4);
      for (let y = py + 2; y < py + ph - 2; y += 2) {
        ctx.fillStyle = r() > 0.5 ? 'rgba(35,18,6,0.18)' : 'rgba(255,215,165,0.09)';
        ctx.fillRect(0, y, S, 1.5);
        hctx.fillStyle = r() > 0.5 ? '#666' : '#a4a4a4';
        hctx.fillRect(0, y, S, 2);
      }
      ctx.fillStyle = 'rgba(24,14,6,0.75)';
      ctx.fillRect(0, py, S, 3);
      hctx.fillStyle = '#1c1c1c';
      hctx.fillRect(0, py, S, 4);
    }

    ctx.strokeStyle = '#4e3319';
    ctx.lineWidth = 28;
    ctx.strokeRect(14, 14, S - 28, S - 28);
    ctx.beginPath();
    ctx.moveTo(24, 24);
    ctx.lineTo(S - 24, S - 24);
    ctx.stroke();

    hctx.strokeStyle = '#ececec';
    hctx.lineWidth = 26;
    hctx.strokeRect(14, 14, S - 28, S - 28);
    hctx.beginPath();
    hctx.moveTo(24, 24);
    hctx.lineTo(S - 24, S - 24);
    hctx.stroke();

    ctx.fillStyle = 'rgba(20,16,12,0.55)';
    ctx.font = 'bold 28px monospace';
    ctx.fillText('FRAGILE', 56, 86);

    const norm = buildNormalFromHeight(h, 3.0);
    const ao = buildAoFromHeight(h, 0.7);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(0.95, 0.95),
      aoMap: this.wrapTex(ao, false),
      aoMapIntensity: 0.65,
      roughness: 0.85,
      metalness: 0.04,
    });
  }

  private buildGlassMaterial(): THREE.MeshPhysicalMaterial {
    return new THREE.MeshPhysicalMaterial({
      color: 0x99d9ea,
      transparent: true,
      opacity: 0.34,
      roughness: 0.06,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private buildConduitMaterial(): THREE.MeshStandardMaterial {
    const [c, ctx] = makeCanvas(256);
    const [h, hctx] = makeCanvas(256);
    ctx.fillStyle = '#201b14';
    ctx.fillRect(0, 0, 256, 256);
    hctx.fillStyle = '#808080';
    hctx.fillRect(0, 0, 256, 256);
    for (const y of [48, 168]) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, y, 256, 32);
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(0, y + 10, 256, 12);
      hctx.fillStyle = '#404040';
      hctx.fillRect(0, y, 256, 32);
    }
    const norm = buildNormalFromHeight(h, 2.2);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      emissive: new THREE.Color('#d97706'),
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.72,
    });
  }

  private buildBrickMaterial(): THREE.MeshStandardMaterial {
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const r = seededRand(808);
    ctx.fillStyle = '#2a2625';
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#252525';
    hctx.fillRect(0, 0, S, S);
    for (let row = 0; row < 16; row++) {
      const offset = (row % 2) * 32;
      for (let col = -1; col < 9; col++) {
        const v = 76 + Math.floor(r() * 38);
        ctx.fillStyle = `rgb(${v + 18},${v - 2},${v - 12})`;
        ctx.fillRect(col * 64 + offset + 3, row * 32 + 3, 58, 26);
        hctx.fillStyle = '#cfcfcf';
        hctx.fillRect(col * 64 + offset + 4, row * 32 + 4, 56, 24);
      }
    }
    const norm = buildNormalFromHeight(h, 3.4);
    const ao = buildAoFromHeight(h, 0.88);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(1.0, 1.0),
      aoMap: this.wrapTex(ao, false),
      aoMapIntensity: 0.82,
      roughness: 0.9,
      metalness: 0.04,
    });
  }

  public getFloorMaterial(surface: MaterialSurface, sizeX: number, sizeZ: number): THREE.MeshStandardMaterial {
    const rx = Math.max(1, Math.round(sizeX / 7));
    const rz = Math.max(1, Math.round(sizeZ / 7));
    const key = `${surface}_${rx}_${rz}`;
    const cached = this.floorMatCache.get(key);
    if (cached) return cached;

    const base = this.getSurfaceMaterial(surface).clone();
    const cloneTex = (tex: THREE.Texture | null) => {
      if (!tex) return null;
      const t = tex.clone();
      t.repeat.set(rx, rz);
      t.needsUpdate = true;
      this.texturesToDispose.push(t);
      return t;
    };
    base.map = cloneTex(base.map);
    base.normalMap = cloneTex(base.normalMap);
    base.roughnessMap = cloneTex(base.roughnessMap);
    base.aoMap = cloneTex(base.aoMap);
    this.floorMatCache.set(key, base);
    this.materialsToDispose.push(base);
    return this.trackSharedMaterial(base);
  }

  public getWaterNormalTexture(): THREE.CanvasTexture {
    if (this.waterNormalTex) return this.waterNormalTex;
    const S = 256;
    const [h, hctx] = makeCanvas(S);
    const img = hctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const w1 = Math.sin(u * Math.PI * 10 + v * Math.PI * 4) * 0.35;
        const w2 = Math.cos(v * Math.PI * 12 - u * Math.PI * 6) * 0.3;
        const n = fbmTileable(u, v, 8, 2, 919) * 0.35;
        const val = Math.round((w1 * 0.5 + w2 * 0.5 + n + 0.5) * 180);
        const idx = (y * S + x) * 4;
        img.data[idx] = val;
        img.data[idx + 1] = val;
        img.data[idx + 2] = val;
        img.data[idx + 3] = 255;
      }
    }
    hctx.putImageData(img, 0, 0);
    const norm = buildNormalFromHeight(h, 2.2);
    this.waterNormalTex = this.wrapTex(norm, false, 4, 4);
    return this.waterNormalTex;
  }

  public getCamoMaterial(camoId: CamoId): THREE.MeshStandardMaterial {
    const cached = this.camoCache.get(camoId);
    if (cached) return cached;

    const camo = CAMOS[camoId] ?? CAMOS.matte_carbon;
    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const r = seededRand(camoId.length * 97 + camo.unlockKills * 13 + 7);

    ctx.fillStyle = camo.primaryHex;
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#808080';
    hctx.fillRect(0, 0, S, S);

    switch (camo.pattern) {
      case 'carbon':
        ctx.fillStyle = camo.secondaryHex;
        for (let y = 0; y < S; y += 12) {
          for (let x = ((y / 12) % 2) * 12; x < S; x += 24) {
            ctx.fillRect(x, y, 12, 6);
            hctx.fillStyle = '#a8a8a8';
            hctx.fillRect(x, y, 12, 6);
          }
        }
        break;
      case 'grid':
        ctx.strokeStyle = camo.secondaryHex;
        ctx.lineWidth = 3;
        for (let i = 0; i < S; i += 32) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i, S);
          ctx.moveTo(0, i);
          ctx.lineTo(S, i);
          ctx.stroke();
        }
        ctx.fillStyle = camo.accentHex;
        for (let i = 0; i < 20; i++) {
          ctx.fillRect(Math.floor(r() * 14) * 32, Math.floor(r() * 14) * 32, 32, 32);
        }
        break;
      case 'hazard':
        ctx.fillStyle = camo.secondaryHex;
        for (let i = -S; i < S * 2; i += 72) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + 32, 0);
          ctx.lineTo(i + 32 + S, S);
          ctx.lineTo(i + S, S);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = camo.accentHex;
        ctx.fillRect(0, 240, S, 24);
        break;
      case 'rust':
        for (let i = 0; i < 650; i++) {
          ctx.fillStyle = r() > 0.45 ? camo.secondaryHex : camo.accentHex;
          ctx.globalAlpha = 0.28 + r() * 0.42;
          ctx.fillRect(r() * S, r() * S, 8 + r() * 28, 6 + r() * 20);
        }
        ctx.globalAlpha = 1;
        break;
      case 'static':
        for (let i = 0; i < 720; i++) {
          ctx.fillStyle = r() > 0.72 ? camo.accentHex : r() > 0.35 ? camo.secondaryHex : camo.primaryHex;
          ctx.fillRect(
            Math.floor(r() * 32) * 16,
            Math.floor(r() * 32) * 16,
            16 + Math.floor(r() * 3) * 16,
            16
          );
        }
        break;
      case 'gold':
        ctx.fillStyle = camo.secondaryHex;
        for (let i = 0; i < 12; i++) {
          ctx.fillRect(0, i * 44 + 32, S, 7);
        }
        ctx.strokeStyle = camo.accentHex;
        ctx.lineWidth = 4;
        for (let i = -S; i < S * 2; i += 96) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + S, S);
          ctx.stroke();
        }
        break;
    }

    // Fine Cerakote anodized wear & brushed micro-scratches
    for (let i = 0; i < 320; i++) {
      ctx.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(r() * S, r() * S, 10 + r() * 44, 1.5);
    }

    const norm = buildNormalFromHeight(h, 1.6);
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(norm, false),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: Math.max(0.18, camo.roughness - 0.08),
      metalness: Math.min(0.95, camo.metalness + 0.14),
      clearcoat: camo.pattern === 'carbon' || camo.pattern === 'gold' ? 0.55 : 0.22,
      clearcoatRoughness: 0.28,
    });
    this.camoCache.set(camoId, mat);
    return this.trackSharedMaterial(mat);
  }

  public getContactShadowMaterial(): THREE.MeshBasicMaterial {
    if (this.contactShadowMat) return this.contactShadowMat;
    const [c, ctx] = makeCanvas(128);
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,0.68)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);
    this.contactShadowMat = this.trackSharedMaterial(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: 0.65,
      })
    );
    return this.contactShadowMat;
  }

  /**
   * Real-time GLSL Rayleigh/Mie atmospheric scattering sky dome with razor-sharp sun disc,
   * horizon haze, and animated multi-octave volumetric FBM clouds.
   */
  public createSkyDome(topHex: string, horizonHex: string, sunDirVec?: THREE.Vector3): THREE.Mesh {
    const uTime = { value: 0 };
    this.skyUniforms = { uTime };
    const sDir = sunDirVec ? sunDirVec.clone().normalize() : new THREE.Vector3(0.55, 0.42, -0.72).normalize();
    const topCol = new THREE.Color(topHex);
    const horCol = new THREE.Color(horizonHex);

    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime,
        uSunDir: { value: sDir },
        uTopColor: { value: topCol },
        uHorizonColor: { value: horCol },
        uSunColor: { value: new THREE.Color('#fff0cf') },
        uGroundColor: { value: new THREE.Color('#161c24') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uGroundColor;
        varying vec3 vWorldDir;

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i + vec2(0.0, 0.0)), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            v += a * vnoise(p);
            p = rot * p * 2.05 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          float skyT = pow(max(h, 0.0), 0.52);
          vec3 col = mix(uHorizonColor, uTopColor, skyT);

          // Rayleigh horizon scattering warmth
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float mieHalo = pow(sunDot, 6.0) * 0.42 + pow(sunDot, 48.0) * 0.65;
          float sunDisc = smoothstep(0.9985, 0.9996, sunDot) * 2.8;
          col += mix(vec3(1.0, 0.68, 0.36), uSunColor, pow(sunDot, 2.0)) * (mieHalo + sunDisc);

          // Volumetric drifting sunlit coastal cumulus clouds
          if (h > 0.02) {
            vec2 cloudUV = dir.xz / (h + 0.22) * 1.15 + vec2(uTime * 0.006, uTime * 0.0025);
            float baseC = fbm(cloudUV);
            float detailC = fbm(cloudUV * 2.2 - vec2(uTime * 0.009, 0.0));
            float density = smoothstep(0.49, 0.86, baseC * 0.78 + detailC * 0.28);
            float fade = smoothstep(0.02, 0.2, h) * (1.0 - smoothstep(0.7, 0.98, h) * 0.25);
            density *= fade * 0.62;

            // Warm sunlit cloud tops with bright blue-grey coastal shadow undersides
            float lightSample = smoothstep(0.32, 0.74, baseC * 0.9 + pow(sunDot, 2.5) * 0.42);
            vec3 cloudDark = mix(vec3(0.56, 0.63, 0.71), uHorizonColor * 0.92, 0.45);
            vec3 cloudLit = mix(vec3(0.95, 0.95, 0.96), vec3(1.0, 0.88, 0.72), pow(sunDot, 1.8));
            vec3 cloudCol = mix(cloudDark, cloudLit, lightSample) + uSunColor * pow(sunDot, 8.0) * 0.32;
            col = mix(col, cloudCol, density);
          }

          // Atmospheric horizon mist & ground bounce below horizon
          float horBand = exp(-abs(h) * 11.0) * 0.38;
          col = mix(col, uHorizonColor * 1.04, horBand);
          if (h < 0.0) {
            col = mix(uHorizonColor * 0.7, uGroundColor, smoothstep(0.0, -0.25, h));
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.materialsToDispose.push(mat);
    this.trackSharedMaterial(mat);

    const mesh = new THREE.Mesh(new THREE.SphereGeometry(235, 40, 24), mat);
    mesh.name = 'SkyDome';
    return mesh;
  }

  /**
   * Custom GLSL Fresnel water shader with multi-wave ripples, golden sun specular shimmer,
   * murky depth tint, and foam highlight along basin edges.
   */
  public createRealisticWaterMaterial(
    sunDirVec: THREE.Vector3,
    sunHex = '#ffd7a0',
    skyHex = '#6c8ea8'
  ): THREE.ShaderMaterial {
    const uTime = { value: 0 };
    const uSunDir = { value: sunDirVec.clone().normalize() };
    this.waterUniforms = { uTime, uSunDir };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime,
        uSunDir,
        uSunColor: { value: new THREE.Color(sunHex) },
        uSkyColor: { value: new THREE.Color(skyHex) },
        uDeepColor: { value: new THREE.Color('#0a222d') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uDeepColor;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        float wave(vec2 p, vec2 dir, float freq, float speed) {
          return sin(dot(p, dir) * freq + uTime * speed);
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float h1 = wave(p, normalize(vec2(1.0, 0.45)), 1.9, 1.5);
          float h2 = wave(p, normalize(vec2(-0.65, 1.0)), 2.8, 2.1);
          float h3 = wave(p, normalize(vec2(0.35, -0.95)), 5.4, 2.9);
          float h4 = wave(p, normalize(vec2(-0.9, -0.35)), 9.2, 3.6);
          vec2 grad = vec2(
            h1 * 0.08 - h2 * 0.06 + h3 * 0.035 - h4 * 0.02,
            h1 * 0.035 + h2 * 0.09 - h3 * 0.04 + h4 * 0.015
          );
          vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);

          // Schlick Fresnel reflection
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          fresnel = mix(0.08, 0.92, fresnel);

          // Reflected sky + crisp sun glints
          vec3 skyRefl = uSkyColor * (0.78 + 0.35 * max(reflect(-V, N).y, 0.0));
          float spec = pow(max(dot(N, H), 0.0), 180.0) * 3.5 + pow(max(dot(N, H), 0.0), 28.0) * 0.35;
          vec3 col = mix(uDeepColor, skyRefl, fresnel) + uSunColor * spec;

          // Subtle basin concrete edge foam
          float edgeX = min(vUv.x, 1.0 - vUv.x);
          float edgeY = min(vUv.y, 1.0 - vUv.y);
          float edge = smoothstep(0.055, 0.005, min(edgeX, edgeY));
          float foamNoise = 0.55 + 0.45 * sin(p.x * 5.0 + p.y * 4.0 + uTime * 1.4);
          col = mix(col, vec3(0.76, 0.8, 0.82), edge * foamNoise * 0.55);

          gl_FragColor = vec4(col, mix(0.84, 0.96, fresnel));
        }
      `,
    });
    this.materialsToDispose.push(mat);
    return this.trackSharedMaterial(mat);
  }

  /**
   * Authentic military camo / tactical ripstop fabric PBR textures (MultiCam, Urban Slate, Ranger Green).
   */
  public getCamoFabricMaterial(
    variant: 'multicam' | 'slate_tactical' | 'ranger_green' | 'infected'
  ): THREE.MeshStandardMaterial {
    const key = `camofab_${variant}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const r = seededRand(variant === 'multicam' ? 111 : variant === 'ranger_green' ? 222 : 333);

    const palettes: Record<string, string[]> = {
      multicam: ['#766d56', '#545740', '#3a3929', '#9b8f72', '#645440', '#484a36'],
      slate_tactical: ['#38424d', '#29303a', '#485461', '#222831', '#54606e'],
      ranger_green: ['#404d3a', '#2e382a', '#515e48', '#242b21', '#5c5742'],
      infected: ['#231b24', '#311f24', '#1a161b', '#3f2c27', '#2b202e'],
    };
    const pal = palettes[variant];
    ctx.fillStyle = pal[0];
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#808080';
    hctx.fillRect(0, 0, S, S);

    // Multi-layered soft organic blotch camouflage shapes (zero boxy squares!)
    for (let i = 0; i < 190; i++) {
      ctx.fillStyle = pal[1 + Math.floor(r() * (pal.length - 1))];
      const cx = r() * S;
      const cy = r() * S;
      const rw = 16 + r() * 62;
      const rh = 10 + r() * 34;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(r() * Math.PI);
      ctx.globalAlpha = 0.65 + r() * 0.3;
      ctx.beginPath();
      ctx.ellipse(0, 0, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Subtle fabric fold shadows & dusty knee/elbow wear patina
    for (let i = 0; i < 18; i++) {
      const y = r() * S;
      const grad = ctx.createLinearGradient(0, y - 18, 0, y + 18);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(12,14,10,0.16)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y - 18, S, 36);
      const hgrad = hctx.createLinearGradient(0, y - 18, 0, y + 18);
      hgrad.addColorStop(0, 'rgba(128,128,128,0)');
      hgrad.addColorStop(0.5, 'rgba(70,70,70,0.35)');
      hgrad.addColorStop(1, 'rgba(128,128,128,0)');
      hctx.fillStyle = hgrad;
      hctx.fillRect(0, y - 18, S, 36);
    }

    // Fine diagonal twill / ripstop Cordura weave
    const img = ctx.getImageData(0, 0, S, S);
    const hImg = hctx.getImageData(0, 0, S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const rip = (x % 20 === 0 || y % 20 === 0) ? 1.04 : 1.0;
        const twill = ((x + y) % 3 === 0 ? 0.96 : 1.03) * rip;
        const idx = (y * S + x) * 4;
        img.data[idx] = Math.min(255, Math.round(img.data[idx] * twill));
        img.data[idx + 1] = Math.min(255, Math.round(img.data[idx + 1] * twill));
        img.data[idx + 2] = Math.min(255, Math.round(img.data[idx + 2] * twill));
        const hv = Math.min(255, Math.max(0, Math.round(hImg.data[idx] + (twill - 1.0) * 320)));
        hImg.data[idx] = hv;
        hImg.data[idx + 1] = hv;
        hImg.data[idx + 2] = hv;
      }
    }
    ctx.putImageData(img, 0, 0);
    hctx.putImageData(hImg, 0, 0);

    // Double-stitched tactical panel seams
    ctx.strokeStyle = 'rgba(20,20,16,0.38)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(0, 128); ctx.lineTo(S, 128);
    ctx.moveTo(0, 384); ctx.lineTo(S, 384);
    ctx.stroke();
    ctx.setLineDash([]);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true, 1.5, 1.5),
      normalMap: this.wrapTex(buildNormalFromHeight(h, 2.4), false, 1.5, 1.5),
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.91,
      metalness: 0.04,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Micro-scratched anodized aluminum / Parkerized steel / FDE Cerakote weapon finishes.
   */
  public getWeaponMetalMaterial(
    finish: 'anodized' | 'parkerized' | 'fde' | 'stainless'
  ): THREE.MeshPhysicalMaterial {
    const key = `wpn_${finish}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshPhysicalMaterial | undefined;
    if (cached) return cached;

    const S = 256;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const r = seededRand(finish === 'anodized' ? 401 : finish === 'fde' ? 402 : finish === 'stainless' ? 403 : 404);

    const base =
      finish === 'fde' ? '#8c7a62' : finish === 'stainless' ? '#a0a9b2' : finish === 'anodized' ? '#414a55' : '#353c46';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#808080';
    hctx.fillRect(0, 0, S, S);

    // Fine CNC horizontal brushing streaks
    for (let i = 0; i < 650; i++) {
      const y = r() * S;
      const len = 18 + r() * 90;
      const x = r() * S;
      ctx.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)';
      ctx.fillRect(x, y, len, 1);
      hctx.fillStyle = r() > 0.5 ? '#8e8e8e' : '#727272';
      hctx.fillRect(x, y, len, 1);
    }

    // Subtle holster wear & tiny dings
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = 'rgba(200,210,222,0.08)';
      ctx.fillRect(r() * S, r() * S, 2 + r() * 8, 1.5);
    }

    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      normalMap: this.wrapTex(buildNormalFromHeight(h, 1.3), false),
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: finish === 'stainless' ? 0.22 : finish === 'fde' ? 0.52 : finish === 'anodized' ? 0.34 : 0.44,
      metalness: finish === 'fde' ? 0.28 : finish === 'stainless' ? 0.94 : 0.86,
      clearcoat: finish === 'anodized' ? 0.22 : 0.08,
      clearcoatRoughness: 0.36,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Weathered dark structural bridge/crane girder steel with rivets & zero moire sparkle.
   */
  public getGirderSteelMaterial(): THREE.MeshStandardMaterial {
    const key = 'girder_steel';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 256;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    const r = seededRand(515);
    ctx.fillStyle = '#2d353e';
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#808080';
    hctx.fillRect(0, 0, S, S);

    // Subtle matte paint weathering
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = r() > 0.65 ? 'rgba(110,72,44,0.08)' : r() > 0.3 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(r() * S, r() * S, 10 + r() * 38, 6 + r() * 24);
    }
    // Panel seam & rivet lines
    ctx.strokeStyle = 'rgba(16,20,26,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, S - 2, S - 2);
    for (let i = 16; i < S; i += 32) {
      ctx.fillStyle = 'rgba(18,22,28,0.55)';
      ctx.beginPath();
      ctx.arc(i, 12, 3, 0, Math.PI * 2);
      ctx.arc(i, S - 12, 3, 0, Math.PI * 2);
      ctx.fill();
      hctx.fillStyle = '#c8c8c8';
      hctx.beginPath();
      hctx.arc(i, 12, 3, 0, Math.PI * 2);
      hctx.arc(i, S - 12, 3, 0, Math.PI * 2);
      hctx.fill();
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true, 2, 1),
      normalMap: this.wrapTex(buildNormalFromHeight(h, 1.5), false, 2, 1),
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.62,
      metalness: 0.66,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Realistic glass curtain-wall skyscraper facade with lit/dark offices, mullions & blinds.
   */
  public getSkyscraperFacadeMaterial(variant = 0): THREE.MeshStandardMaterial {
    const key = `facade_${variant}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [e, ectx] = makeCanvas(S);
    const r = seededRand(880 + variant * 43);

    // Architectural low-E glass spandrel frame
    ctx.fillStyle = variant % 2 === 0 ? '#323e4b' : '#3b434d';
    ctx.fillRect(0, 0, S, S);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, S, S);

    const cols = 10;
    const rows = 16;
    const cw = S / cols;
    const rh = S / rows;
    for (let gy = 0; gy < rows; gy++) {
      // Subtle floor slab spandrel band
      ctx.fillStyle = 'rgba(28,34,42,0.55)';
      ctx.fillRect(0, gy * rh, S, 7);
      for (let gx = 0; gx < cols; gx++) {
        const lit = r() > 0.87; // Realistic afternoon: mostly sky reflection, rare lit offices!
        const warm = r() > 0.35;
        const x0 = gx * cw + 3;
        const y0 = gy * rh + 7;
        const pw = cw - 6;
        const ph = rh - 10;
        if (lit) {
          ctx.fillStyle = warm ? '#d8b786' : '#a8c6dc';
          ectx.fillStyle = warm ? '#604524' : '#2a4457';
          ectx.fillRect(x0, y0, pw, ph);
        } else {
          // Sky reflection gradient on tinted curtain-wall pane
          const g = ctx.createLinearGradient(x0, y0, x0, y0 + ph);
          const lum = 54 + Math.floor(r() * 34);
          g.addColorStop(0, `rgb(${lum + 14},${lum + 26},${lum + 42})`);
          g.addColorStop(1, `rgb(${lum - 8},${lum + 2},${lum + 14})`);
          ctx.fillStyle = g;
        }
        ctx.fillRect(x0, y0, pw, ph);
        // Subtle interior ceiling blind shadow
        if (r() > 0.42) {
          ctx.fillStyle = 'rgba(20,26,34,0.42)';
          ctx.fillRect(x0, y0, pw, ph * (0.22 + r() * 0.28));
        }
        // Thin diagonal specular glass sheen
        if (r() > 0.65) {
          ctx.fillStyle = 'rgba(210,228,245,0.09)';
          ctx.fillRect(x0 + 2, y0 + 2, pw * 0.35, ph - 4);
        }
      }
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true, 1, 2),
      emissive: 0xffffff,
      emissiveMap: this.wrapTex(e, true, 1, 2),
      emissiveIntensity: 0.48,
      roughness: 0.22,
      metalness: 0.78,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * 200L ribbed steel industrial barrel material with hazardous stenciling & rust streaks.
   */
  public getBarrelMaterial(variant: 'red_haz' | 'blue_ind' | 'olive_fuel'): THREE.MeshStandardMaterial {
    const key = `barrel_${variant}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 256;
    const [c, ctx] = makeCanvas(S);
    const r = seededRand(variant === 'red_haz' ? 601 : variant === 'blue_ind' ? 602 : 603);
    const base = variant === 'red_haz' ? '#7a2521' : variant === 'blue_ind' ? '#254a6b' : '#3d4a34';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);

    // Middle contrast stripe
    ctx.fillStyle = variant === 'red_haz' ? '#c8a85a' : '#cfd6dc';
    ctx.fillRect(0, 98, S, 48);
    ctx.fillStyle = '#1d2228';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(variant === 'red_haz' ? 'FLAMMABLE' : variant === 'blue_ind' ? 'COOLANT' : 'DIESEL JP-8', 48, 128);

    // Rust & scuff marks
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = r() > 0.45 ? 'rgba(68,40,22,0.28)' : 'rgba(22,24,28,0.22)';
      ctx.fillRect(r() * S, r() * S, 4 + r() * 18, 2 + r() * 12);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      roughness: 0.48,
      metalness: 0.62,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Transparent diamond wire chain-link perimeter security fencing texture.
   */
  public getChainLinkMaterial(): THREE.MeshStandardMaterial {
    const key = 'chainlink';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 128;
    const [c, ctx] = makeCanvas(S);
    ctx.clearRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(130,140,152,0.92)';
    ctx.lineWidth = 3;
    const step = 16;
    for (let i = -S; i < S * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + S, S);
      ctx.moveTo(i + S, 0);
      ctx.lineTo(i, S);
      ctx.stroke();
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true, 6, 2),
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.45,
      metalness: 0.8,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Ground painted bay stencils, cast-iron drainage grates, and dark weathered oil stains.
   */
  public getGroundDecalMaterial(kind: 'bay' | 'grate' | 'oil'): THREE.MeshStandardMaterial {
    const key = `gdecal_${kind}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 256;
    const [c, ctx] = makeCanvas(S);
    ctx.clearRect(0, 0, S, S);
    if (kind === 'bay') {
      ctx.strokeStyle = 'rgba(218,176,72,0.62)';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, S - 24, S - 24);
      ctx.fillStyle = 'rgba(218,176,72,0.58)';
      ctx.font = 'bold 58px sans-serif';
      ctx.fillText('BAY 09', 28, 126);
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('KEEP CLEAR', 48, 168);
    } else if (kind === 'grate') {
      ctx.fillStyle = '#1c2026';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#3c434d';
      for (let i = 10; i < S - 10; i += 24) {
        ctx.fillRect(i, 10, 12, S - 20);
      }
      ctx.strokeStyle = '#555e6a';
      ctx.lineWidth = 12;
      ctx.strokeRect(6, 6, S - 12, S - 12);
    } else {
      const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
      g.addColorStop(0, 'rgba(12,14,18,0.72)');
      g.addColorStop(0.55, 'rgba(16,18,22,0.38)');
      g.addColorStop(1, 'rgba(16,18,22,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      transparent: kind !== 'grate',
      depthWrite: kind === 'grate',
      roughness: kind === 'oil' ? 0.14 : kind === 'grate' ? 0.45 : 0.88,
      metalness: kind === 'grate' ? 0.78 : kind === 'oil' ? 0.25 : 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Tactical gunsmith rubber bench mat with faint schematic grid, millimeter ruler & oil patina.
   */
  public getWorkbenchMatMaterial(): THREE.MeshStandardMaterial {
    const key = 'bench_mat';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 512;
    const [c, ctx] = makeCanvas(S);
    ctx.fillStyle = '#191d22';
    ctx.fillRect(0, 0, S, S);

    // Subtle millimeter grid
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i < S; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, S);
      ctx.moveTo(0, i);
      ctx.lineTo(S, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(203,213,225,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, S - 36, S - 36);
    // Ruler ticks
    for (let i = 32; i < S - 32; i += 16) {
      ctx.fillStyle = 'rgba(203,213,225,0.38)';
      ctx.fillRect(i, S - 34, 2, i % 64 === 0 ? 14 : 8);
    }
    ctx.fillStyle = 'rgba(203,213,225,0.25)';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('MERIDIAN ARMORY · SPEC BENCH 04 · 5.56x45 / 7.62x51', 36, 44);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      roughness: 0.88,
      metalness: 0.08,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * High-detail tactical Garmin/G-Shock LCD wrist watch face texture.
   */
  public getWatchDialTexture(): THREE.CanvasTexture {
    if (this.watchDialTex) return this.watchDialTex;
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#0c1211';
    ctx.fillRect(0, 0, 256, 256);
    // Subtle brushed bezel ring
    ctx.strokeStyle = '#3b4349';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(128, 128, 114, 0, Math.PI * 2);
    ctx.stroke();
    // Fine compass tick ring
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 86 : 94;
      ctx.strokeStyle = i === 27 ? '#f59e0b' : 'rgba(148,175,162,0.5)';
      ctx.lineWidth = i % 3 === 0 ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
      ctx.lineTo(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102);
      ctx.stroke();
    }
    ctx.fillStyle = '#9ec4b0';
    ctx.font = 'bold 48px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('14:21', 128, 134);
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#6b9480';
    ctx.fillText('000° N', 128, 86);
    ctx.fillText('HR 074 · 18M', 128, 174);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);
    this.watchDialTex = tex;
    return tex;
  }

  /**
   * Dark matte steel tactical armory slatwall / pegboard for the Gunsmith workshop backdrop.
   */
  public getArmoryPegboardMaterial(): THREE.MeshStandardMaterial {
    const key = 'armory_peg';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 512;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    ctx.fillStyle = '#1b2026';
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#a0a0a0';
    hctx.fillRect(0, 0, S, S);

    // Subtle brushed steel horizontal slats + soft vertical ambient shade
    for (let y = 0; y < S; y += 64) {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(0, y, S, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, y + 4, S, 2);
      hctx.fillStyle = '#606060';
      hctx.fillRect(0, y, S, 4);
    }
    // Crisp recessed circular pegboard holes (dark inner top shadow + faint lower chamfer glint)
    for (let y = 24; y < S; y += 32) {
      for (let x = 24; x < S; x += 32) {
        // Subtle light catch on lower rim where overhead LED grazes the bottom edge of a hole
        ctx.fillStyle = 'rgba(130,145,165,0.22)';
        ctx.beginPath();
        ctx.arc(x, y + 1.1, 4.6, 0, Math.PI);
        ctx.fill();
        // Matte recessed hole void
        ctx.fillStyle = '#07090c';
        ctx.beginPath();
        ctx.arc(x, y, 4.2, 0, Math.PI * 2);
        ctx.fill();
        // Upper inner cavity shadow
        ctx.fillStyle = '#020305';
        ctx.beginPath();
        ctx.arc(x, y - 0.8, 3.2, Math.PI, Math.PI * 2);
        ctx.fill();
      }
    }
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true, 3, 2),
      normalMap: this.wrapTex(buildNormalFromHeight(h, 1.4), false, 3, 2),
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.62,
      metalness: 0.64,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Woven Cordura PALS/MOLLE webbing texture for realistic Crye JPC plate carriers & assault packs.
   */
  public getMolleWebbingMaterial(hexColor = '#5e5545'): THREE.MeshStandardMaterial {
    const key = `molle_${hexColor}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 256;
    const [c, ctx] = makeCanvas(S);
    const [h, hctx] = makeCanvas(S);
    ctx.fillStyle = hexColor;
    ctx.fillRect(0, 0, S, S);
    hctx.fillStyle = '#707070';
    hctx.fillRect(0, 0, S, S);

    // Horizontal raised nylon webbing rows & vertical bar-tack stitches
    for (let y = 16; y < S; y += 44) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(0, y - 3, S, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, y, S, 20);
      hctx.fillStyle = '#c8c8c8';
      hctx.fillRect(0, y, S, 20);
      for (let x = 0; x < S; x += 36) {
        ctx.fillStyle = 'rgba(15,15,12,0.55)';
        ctx.fillRect(x, y, 4, 20);
        hctx.fillStyle = '#404040';
        hctx.fillRect(x, y, 4, 20);
      }
    }
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true, 1, 1),
      normalMap: this.wrapTex(buildNormalFromHeight(h, 3.0), false, 1, 1),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.9,
      metalness: 0.05,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Soft cool blue-slate feathered directional shadow decal so objects anchor strongly
   * with dramatic golden-hour sunlight contrast on both GPU and software WebGL.
   */
  public getDirectionalShadowMaterial(): THREE.MeshBasicMaterial {
    const key = 'dir_shadow';
    const cached = this.extraMatCache.get(key) as THREE.MeshBasicMaterial | undefined;
    if (cached) return cached;

    const S = 128;
    const [c, ctx] = makeCanvas(S);
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, 64, S, 64);
    g.addColorStop(0, 'rgba(12,18,28,0.68)');
    g.addColorStop(0.55, 'rgba(12,18,28,0.42)');
    g.addColorStop(1, 'rgba(12,18,28,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 10, S, S - 20);
    // Feather top and bottom edges softly
    ctx.globalCompositeOperation = 'destination-in';
    const vg = ctx.createLinearGradient(0, 0, 0, S);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.22, 'rgba(0,0,0,1)');
    vg.addColorStop(0.78, 'rgba(0,0,0,1)');
    vg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(c);
    this.texturesToDispose.push(tex);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Custom GLSL Fresnel reflective rain puddle shader with soft organic masked perimeter
   * reflecting sky, horizon glow, and subtle breeze ripples over wet harbor concrete.
   */
  public createRainPuddleMaterial(
    sunDirVec: THREE.Vector3,
    sunHex = '#ffd79e',
    skyHex = '#a6c4df'
  ): THREE.ShaderMaterial {
    const uTime = { value: 0 };
    const uSunDir = { value: sunDirVec.clone().normalize() };
    const uStormBlend = { value: 0 };
    this.puddleUniforms = { uTime, uSunDir, uStormBlend };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uTime,
        uSunDir,
        uStormBlend,
        uSunColor: { value: new THREE.Color(sunHex) },
        uSkyColor: { value: new THREE.Color(skyHex) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform float uStormBlend;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        float rainRing(vec2 p, vec2 cellOffset, float seed) {
          vec2 cell = floor(p * 1.45 + cellOffset);
          vec2 local = fract(p * 1.45 + cellOffset) - 0.5;
          float phase = fract(uTime * 1.15 + sin(dot(cell, vec2(12.9898, 78.233)) + seed) * 43.13);
          float dist = length(local);
          float ring = smoothstep(0.055, 0.0, abs(dist - phase * 0.44)) * (1.0 - phase);
          return ring;
        }

        void main() {
          vec2 d = vUv * 2.0 - 1.0;
          float ang = atan(d.y, d.x);
          float wobble = 0.14 * sin(ang * 3.0 + 1.2) + 0.08 * sin(ang * 5.0 - 0.7) + 0.05 * cos(ang * 7.0);
          float r = length(d) + wobble;
          float mask = smoothstep(0.95, 0.42, r);
          if (mask <= 0.01) discard;

          vec2 p = vWorldPos.xz;
          float rip = sin(p.x * 7.0 + uTime * 2.2) * cos(p.y * 6.5 - uTime * 1.9) * 0.018;
          float drops = (rainRing(p, vec2(0.0, 0.0), 1.3) + rainRing(p, vec2(0.47, 0.31), 5.7)) * clamp(uStormBlend, 0.0, 1.0);
          vec3 N = normalize(vec3(-rip - drops * 0.18, 1.0, rip * 0.8 + drops * 0.14));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);

          float fres = mix(0.28, 0.94, pow(1.0 - max(dot(N, V), 0.0), 3.0));
          float spec = pow(max(dot(N, H), 0.0), 120.0) * (1.8 + uStormBlend * 0.65);
          vec3 col = mix(vec3(0.08, 0.1, 0.13), uSkyColor * 0.85, fres) + uSunColor * spec + vec3(0.32, 0.44, 0.56) * drops * 0.45;
          gl_FragColor = vec4(col, mask * mix(0.38, 0.86, fres));
        }
      `,
    });
    this.materialsToDispose.push(mat);
    return this.trackSharedMaterial(mat);
  }

  /**
   * Authentic weathered ISO shipping container serial/tare/hazard placard decal.
   */
  public getContainerPlacardMaterial(code: string): THREE.MeshStandardMaterial {
    const key = `cplac_${code}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const S = 256;
    const [c, ctx] = makeCanvas(S);
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(232,235,238,0.82)';
    ctx.font = 'bold 28px monospace';
    ctx.fillText(code, 12, 48);
    ctx.font = 'bold 16px monospace';
    ctx.fillText('45G1  MAX GR 30,480 KG', 12, 78);
    ctx.fillText('TARE    3,820 KG', 12, 102);
    // Subtle yellow/black cargo hazard diamond
    ctx.save();
    ctx.translate(46, 168);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(208,118,32,0.88)';
    ctx.fillRect(-26, -26, 52, 52);
    ctx.strokeStyle = '#1d2024';
    ctx.lineWidth = 4;
    ctx.strokeRect(-22, -22, 44, 44);
    ctx.restore();
    // Vertical rainwater rust drip streaks
    const r = seededRand(code.charCodeAt(0) * 19);
    for (let i = 0; i < 12; i++) {
      const rx = r() * S;
      const g = ctx.createLinearGradient(rx, 0, rx, S);
      g.addColorStop(0, 'rgba(68,38,22,0.38)');
      g.addColorStop(1, 'rgba(68,38,22,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx, 0, 2 + r() * 4, 120 + r() * 120);
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      transparent: true,
      roughness: 0.78,
      metalness: 0.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    return this.registerExtraMaterial(key, mat);
  }

  /**
   * Multi-petal incandescent radial muzzle flash burst texture.
   */
  public getMuzzleFlashTexture(): THREE.CanvasTexture {
    if (this.muzzleFlashTex) return this.muzzleFlashTex;
    const [c, ctx] = makeCanvas(128);
    ctx.clearRect(0, 0, 128, 128);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.22, 'rgba(255,212,115,0.92)');
    g.addColorStop(0.55, 'rgba(255,112,24,0.45)');
    g.addColorStop(1, 'rgba(255,80,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    // Star streaks
    ctx.save();
    ctx.translate(64, 64);
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      const sg = ctx.createLinearGradient(0, -60, 0, 60);
      sg.addColorStop(0, 'rgba(255,160,40,0)');
      sg.addColorStop(0.5, 'rgba(255,240,190,0.95)');
      sg.addColorStop(1, 'rgba(255,160,40,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(-5, -60, 10, 120);
    }
    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);
    this.muzzleFlashTex = tex;
    return tex;
  }

  /**
   * Realistic cratered bullet-hole decal with dark center & spalled concrete halo.
   */
  public getBulletHoleTexture(): THREE.CanvasTexture {
    if (this.bulletHoleTex) return this.bulletHoleTex;
    const [c, ctx] = makeCanvas(64);
    ctx.clearRect(0, 0, 64, 64);
    const halo = ctx.createRadialGradient(32, 32, 4, 32, 32, 28);
    halo.addColorStop(0, 'rgba(12,12,14,0.95)');
    halo.addColorStop(0.32, 'rgba(26,28,32,0.8)');
    halo.addColorStop(0.58, 'rgba(175,172,166,0.45)');
    halo.addColorStop(1, 'rgba(140,138,132,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(32, 32, 28, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);
    this.bulletHoleTex = tex;
    return tex;
  }

  /**
   * Billowing organic smoke puff sprite texture.
   */
  public getSmokePuffTexture(): THREE.CanvasTexture {
    if (this.smokePuffTex) return this.smokePuffTex;
    const [c, ctx] = makeCanvas(64);
    ctx.clearRect(0, 0, 64, 64);
    const r = seededRand(992);
    for (let i = 0; i < 6; i++) {
      const cx = 24 + r() * 16;
      const cy = 24 + r() * 16;
      const rad = 16 + r() * 10;
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
      g.addColorStop(0, 'rgba(215,220,226,0.34)');
      g.addColorStop(0.6, 'rgba(165,172,180,0.16)');
      g.addColorStop(1, 'rgba(140,148,158,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);
    this.smokePuffTex = tex;
    return tex;
  }

  public getSoftParticleTexture(): THREE.CanvasTexture {
    if (this.softParticleTex) return this.softParticleTex;
    const [c, ctx] = makeCanvas(32);
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);
    this.softParticleTex = tex;
    return tex;
  }

  public createOrbitalRing(): THREE.Group {
    const group = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(138, 1.15, 8, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.24,
      fog: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI * 0.42;
    ring.rotation.y = 0.22;
    group.add(ring);

    // Outer lattice rail
    const railGeo = new THREE.TorusGeometry(142, 0.55, 6, 96);
    const railMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.16,
      fog: false,
    });
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.rotation.x = Math.PI * 0.42;
    rail.rotation.y = 0.22;
    group.add(rail);

    // Broken glowing relay arc segment
    const arcGeo = new THREE.TorusGeometry(138, 1.9, 8, 48, Math.PI * 0.4);
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.36,
      fog: false,
    });
    const arc = new THREE.Mesh(arcGeo, arcMat);
    arc.rotation.x = Math.PI * 0.42;
    arc.rotation.y = 0.22;
    arc.rotation.z = 0.88;
    group.add(arc);

    group.position.set(0, 62, -25);
    return group;
  }

  public getPolymerMaterial(): THREE.MeshStandardMaterial {
    const key = 'wpn_shared_polymer';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;
    return this.registerExtraMaterial(
      key,
      new THREE.MeshStandardMaterial({ color: 0x202429, roughness: 0.84, metalness: 0.08 })
    );
  }

  public getRubberMaterial(): THREE.MeshStandardMaterial {
    const key = 'wpn_shared_rubber';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;
    return this.registerExtraMaterial(
      key,
      new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.94, metalness: 0.04 })
    );
  }

  public getBrassMaterial(): THREE.MeshStandardMaterial {
    const key = 'wpn_shared_brass';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;
    return this.registerExtraMaterial(
      key,
      new THREE.MeshStandardMaterial({ color: 0xc9a246, roughness: 0.24, metalness: 0.94 })
    );
  }

  public getOpticLensMaterial(
    kind: 'coated' | 'ruby',
    forViewmodel: boolean
  ): THREE.MeshPhysicalMaterial {
    const key = `wpn_lens_${kind}_${forViewmodel ? 'vm' : 'wp'}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshPhysicalMaterial | undefined;
    if (cached) return cached;
    const mat =
      kind === 'coated'
        ? new THREE.MeshPhysicalMaterial({
            color: 0x3b86aa,
            transparent: true,
            opacity: forViewmodel ? 0.16 : 0.38,
            roughness: 0.03,
            metalness: forViewmodel ? 0.1 : 0.32,
            clearcoat: 1.0,
            clearcoatRoughness: 0.02,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        : new THREE.MeshPhysicalMaterial({
            color: 0xb8382c,
            emissive: new THREE.Color(0x2e0b08),
            emissiveIntensity: forViewmodel ? 0.05 : 0.22,
            transparent: true,
            opacity: forViewmodel ? 0.15 : 0.44,
            roughness: 0.02,
            metalness: forViewmodel ? 0.1 : 0.35,
            clearcoat: 1.0,
            clearcoatRoughness: 0.01,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
    return this.registerExtraMaterial(key, mat);
  }

  public getReticleMaterial(kind: 'red_dot' | 'holo'): THREE.MeshBasicMaterial {
    const key = `wpn_reticle_${kind}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshBasicMaterial | undefined;
    if (cached) return cached;

    const S = 128;
    const [c, ctx] = makeCanvas(S);
    ctx.clearRect(0, 0, S, S);
    if (kind === 'red_dot') {
      const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 38);
      g.addColorStop(0, 'rgba(255,245,240,1)');
      g.addColorStop(0.24, 'rgba(255,58,42,0.96)');
      g.addColorStop(0.55, 'rgba(255,40,30,0.34)');
      g.addColorStop(1, 'rgba(255,30,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(64, 64, 38, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(255,56,40,0.96)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(64, 64, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,62,48,0.96)';
      for (const [x, y, w, h] of [
        [61, 14, 6, 16],
        [61, 98, 6, 16],
        [14, 61, 16, 6],
        [98, 61, 16, 6],
      ]) {
        ctx.fillRect(x, y, w, h);
      }
      ctx.beginPath();
      ctx.arc(64, 64, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);
    return this.registerExtraMaterial(
      key,
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
  }

  public getCustomReticleMaterial(shape: ReticleShape, colorHex: string): THREE.MeshBasicMaterial {
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(colorHex) ? colorHex.toLowerCase() : '#ff4b4b';
    const key = `wpn_custom_reticle_${shape}_${safeColor}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshBasicMaterial | undefined;
    if (cached) return cached;
    const canvas = createCustomReticleCanvas(shape, safeColor, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);
    return this.registerExtraMaterial(
      key,
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
  }

  public getWeaponWearMaterial(
    baseMat: THREE.MeshStandardMaterial,
    wear: number
  ): THREE.MeshStandardMaterial {
    const bucket = Math.round(Math.max(0, Math.min(1, wear)) * 10);
    const key = `wpn_wear_${baseMat.uuid}_${bucket}`;
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;

    const w = bucket / 10;
    const mat = baseMat.clone();
    const wearCanvas = createWeaponWearCanvas(w, 256);
    const wearTex = new THREE.CanvasTexture(wearCanvas);
    wearTex.wrapS = THREE.RepeatWrapping;
    wearTex.wrapT = THREE.RepeatWrapping;
    this.texturesToDispose.push(wearTex);

    mat.roughness = Math.min(0.95, baseMat.roughness + w * 0.24);
    mat.metalness = Math.min(0.95, baseMat.metalness + w * 0.16);
    // Blend subtle gunmetal scratch map via emissiveMap? Better: bump/roughness variation preserves camo color!
    mat.bumpMap = wearTex;
    mat.bumpScale = 0.012 + w * 0.025;
    mat.roughnessMap = wearTex;
    return this.registerExtraMaterial(key, mat);
  }

  public getGlassCrackTexture(stage: 0 | 1 | 2 | 3): THREE.CanvasTexture {
    const tex = createGlassCrackTexture(stage, 256);
    this.texturesToDispose.push(tex);
    return tex;
  }

  public getWeaponLightLensMaterial(): THREE.MeshStandardMaterial {
    const key = 'wpn_light_lens';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;
    return this.registerExtraMaterial(
      key,
      new THREE.MeshStandardMaterial({
        color: 0xfff0cc,
        emissive: new THREE.Color(0xffdfa0),
        emissiveIntensity: 1.5,
        roughness: 0.08,
        metalness: 0.25,
      })
    );
  }

  public getWeaponLightConeMaterial(): THREE.MeshBasicMaterial {
    const key = 'wpn_light_cone';
    const cached = this.extraMatCache.get(key) as THREE.MeshBasicMaterial | undefined;
    if (cached) return cached;

    const S = 128;
    const [c, ctx] = makeCanvas(S);
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, 'rgba(255,232,188,0.88)');
    g.addColorStop(0.25, 'rgba(255,230,186,0.34)');
    g.addColorStop(0.7, 'rgba(255,230,186,0.07)');
    g.addColorStop(1, 'rgba(255,230,186,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);

    return this.registerExtraMaterial(
      key,
      new THREE.MeshBasicMaterial({
        color: 0xffe6ba,
        map: tex,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
  }

  public getLaserMaterials(): {
    dot: THREE.MeshBasicMaterial;
    beam: THREE.MeshBasicMaterial;
  } {
    const dotKey = 'wpn_laser_dot';
    const beamKey = 'wpn_laser_beam';
    let dot = this.extraMatCache.get(dotKey) as THREE.MeshBasicMaterial | undefined;
    let beam = this.extraMatCache.get(beamKey) as THREE.MeshBasicMaterial | undefined;
    if (!dot) {
      dot = this.registerExtraMaterial(
        dotKey,
        new THREE.MeshBasicMaterial({
          color: 0x38ffad,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
    }
    if (!beam) {
      beam = this.registerExtraMaterial(
        beamKey,
        new THREE.MeshBasicMaterial({
          color: 0x38e89e,
          transparent: true,
          opacity: 0.32,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
    }
    return { dot, beam };
  }

  public getCuffMaterial(): THREE.MeshStandardMaterial {
    const key = 'vm_shared_cuff';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;
    return this.registerExtraMaterial(
      key,
      new THREE.MeshStandardMaterial({ color: 0x1b1e23, roughness: 0.72, metalness: 0.14 })
    );
  }

  public getKnuckleMaterial(): THREE.MeshStandardMaterial {
    const key = 'vm_shared_knuckle';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;
    return this.registerExtraMaterial(
      key,
      new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 0.48, metalness: 0.35 })
    );
  }

  public getWatchDialMaterial(): THREE.MeshStandardMaterial {
    const key = 'vm_shared_watch_dial';
    const cached = this.extraMatCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (cached) return cached;
    return this.registerExtraMaterial(
      key,
      new THREE.MeshStandardMaterial({
        color: 0xd8dedc,
        map: this.getWatchDialTexture(),
        emissive: new THREE.Color(0x162922),
        emissiveIntensity: 0.22,
        roughness: 0.14,
        metalness: 0.25,
      })
    );
  }

  public getMuzzleSmokeMaterial(): THREE.MeshBasicMaterial {
    const key = 'vm_muzzle_smoke';
    const cached = this.extraMatCache.get(key) as THREE.MeshBasicMaterial | undefined;
    if (cached) return cached;
    return this.registerExtraMaterial(
      key,
      new THREE.MeshBasicMaterial({
        map: this.getSmokePuffTexture(),
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
  }

  /**
   * Smoothly drives cached floor, concrete, asphalt, and container materials between dry
   * and rain-soaked PBR roughness / envMapIntensity during Static Surge storms.
   */
  public applyWetness(wetness: number): void {
    const w = Math.max(0, Math.min(1, wetness));
    const applyToMat = (mat: THREE.MeshStandardMaterial) => {
      if (typeof mat.userData.baseRoughness !== 'number') {
        mat.userData.baseRoughness = mat.roughness;
        mat.userData.baseEnvIntensity = mat.envMapIntensity ?? 1.0;
      }
      const baseR = mat.userData.baseRoughness as number;
      const baseE = mat.userData.baseEnvIntensity as number;
      mat.roughness = Math.max(0.14, baseR * (1 - w * 0.56));
      mat.envMapIntensity = baseE + w * 0.68;
    };
    this.floorMatCache.forEach(applyToMat);
    this.materialCache.forEach(applyToMat);
  }

  public isSharedMaterial(mat: THREE.Material): boolean {
    if (mat.userData?.shared) return true;
    return this.sharedMaterialSet.has(mat);
  }

  public dispose(): void {
    this.materialCache.forEach((m) => m.dispose());
    this.materialCache.clear();
    this.floorMatCache.clear();
    this.camoCache.forEach((m) => m.dispose());
    this.camoCache.clear();
    this.fabricCache.forEach((m) => m.dispose());
    this.fabricCache.clear();
    this.extraMatCache.forEach((m) => m.dispose());
    this.extraMatCache.clear();
    this.materialsToDispose.forEach((m) => m.dispose());
    this.materialsToDispose = [];
    this.sharedMaterialSet.clear();
    this.contactShadowMat?.dispose();
    this.contactShadowMat = null;
    this.waterNormalTex = null;
    this.watchDialTex = null;
    this.muzzleFlashTex = null;
    this.bulletHoleTex = null;
    this.smokePuffTex = null;
    this.softParticleTex = null;
    this.skyUniforms = null;
    this.waterUniforms = null;
    this.puddleUniforms = null;
    for (const t of this.texturesToDispose) {
      t.dispose();
    }
    this.texturesToDispose = [];
  }
}
