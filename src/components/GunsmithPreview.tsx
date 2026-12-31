'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { disposeObjectTree } from '../game/rendering/Disposal';
import { buildWeaponMesh } from '../game/rendering/MeshBuilders';
import { TextureFactory } from '../game/rendering/TextureFactory';
import { AttachmentSelection, CamoId, ReticleShape, WeaponId } from '../game/types';

interface GunsmithPreviewProps {
  weaponId: WeaponId;
  attachments: AttachmentSelection;
  camo: CamoId;
  weaponWear?: number;
  reticleShape?: ReticleShape;
  reticleColor?: string;
}

let cachedSoftwareGl: boolean | null = null;

function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export function GunsmithPreview({
  weaponId,
  attachments,
  camo,
  weaponWear,
  reticleShape,
  reticleColor,
}: GunsmithPreviewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const didMountBuildRef = useRef(false);
  const stateRef = useRef<{
    scene: THREE.Scene | null;
    weaponGroup: THREE.Group | null;
    textures: TextureFactory | null;
    requestRender: (() => void) | null;
    yaw: number;
    pitch: number;
    dist: number;
  }>({
    scene: null,
    weaponGroup: null,
    textures: null,
    requestRender: null,
    yaw: 0.65,
    pitch: 0.22,
    dist: 1.05,
  });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const isSoftware = detectSoftwareGl();
    const w = Math.max(100, el.clientWidth);
    const h = Math.max(100, el.clientHeight);

    const renderer = new THREE.WebGLRenderer({ antialias: !isSoftware, alpha: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftware ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x16191e);

    const textures = new TextureFactory(renderer.capabilities.getMaxAnisotropy());
    const pmrem = new THREE.PMREMGenerator(renderer);
    const studioEnvScene = textures.createStudioEnvironmentScene();
    const envRT = pmrem.fromScene(studioEnvScene, 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    stateRef.current.yaw = 0.58;
    stateRef.current.pitch = 0.19;
    stateRef.current.dist = 0.88;

    // Realistic armorer lighting: warm tungsten overhead lamp + cool daylight window fill
    const hemi = new THREE.HemisphereLight(0xc2d4e6, 0x312b24, 1.15);
    const key = new THREE.DirectionalLight(0xffe1b5, 3.4);
    key.position.set(1.8, 2.8, 2.4);
    const rim = new THREE.DirectionalLight(0xaad0f2, 1.45);
    rim.position.set(-2.6, 1.9, -1.8);
    const fill = new THREE.DirectionalLight(0xd8e4f0, 1.0);
    fill.position.set(-1.5, 0.8, 2.6);
    scene.add(hemi, key, rim, fill);

    // Authentic armorer workbench slab + rubber schematic mat + dark steel pegboard slatwall backdrop
    const benchGroup = new THREE.Group();
    benchGroup.position.y = -0.255;

    const benchSlab = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.06, 1.4),
      textures.getSurfaceMaterial('wood')
    );
    benchSlab.position.y = -0.03;
    benchGroup.add(benchSlab);

    const matSurface = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.008, 0.68),
      textures.getWorkbenchMatMaterial()
    );
    matSurface.position.y = 0.004;
    benchGroup.add(matSurface);

    // Dark powder-coated steel armory pegboard backdrop with mounting rail & subtle overhead LED strip
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 2.4),
      textures.getArmoryPegboardMaterial()
    );
    backWall.position.set(0, 0.95, -0.68);
    benchGroup.add(backWall);

    const steelMat = textures.getWeaponMetalMaterial('stainless');
    const railBar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.032, 0.025), steelMat);
    railBar.position.set(0, 0.56, -0.66);
    const ledHousing = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.032, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.45, metalness: 0.8 })
    );
    ledHousing.position.set(0, 0.82, -0.45);
    const ledTube = new THREE.Mesh(
      new THREE.BoxGeometry(1.08, 0.012, 0.028),
      new THREE.MeshBasicMaterial({ color: 0xfff1d6 })
    );
    ledTube.position.set(0, 0.802, -0.45);
    const ledGlow = new THREE.PointLight(0xffecd0, 1.35, 3.2, 2);
    ledGlow.position.set(0, 0.72, -0.42);
    // Wall-mounted steel pegboard hooks + hung spare suppressor & caliper silhouette
    for (const hx of [-0.52, -0.34, 0.38, 0.56]) {
      const hookBack = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.044, 0.012), steelMat);
      hookBack.position.set(hx, 0.56, -0.648);
      const hookPeg = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.068, 8), steelMat);
      hookPeg.rotation.x = Math.PI / 2;
      hookPeg.position.set(hx, 0.548, -0.62);
      benchGroup.add(hookBack, hookPeg);
    }
    const spareCan = new THREE.Mesh(
      new THREE.CylinderGeometry(0.019, 0.019, 0.165, 14),
      textures.getWeaponMetalMaterial('parkerized')
    );
    spareCan.rotation.z = Math.PI / 2;
    spareCan.position.set(-0.43, 0.558, -0.618);
    benchGroup.add(railBar, ledHousing, ledTube, ledGlow, spareCan);

    // Brushed steel gunsmith bench block, spare 30rd PMAG & 3 loose 5.56 NATO brass cartridges
    const gaugeBlock = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.065), steelMat);
    gaugeBlock.position.set(-0.46, 0.019, 0.16);
    gaugeBlock.rotation.y = 0.22;
    benchGroup.add(gaugeBlock);

    const spareMag = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.14, 0.066),
      new THREE.MeshStandardMaterial({ color: 0x1e2126, roughness: 0.82, metalness: 0.1 })
    );
    spareMag.position.set(-0.34, 0.078, -0.18);
    spareMag.rotation.set(0, 0.35, -0.06);
    benchGroup.add(spareMag);

    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc8a454, roughness: 0.24, metalness: 0.92 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xb87442, roughness: 0.28, metalness: 0.88 });
    for (let i = 0; i < 3; i++) {
      const round = new THREE.Group();
      const caseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.044, 10), brassMat);
      const tipMesh = new THREE.Mesh(new THREE.ConeGeometry(0.0046, 0.016, 10), copperMat);
      tipMesh.position.y = 0.03;
      round.add(caseMesh, tipMesh);
      if (i === 0) {
        round.position.set(0.46, 0.031, 0.16);
      } else {
        round.position.set(0.42 + i * 0.038, 0.013, 0.2);
        round.rotation.set(Math.PI / 2, 0.35 * i, 0.25);
      }
      benchGroup.add(round);
    }

    // Contact shadow beneath the rifle on the rubber mat
    const rifleAo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.22),
      textures.getContactShadowMaterial()
    );
    rifleAo.rotation.x = -Math.PI / 2;
    rifleAo.position.set(0, 0.011, 0);
    benchGroup.add(rifleAo);

    scene.add(benchGroup);

    const camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 20);
    const weaponHolder = new THREE.Group();
    scene.add(weaponHolder);

    const st = stateRef.current;
    st.scene = scene;
    st.weaponGroup = weaponHolder;
    st.textures = textures;

    let rafId: number | null = null;
    let timeoutId: number | null = null;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const doRender = () => {
      if (disposed) return;
      const r = st.dist;
      camera.position.set(
        Math.sin(st.yaw) * Math.cos(st.pitch) * r,
        Math.sin(st.pitch) * r,
        Math.cos(st.yaw) * Math.cos(st.pitch) * r
      );
      camera.lookAt(0, 0, -0.05);
      renderer.render(scene, camera);
    };

    const scheduleTimeout = (cb: () => void, ms: number) => {
      if (timeoutId !== null) clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        timeoutId = null;
        cb();
      }, ms);
    };

    const afterDraw = (done: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        scheduleTimeout(done, 60);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        if (sync && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED) {
          scheduleTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          scheduleTimeout(done, 55);
        }
      };
      scheduleTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        renderDirty = false;
        doRender();
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftware) afterDraw(done);
        else done();
      });
    };

    st.requestRender = requestRender;

    // Build initial weapon mesh once and paint first frame synchronously
    const rig = buildWeaponMesh(weaponId, attachments, camo, textures, false, {
      weaponWear,
      reticleShape,
      reticleColor,
    });
    weaponHolder.add(rig.group);
    didMountBuildRef.current = true;
    doRender();

    // Drag-orbit handlers
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      st.yaw -= dx * 0.011;
      st.pitch = Math.max(-0.5, Math.min(0.85, st.pitch + dy * 0.009));
      requestRender();
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      st.dist = Math.max(0.65, Math.min(1.65, st.dist + e.deltaY * 0.001));
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      const nw = Math.max(100, el.clientWidth);
      const nh = Math.max(100, el.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      requestRender();
    });
    ro.observe(el);

    return () => {
      disposed = true;
      didMountBuildRef.current = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      ro.disconnect();
      const isShared = (m: THREE.Material) => textures.isSharedMaterial(m);
      disposeObjectTree(weaponHolder, isShared);
      disposeObjectTree(benchGroup, isShared);
      disposeObjectTree(studioEnvScene, isShared);
      st.scene = null;
      st.weaponGroup = null;
      st.textures = null;
      st.requestRender = null;
      envRT.dispose();
      textures.dispose();
      renderer.dispose();
    };
    // Mount WebGL canvas once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rebuild weapon geometry whenever loadout selection changes
  useEffect(() => {
    const st = stateRef.current;
    if (!st.weaponGroup || !st.textures) return;
    if (didMountBuildRef.current) {
      didMountBuildRef.current = false;
      return;
    }
    disposeObjectTree(st.weaponGroup, (m) => st.textures?.isSharedMaterial(m) ?? false);
    st.weaponGroup.clear();
    const rig = buildWeaponMesh(weaponId, attachments, camo, st.textures, false, {
      weaponWear,
      reticleShape,
      reticleColor,
    });
    st.weaponGroup.add(rig.group);
    st.requestRender?.();
  }, [weaponId, attachments, camo, weaponWear, reticleShape, reticleColor]);

  return (
    <div className="relative w-full h-full min-h-[260px] bg-[#0C1118] border border-white/10">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      <div className="absolute bottom-2.5 right-3 text-[10px] font-mono-num tracking-widest text-slate-400 pointer-events-none">
        DRAG TO ORBIT · SCROLL TO ZOOM
      </div>
    </div>
  );
}
