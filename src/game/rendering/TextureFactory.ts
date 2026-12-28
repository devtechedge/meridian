import * as THREE from 'three';
import { CAMOS } from '../data/weapons';
import { CamoId, MaterialSurface } from '../types';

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
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

/**
 * Generates a tileable tangent-space normal map from a grayscale height canvas using Sobel derivatives.
 */
function buildNormalFromHeight(heightCanvas: HTMLCanvasElement, strength = 2.5): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export class TextureFactory {
  private materialCache = new Map<MaterialSurface, THREE.MeshStandardMaterial>();
  private camoCache = new Map<CamoId, THREE.MeshStandardMaterial>();
  private fabricCache = new Map<string, THREE.MeshStandardMaterial>();
  private texturesToDispose: THREE.Texture[] = [];
  private materialsToDispose: THREE.Material[] = [];
  private maxAnisotropy = 1;
  private contactShadowMat: THREE.MeshBasicMaterial | null = null;
  private waterNormalTex: THREE.CanvasTexture | null = null;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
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
    return mat;
  }

  public getSurfaceMaterial(surface: MaterialSurface): THREE.MeshStandardMaterial {
    const cached = this.materialCache.get(surface);
    if (cached) return cached;

    let mat: THREE.MeshStandardMaterial;

    switch (surface) {
      case 'concrete': {
        const S = 512;
        const [c, ctx] = makeCanvas(S);
        const [h, hctx] = makeCanvas(S);
        const [rm, rmctx] = makeCanvas(S);
        const cImg = ctx.createImageData(S, S);
        const hImg = hctx.createImageData(S, S);
        const rImg = rmctx.createImageData(S, S);

        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            const u = x / S;
            const v = y / S;
            const macro = fbmTileable(u, v, 4, 4, 101);
            const micro = fbmTileable(u, v, 16, 2, 137);
            const puddleNoise = fbmTileable(u, v, 3, 3, 211);
            const isDamp = Math.max(0, Math.min(1, (puddleNoise - 0.6) * 5.2));
            const stain = Math.max(0, fbmTileable(u, v, 6, 3, 307) - 0.58) * 1.4;
            const grit = (hash2d(x, y, 17) - 0.5) * 0.08;

            // Concrete albedo: weathered poured marine concrete (mid-dark, damp areas darker)
            let lum = 0.48 + (macro - 0.5) * 0.16 + (micro - 0.5) * 0.08 + grit;
            lum *= 1 - isDamp * 0.28 - stain * 0.22;
            const r = Math.min(255, Math.max(0, Math.round((lum + stain * 0.03) * 255)));
            const g = Math.min(255, Math.max(0, Math.round((lum + 0.008) * 255)));
            const b = Math.min(255, Math.max(0, Math.round((lum + 0.018 + isDamp * 0.015) * 255)));

            // Heightfield (puddles flatten smooth)
            const hVal = isDamp > 0.55 ? 112 : Math.round((macro * 0.5 + micro * 0.5 + grit) * 220);

            // Roughness: dry concrete ~0.9, damp puddles drop to ~0.18 glossy!
            const roughVal = Math.round((0.9 - isDamp * 0.72 + (micro - 0.5) * 0.1) * 255);

            const idx = (y * S + x) * 4;
            cImg.data[idx] = r;
            cImg.data[idx + 1] = g;
            cImg.data[idx + 2] = b;
            cImg.data[idx + 3] = 255;

            hImg.data[idx] = hVal;
            hImg.data[idx + 1] = hVal;
            hImg.data[idx + 2] = hVal;
            hImg.data[idx + 3] = 255;

            const rv = Math.min(255, Math.max(20, roughVal));
            rImg.data[idx] = rv;
            rImg.data[idx + 1] = rv;
            rImg.data[idx + 2] = rv;
            rImg.data[idx + 3] = 255;
          }
        }
        ctx.putImageData(cImg, 0, 0);
        hctx.putImageData(hImg, 0, 0);
        rmctx.putImageData(rImg, 0, 0);

        // Expansion joints + subtle grime bleed + hairline crack
        ctx.strokeStyle = 'rgba(26,30,36,0.72)';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, S - 4, S - 4);
        ctx.beginPath();
        ctx.moveTo(0, S / 2);
        ctx.lineTo(S, S / 2);
        ctx.moveTo(S / 2, 0);
        ctx.lineTo(S / 2, S);
        ctx.stroke();

        // Ambient grime shadow beside joints
        ctx.strokeStyle = 'rgba(22,26,32,0.18)';
        ctx.lineWidth = 14;
        ctx.strokeRect(4, 4, S - 8, S - 8);

        hctx.strokeStyle = '#181818';
        hctx.lineWidth = 6;
        hctx.strokeRect(2, 2, S - 4, S - 4);
        hctx.beginPath();
        hctx.moveTo(0, S / 2);
        hctx.lineTo(S, S / 2);
        hctx.moveTo(S / 2, 0);
        hctx.lineTo(S / 2, S);
        hctx.stroke();

        // Subtle rust tie-rod bolt holes near corners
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
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: this.wrapTex(rm, false),
          roughness: 1.0,
          metalness: 0.08,
        });
        break;
      }

      case 'asphalt': {
        const S = 512;
        const [c, ctx] = makeCanvas(S);
        const [h, hctx] = makeCanvas(S);
        const [rm, rmctx] = makeCanvas(S);
        const cImg = ctx.createImageData(S, S);
        const hImg = hctx.createImageData(S, S);
        const rImg = rmctx.createImageData(S, S);

        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            const u = x / S;
            const v = y / S;
            const macro = fbmTileable(u, v, 4, 3, 202);
            const wet = Math.max(0, Math.min(1, (fbmTileable(u, v, 3, 3, 241) - 0.58) * 5.0));
            const spec = hash2d(x, y, 223);
            const grain = (spec - 0.5) * 0.14;
            let lum = (0.19 + (macro - 0.5) * 0.07 + grain) * (1 - wet * 0.3);
            const idx = (y * S + x) * 4;
            cImg.data[idx] = Math.min(255, Math.max(0, Math.round(lum * 255)));
            cImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round((lum + 0.006) * 255)));
            cImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round((lum + 0.014) * 255)));
            cImg.data[idx + 3] = 255;

            const hv = wet > 0.6 ? 120 : Math.round(110 + grain * 260);
            hImg.data[idx] = hv;
            hImg.data[idx + 1] = hv;
            hImg.data[idx + 2] = hv;
            hImg.data[idx + 3] = 255;

            const rv = Math.min(255, Math.max(24, Math.round((0.88 - wet * 0.68) * 255)));
            rImg.data[idx] = rv;
            rImg.data[idx + 1] = rv;
            rImg.data[idx + 2] = rv;
            rImg.data[idx + 3] = 255;
          }
        }
        ctx.putImageData(cImg, 0, 0);
        hctx.putImageData(hImg, 0, 0);
        rmctx.putImageData(rImg, 0, 0);

        // Weathered painted lane strip
        ctx.fillStyle = 'rgba(218,176,88,0.16)';
        ctx.fillRect(0, S / 2 - 12, S, 24);
        const norm = buildNormalFromHeight(h, 2.4);
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          normalScale: new THREE.Vector2(0.9, 0.9),
          roughnessMap: this.wrapTex(rm, false),
          roughness: 1.0,
          metalness: 0.12,
        });
        break;
      }

      case 'metal': {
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

        // Brushed anisotropic streaks + oil smudges
        for (let y = 0; y < S; y += 2) {
          const alpha = 0.025 + r() * 0.065;
          ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
          ctx.fillRect(0, y, S, 1.5);
          const rv = 70 + Math.floor(r() * 55);
          rmctx.fillStyle = `rgb(${rv},${rv},${rv})`;
          rmctx.fillRect(0, y, S, 2);
        }

        // Subtle diamond-tread pattern on steel deck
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

        // Heavy steel panel seams & rivets
        ctx.strokeStyle = 'rgba(14,18,24,0.82)';
        ctx.lineWidth = 5;
        ctx.strokeRect(4, 4, S - 8, S / 2 - 8);
        ctx.strokeRect(4, S / 2 + 4, S - 8, S / 2 - 8);

        hctx.strokeStyle = '#181818';
        hctx.lineWidth = 7;
        hctx.strokeRect(4, 4, S - 8, S / 2 - 8);
        hctx.strokeRect(4, S / 2 + 4, S - 8, S / 2 - 8);

        // Chipped edge highlights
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

        // Oily weathering patches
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
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: this.wrapTex(rm, false),
          roughness: 1.0,
          metalness: 0.76,
        });
        break;
      }

      case 'container_amber':
      case 'container_teal':
      case 'container_slate': {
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

        // Deep trapezoidal corrugated steel ribs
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

        // Heavy welded frame rails & corner posts
        ctx.fillStyle = 'rgba(18,22,28,0.72)';
        ctx.fillRect(0, 0, S, 26);
        ctx.fillRect(0, S - 28, S, 28);
        ctx.fillRect(0, 0, 18, S);
        ctx.fillRect(S - 18, 0, 18, S);
        hctx.fillStyle = '#f2f2f2';
        hctx.fillRect(0, 0, S, 24);
        hctx.fillRect(0, S - 26, S, 26);

        // Realistic vertical rust drip streaks from top rail & bottom splash grime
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

        // Paint chips & scuffs
        for (let i = 0; i < 240; i++) {
          const cx = r() * S;
          const cy = r() * S;
          ctx.fillStyle = r() > 0.45 ? 'rgba(65,30,14,0.28)' : 'rgba(215,225,235,0.16)';
          ctx.fillRect(cx, cy, 2 + r() * 8, 2 + r() * 4);
        }

        // Authentic ISO container stencil markings
        ctx.fillStyle = 'rgba(235,240,245,0.72)';
        ctx.font = 'bold 26px monospace';
        ctx.fillText(serial, 42, 78);
        ctx.font = 'bold 16px monospace';
        ctx.fillStyle = 'rgba(235,240,245,0.52)';
        ctx.fillText('ISO 22G1 · MAX 30,480 KG', 42, 102);

        // Hazard corner placard
        ctx.fillStyle = 'rgba(235,175,35,0.85)';
        ctx.fillRect(S - 92, 54, 48, 36);
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 3;
        ctx.strokeRect(S - 92, 54, 48, 36);

        const norm = buildNormalFromHeight(h, 4.2);
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: this.wrapTex(rm, false),
          roughness: 1.0,
          metalness: 0.48,
        });
        break;
      }

      case 'caution': {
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
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughness: 0.64,
          metalness: 0.28,
        });
        break;
      }

      case 'tile': {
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
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: this.wrapTex(rm, false),
          roughness: 1.0,
          metalness: 0.25,
        });
        break;
      }

      case 'wood': {
        const S = 512;
        const [c, ctx] = makeCanvas(S);
        const [h, hctx] = makeCanvas(S);
        const r = seededRand(707);
        ctx.fillStyle = '#7e5630';
        ctx.fillRect(0, 0, S, S);
        hctx.fillStyle = '#808080';
        hctx.fillRect(0, 0, S, S);

        // Layered timber planks & grain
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

        // Timber frame + diagonal bracing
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

        // Stencil arrows
        ctx.fillStyle = 'rgba(20,16,12,0.55)';
        ctx.font = 'bold 28px monospace';
        ctx.fillText('FRAGILE', 56, 86);

        const norm = buildNormalFromHeight(h, 3.0);
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughness: 0.85,
          metalness: 0.04,
        });
        break;
      }

      case 'glass': {
        mat = new THREE.MeshPhysicalMaterial({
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
        break;
      }

      case 'conduit': {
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
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          emissive: new THREE.Color('#d97706'),
          emissiveIntensity: 0.85,
          roughness: 0.3,
          metalness: 0.72,
        });
        break;
      }

      case 'brick': {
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
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          normalMap: this.wrapTex(norm, false),
          normalScale: new THREE.Vector2(1.0, 1.0),
          roughness: 0.9,
          metalness: 0.04,
        });
        break;
      }
    }

    this.materialCache.set(surface, mat);
    return mat;
  }

  public getFloorMaterial(surface: MaterialSurface, sizeX: number, sizeZ: number): THREE.MeshStandardMaterial {
    const base = this.getSurfaceMaterial(surface).clone();
    const rx = Math.max(1, Math.round(sizeX / 7));
    const rz = Math.max(1, Math.round(sizeZ / 7));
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
    this.materialsToDispose.push(base);
    return base;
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
    return mat;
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
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    return this.contactShadowMat;
  }

  /**
   * Photorealistic atmospheric scattering sky dome with solar halo & sunlit layered cumulus clouds.
   */
  public createSkyDome(topHex: string, horizonHex: string): THREE.Mesh {
    const W = 1024;
    const H = 512;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;

    // Deep atmospheric scattering gradient
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, topHex);
    g.addColorStop(0.32, '#2d4b66');
    g.addColorStop(0.49, horizonHex);
    g.addColorStop(0.54, '#6d7b85');
    g.addColorStop(0.62, '#1f2832');
    g.addColorStop(1, '#0b1016');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Warm golden solar Mie scattering glow
    const sunX = W * 0.68;
    const sunY = H * 0.36;
    const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 220);
    halo.addColorStop(0, 'rgba(255,244,214,0.92)');
    halo.addColorStop(0.1, 'rgba(255,212,148,0.58)');
    halo.addColorStop(0.38, 'rgba(255,180,108,0.16)');
    halo.addColorStop(1, 'rgba(255,180,108,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 240, sunY - 240, 480, 480);

    // Volumetric multi-octave FBM clouds (soft, sunlit near solar azimuth, zero hard ellipse rings)
    const cloudCanvas = document.createElement('canvas');
    cloudCanvas.width = 512;
    cloudCanvas.height = 256;
    const clCtx = cloudCanvas.getContext('2d')!;
    const clImg = clCtx.createImageData(512, 256);
    const data = clImg.data;
    for (let y = 0; y < 256; y++) {
      const v = y / 256;
      // Only paint clouds between upper sky (v~0.08) and horizon haze (v~0.50)
      const bandMask = Math.max(0, 1 - Math.abs(v - 0.34) / 0.2);
      const smoothBand = bandMask * bandMask * (3 - 2 * bandMask);
      if (smoothBand <= 0.002) continue;
      for (let x = 0; x < 512; x++) {
        const u = x / 512;
        const n1 = fbmTileable(u, v * 1.8, 7, 4, 421);
        const n2 = fbmTileable(u + 0.37, v * 2.1, 14, 3, 733);
        const density = Math.max(0, (n1 * 0.68 + n2 * 0.32 - 0.36) * 2.6) * smoothBand;
        if (density <= 0.01) continue;
        // Directional sun-facing warm glow & cooler shadowed cloud undersides
        const du = Math.min(Math.abs(u - 0.68), 1 - Math.abs(u - 0.68));
        const dv = Math.abs(v - 0.36);
        const sunNear = Math.max(0, 1 - Math.hypot(du * 1.6, dv * 2.4) / 0.55);
        const shade = Math.max(0, Math.min(1, 0.45 + (0.42 - v) * 1.6 + (n2 - 0.45) * 0.8));
        const rr = Math.round(68 + shade * 145 + sunNear * 65);
        const gg = Math.round(80 + shade * 142 + sunNear * 42);
        const bb = Math.round(98 + shade * 135 + sunNear * 8);
        const aa = Math.round(Math.min(0.68, density * 0.58) * 255);
        const idx = (y * 512 + x) * 4;
        data[idx] = Math.min(255, rr);
        data[idx + 1] = Math.min(255, gg);
        data[idx + 2] = Math.min(255, bb);
        data[idx + 3] = aa;
      }
    }
    clCtx.putImageData(clImg, 0, 0);
    ctx.drawImage(cloudCanvas, 0, 0, W, H);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.texturesToDispose.push(tex);

    const geo = new THREE.SphereGeometry(225, 32, 20);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'SkyDome';
    return mesh;
  }

  public getSoftParticleTexture(): THREE.CanvasTexture {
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

  public dispose(): void {
    this.materialCache.forEach((m) => m.dispose());
    this.materialCache.clear();
    this.camoCache.forEach((m) => m.dispose());
    this.camoCache.clear();
    this.fabricCache.forEach((m) => m.dispose());
    this.fabricCache.clear();
    this.materialsToDispose.forEach((m) => m.dispose());
    this.materialsToDispose = [];
    this.contactShadowMat?.dispose();
    this.contactShadowMat = null;
    this.waterNormalTex = null;
    for (const t of this.texturesToDispose) {
      t.dispose();
    }
    this.texturesToDispose = [];
  }
}
