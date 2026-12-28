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

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export class TextureFactory {
  private materialCache = new Map<MaterialSurface, THREE.MeshStandardMaterial>();
  private camoCache = new Map<CamoId, THREE.MeshStandardMaterial>();
  private texturesToDispose: THREE.Texture[] = [];
  private maxAnisotropy = 1;
  private contactShadowMat: THREE.MeshBasicMaterial | null = null;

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

  public getSurfaceMaterial(surface: MaterialSurface): THREE.MeshStandardMaterial {
    const cached = this.materialCache.get(surface);
    if (cached) return cached;

    let mat: THREE.MeshStandardMaterial;

    switch (surface) {
      case 'concrete': {
        const [c, ctx] = makeCanvas(256);
        const [b, bctx] = makeCanvas(256);
        const r = seededRand(101);
        ctx.fillStyle = '#7c8187';
        ctx.fillRect(0, 0, 256, 256);
        bctx.fillStyle = '#808080';
        bctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 2400; i++) {
          const x = r() * 256;
          const y = r() * 256;
          const v = 105 + Math.floor(r() * 48);
          ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.18)`;
          ctx.fillRect(x, y, 2 + r() * 4, 2 + r() * 4);
          const bv = 90 + Math.floor(r() * 80);
          bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
          bctx.fillRect(x, y, 2, 2);
        }
        // Subtle expansion joints
        ctx.strokeStyle = 'rgba(40,45,52,0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(2, 2, 252, 252);
        ctx.beginPath();
        ctx.moveTo(0, 128);
        ctx.lineTo(256, 128);
        ctx.moveTo(128, 0);
        ctx.lineTo(128, 256);
        ctx.stroke();

        bctx.strokeStyle = '#303030';
        bctx.lineWidth = 3;
        bctx.strokeRect(2, 2, 252, 252);

        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          bumpMap: this.wrapTex(b, false),
          bumpScale: 0.035,
          roughness: 0.88,
          metalness: 0.06,
        });
        break;
      }

      case 'asphalt': {
        const [c, ctx] = makeCanvas(256);
        const [b, bctx] = makeCanvas(256);
        const r = seededRand(202);
        ctx.fillStyle = '#3a3e44';
        ctx.fillRect(0, 0, 256, 256);
        bctx.fillStyle = '#7c7c7c';
        bctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 3600; i++) {
          const x = r() * 256;
          const y = r() * 256;
          const v = 42 + Math.floor(r() * 54);
          ctx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
          ctx.fillRect(x, y, 2, 2);
          bctx.fillStyle = `rgb(${v * 2},${v * 2},${v * 2})`;
          bctx.fillRect(x, y, 2, 2);
        }
        // Faint rail stripe wear
        ctx.fillStyle = 'rgba(210,180,120,0.08)';
        ctx.fillRect(0, 118, 256, 20);
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          bumpMap: this.wrapTex(b, false),
          bumpScale: 0.04,
          roughness: 0.92,
          metalness: 0.08,
        });
        break;
      }

      case 'metal': {
        const [c, ctx] = makeCanvas(256);
        const [b, bctx] = makeCanvas(256);
        const r = seededRand(303);
        ctx.fillStyle = '#505964';
        ctx.fillRect(0, 0, 256, 256);
        bctx.fillStyle = '#808080';
        bctx.fillRect(0, 0, 256, 256);
        // Brushed lines
        for (let y = 0; y < 256; y += 2) {
          const alpha = 0.03 + r() * 0.07;
          ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
          ctx.fillRect(0, y, 256, 1);
        }
        // Riveted panels
        ctx.strokeStyle = 'rgba(20,24,30,0.7)';
        ctx.lineWidth = 3;
        ctx.strokeRect(4, 4, 248, 120);
        ctx.strokeRect(4, 132, 248, 120);
        bctx.strokeStyle = '#333';
        bctx.lineWidth = 4;
        bctx.strokeRect(4, 4, 248, 120);
        bctx.strokeRect(4, 132, 248, 120);
        for (let x = 18; x < 245; x += 28) {
          for (const y of [16, 112, 144, 240]) {
            ctx.fillStyle = '#737f8c';
            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fill();
            bctx.fillStyle = '#efefef';
            bctx.beginPath();
            bctx.arc(x, y, 3.2, 0, Math.PI * 2);
            bctx.fill();
          }
        }
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          bumpMap: this.wrapTex(b, false),
          bumpScale: 0.04,
          roughness: 0.42,
          metalness: 0.72,
        });
        break;
      }

      case 'container_amber':
      case 'container_teal':
      case 'container_slate': {
        const [c, ctx] = makeCanvas(256);
        const [b, bctx] = makeCanvas(256);
        const r = seededRand(surface === 'container_amber' ? 401 : surface === 'container_teal' ? 402 : 403);
        const baseColor =
          surface === 'container_amber'
            ? '#b86f1e'
            : surface === 'container_teal'
              ? '#245866'
              : '#3c4652';
        ctx.fillStyle = baseColor;
        ctx.fillRect(0, 0, 256, 256);
        bctx.fillStyle = '#808080';
        bctx.fillRect(0, 0, 256, 256);
        // Vertical corrugated ribs
        for (let x = 0; x < 256; x += 16) {
          ctx.fillStyle = 'rgba(0,0,0,0.22)';
          ctx.fillRect(x, 0, 5, 256);
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(x + 5, 0, 4, 256);

          bctx.fillStyle = '#383838';
          bctx.fillRect(x, 0, 6, 256);
          bctx.fillStyle = '#dcdcdc';
          bctx.fillRect(x + 6, 0, 6, 256);
        }
        // Horizontal steel frame bands
        ctx.fillStyle = 'rgba(18,22,28,0.5)';
        ctx.fillRect(0, 0, 256, 16);
        ctx.fillRect(0, 240, 256, 16);
        // Weathering speckles
        for (let i = 0; i < 450; i++) {
          ctx.fillStyle = r() > 0.5 ? 'rgba(28,18,12,0.16)' : 'rgba(255,255,255,0.06)';
          ctx.fillRect(r() * 256, r() * 256, 3 + r() * 6, 2 + r() * 8);
        }
        // Stencil band
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.fillRect(24, 38, 64, 10);
        ctx.fillRect(24, 54, 40, 5);
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          bumpMap: this.wrapTex(b, false),
          bumpScale: 0.055,
          roughness: 0.58,
          metalness: 0.42,
        });
        break;
      }

      case 'caution': {
        const [c, ctx] = makeCanvas(256);
        ctx.fillStyle = '#d4941a';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#1b1f26';
        for (let i = -256; i < 512; i += 48) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + 24, 0);
          ctx.lineTo(i + 24 + 256, 256);
          ctx.lineTo(i + 256, 256);
          ctx.closePath();
          ctx.fill();
        }
        // Scuff overlay
        const r = seededRand(505);
        for (let i = 0; i < 400; i++) {
          ctx.fillStyle = 'rgba(0,0,0,0.12)';
          ctx.fillRect(r() * 256, r() * 256, 4, 2);
        }
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          roughness: 0.62,
          metalness: 0.25,
        });
        break;
      }

      case 'tile': {
        const [c, ctx] = makeCanvas(256);
        const [b, bctx] = makeCanvas(256);
        ctx.fillStyle = '#535c68';
        ctx.fillRect(0, 0, 256, 256);
        bctx.fillStyle = '#a0a0a0';
        bctx.fillRect(0, 0, 256, 256);
        const r = seededRand(606);
        for (let gx = 0; gx < 4; gx++) {
          for (let gy = 0; gy < 4; gy++) {
            const shade = 74 + Math.floor(r() * 24);
            ctx.fillStyle = `rgb(${shade},${shade + 6},${shade + 14})`;
            ctx.fillRect(gx * 64 + 2, gy * 64 + 2, 60, 60);
            bctx.fillStyle = '#c8c8c8';
            bctx.fillRect(gx * 64 + 3, gy * 64 + 3, 58, 58);
          }
        }
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          bumpMap: this.wrapTex(b, false),
          bumpScale: 0.025,
          roughness: 0.36,
          metalness: 0.22,
        });
        break;
      }

      case 'wood': {
        const [c, ctx] = makeCanvas(256);
        const [b, bctx] = makeCanvas(256);
        const r = seededRand(707);
        ctx.fillStyle = '#8e653a';
        ctx.fillRect(0, 0, 256, 256);
        bctx.fillStyle = '#808080';
        bctx.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 256; y += 3) {
          ctx.fillStyle = r() > 0.5 ? 'rgba(40,22,8,0.16)' : 'rgba(255,220,170,0.08)';
          ctx.fillRect(0, y, 256, 2);
          bctx.fillStyle = r() > 0.5 ? '#666' : '#a8a8a8';
          bctx.fillRect(0, y, 256, 2);
        }
        // Crate cross bracing
        ctx.strokeStyle = '#5a3d20';
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, 242, 242);
        ctx.beginPath();
        ctx.moveTo(14, 14);
        ctx.lineTo(242, 242);
        ctx.stroke();
        bctx.strokeStyle = '#dcdcdc';
        bctx.lineWidth = 12;
        bctx.strokeRect(7, 7, 242, 242);
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          bumpMap: this.wrapTex(b, false),
          bumpScale: 0.05,
          roughness: 0.84,
          metalness: 0.04,
        });
        break;
      }

      case 'glass': {
        mat = new THREE.MeshStandardMaterial({
          color: 0x99d9ea,
          transparent: true,
          opacity: 0.36,
          roughness: 0.08,
          metalness: 0.25,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        break;
      }

      case 'conduit': {
        const [c, ctx] = makeCanvas(128);
        ctx.fillStyle = '#2b2418';
        ctx.fillRect(0, 0, 128, 128);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(0, 26, 128, 18);
        ctx.fillRect(0, 84, 128, 18);
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          emissive: new THREE.Color('#d97706'),
          emissiveIntensity: 0.65,
          roughness: 0.35,
          metalness: 0.65,
        });
        break;
      }

      case 'brick': {
        const [c, ctx] = makeCanvas(256);
        const [b, bctx] = makeCanvas(256);
        const r = seededRand(808);
        ctx.fillStyle = '#3b3735';
        ctx.fillRect(0, 0, 256, 256);
        bctx.fillStyle = '#404040';
        bctx.fillRect(0, 0, 256, 256);
        for (let row = 0; row < 16; row++) {
          const offset = (row % 2) * 16;
          for (let col = -1; col < 9; col++) {
            const v = 78 + Math.floor(r() * 34);
            ctx.fillStyle = `rgb(${v + 12},${v - 2},${v - 10})`;
            ctx.fillRect(col * 32 + offset + 2, row * 16 + 2, 28, 12);
            bctx.fillStyle = '#c8c8c8';
            bctx.fillRect(col * 32 + offset + 2, row * 16 + 2, 28, 12);
          }
        }
        mat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: this.wrapTex(c, true),
          bumpMap: this.wrapTex(b, false),
          bumpScale: 0.05,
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
    if (base.map) {
      const m = base.map.clone();
      m.repeat.set(Math.max(1, Math.round(sizeX / 5)), Math.max(1, Math.round(sizeZ / 5)));
      m.needsUpdate = true;
      base.map = m;
      this.texturesToDispose.push(m);
    }
    if (base.bumpMap) {
      const bm = base.bumpMap.clone();
      bm.repeat.set(Math.max(1, Math.round(sizeX / 5)), Math.max(1, Math.round(sizeZ / 5)));
      bm.needsUpdate = true;
      base.bumpMap = bm;
      this.texturesToDispose.push(bm);
    }
    return base;
  }

  public getCamoMaterial(camoId: CamoId): THREE.MeshStandardMaterial {
    const cached = this.camoCache.get(camoId);
    if (cached) return cached;

    const camo = CAMOS[camoId] ?? CAMOS.matte_carbon;
    const [c, ctx] = makeCanvas(256);
    const r = seededRand(camoId.length * 97 + camo.unlockKills * 13 + 7);

    ctx.fillStyle = camo.primaryHex;
    ctx.fillRect(0, 0, 256, 256);

    switch (camo.pattern) {
      case 'carbon':
        ctx.fillStyle = camo.secondaryHex;
        for (let y = 0; y < 256; y += 8) {
          for (let x = ((y / 8) % 2) * 8; x < 256; x += 16) {
            ctx.fillRect(x, y, 8, 4);
          }
        }
        break;
      case 'grid':
        ctx.strokeStyle = camo.secondaryHex;
        ctx.lineWidth = 2;
        for (let i = 0; i < 256; i += 24) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i, 256);
          ctx.moveTo(0, i);
          ctx.lineTo(256, i);
          ctx.stroke();
        }
        ctx.fillStyle = camo.accentHex;
        for (let i = 0; i < 16; i++) {
          ctx.fillRect(Math.floor(r() * 10) * 24, Math.floor(r() * 10) * 24, 24, 24);
        }
        break;
      case 'hazard':
        ctx.fillStyle = camo.secondaryHex;
        for (let i = -256; i < 512; i += 44) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + 20, 0);
          ctx.lineTo(i + 20 + 256, 256);
          ctx.lineTo(i + 256, 256);
          ctx.closePath();
          ctx.fill();
        }
        ctx.fillStyle = camo.accentHex;
        ctx.fillRect(0, 120, 256, 14);
        break;
      case 'rust':
        for (let i = 0; i < 420; i++) {
          ctx.fillStyle = r() > 0.45 ? camo.secondaryHex : camo.accentHex;
          ctx.globalAlpha = 0.25 + r() * 0.4;
          ctx.fillRect(r() * 256, r() * 256, 6 + r() * 18, 4 + r() * 14);
        }
        ctx.globalAlpha = 1;
        break;
      case 'static':
        for (let i = 0; i < 520; i++) {
          ctx.fillStyle = r() > 0.72 ? camo.accentHex : r() > 0.35 ? camo.secondaryHex : camo.primaryHex;
          ctx.fillRect(
            Math.floor(r() * 32) * 8,
            Math.floor(r() * 32) * 8,
            8 + Math.floor(r() * 3) * 8,
            8
          );
        }
        break;
      case 'gold':
        ctx.fillStyle = camo.secondaryHex;
        for (let i = 0; i < 8; i++) {
          ctx.fillRect(0, i * 32 + 24, 256, 5);
        }
        ctx.strokeStyle = camo.accentHex;
        ctx.lineWidth = 3;
        for (let i = -256; i < 512; i += 64) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + 256, 256);
          ctx.stroke();
        }
        break;
    }

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.wrapTex(c, true),
      roughness: camo.roughness,
      metalness: camo.metalness,
    });
    this.camoCache.set(camoId, mat);
    return mat;
  }

  public getContactShadowMaterial(): THREE.MeshBasicMaterial {
    if (this.contactShadowMat) return this.contactShadowMat;
    const [c, ctx] = makeCanvas(128);
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, 'rgba(0,0,0,0.6)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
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
      opacity: 0.55,
    });
    return this.contactShadowMat;
  }

  public createSkyDome(topHex: string, horizonHex: string): THREE.Mesh {
    const [c, ctx] = makeCanvas(512);
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, topHex);
    g.addColorStop(0.52, horizonHex);
    g.addColorStop(0.65, '#1e2730');
    g.addColorStop(1, '#0e1319');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle atmospheric cloud wisps
    const r = seededRand(999);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 42; i++) {
      ctx.beginPath();
      ctx.ellipse(r() * 512, 120 + r() * 140, 28 + r() * 68, 5 + r() * 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.texturesToDispose.push(tex);

    const geo = new THREE.SphereGeometry(220, 24, 16);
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

  public createOrbitalRing(): THREE.Group {
    const group = new THREE.Group();
    const ringGeo = new THREE.TorusGeometry(135, 1.35, 8, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.28,
      fog: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI * 0.42;
    ring.rotation.y = 0.22;
    group.add(ring);

    // Broken glowing relay arc segment
    const arcGeo = new THREE.TorusGeometry(135, 2.2, 8, 48, Math.PI * 0.42);
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.42,
      fog: false,
    });
    const arc = new THREE.Mesh(arcGeo, arcMat);
    arc.rotation.x = Math.PI * 0.42;
    arc.rotation.y = 0.22;
    arc.rotation.z = 0.9;
    group.add(arc);

    group.position.set(0, 62, -25);
    return group;
  }

  public dispose(): void {
    this.materialCache.forEach((m) => m.dispose());
    this.materialCache.clear();
    this.camoCache.forEach((m) => m.dispose());
    this.camoCache.clear();
    this.contactShadowMat?.dispose();
    this.contactShadowMat = null;
    for (const t of this.texturesToDispose) {
      t.dispose();
    }
    this.texturesToDispose = [];
  }
}
