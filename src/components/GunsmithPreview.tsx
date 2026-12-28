'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { buildWeaponMesh } from '../game/rendering/MeshBuilders';
import { TextureFactory } from '../game/rendering/TextureFactory';
import { AttachmentSelection, CamoId, WeaponId } from '../game/types';

interface GunsmithPreviewProps {
  weaponId: WeaponId;
  attachments: AttachmentSelection;
  camo: CamoId;
}

function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function GunsmithPreview({ weaponId, attachments, camo }: GunsmithPreviewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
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
    scene.background = new THREE.Color(0x090d14);

    const textures = new TextureFactory(renderer.capabilities.getMaxAnisotropy());
    const pmrem = new THREE.PMREMGenerator(renderer);
    const studioEnvScene = textures.createStudioEnvironmentScene();
    const envRT = pmrem.fromScene(studioEnvScene, 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xbde2ff, 0x2a313c, 1.35);
    const key = new THREE.DirectionalLight(0xffe6c2, 3.0);
    key.position.set(2.4, 2.2, 3.4);
    const rim = new THREE.DirectionalLight(0x52c8fa, 1.75);
    rim.position.set(-2.6, 2.0, -2.4);
    const fill = new THREE.DirectionalLight(0xdbeafe, 1.35);
    fill.position.set(-1.6, 0.9, 2.8);
    scene.add(hemi, key, rim, fill);

    // Machined armorer turntable pedestal with brushed steel rim & subtle radial ticks
    const pedGroup = new THREE.Group();
    pedGroup.position.y = -0.26;
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.62, 0.035, 48),
      new THREE.MeshStandardMaterial({ color: 0x10161e, roughness: 0.68, metalness: 0.32 })
    );
    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.555, 0.009, 10, 64),
      new THREE.MeshStandardMaterial({ color: 0x8ea0b2, roughness: 0.24, metalness: 0.92 })
    );
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.017;
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.37, 0.382, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.019;
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.45 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.002, i % 3 === 0 ? 0.06 : 0.032), tickMat);
      tick.position.set(Math.sin(a) * 0.46, 0.019, Math.cos(a) * 0.46);
      tick.rotation.y = a;
      pedGroup.add(tick);
    }
    pedGroup.add(ped, rimRing, innerRing);
    scene.add(pedGroup);

    const camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 20);
    const weaponHolder = new THREE.Group();
    scene.add(weaponHolder);

    stateRef.current.scene = scene;
    stateRef.current.weaponGroup = weaponHolder;
    stateRef.current.textures = textures;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const doRender = () => {
      if (disposed) return;
      const st = stateRef.current;
      const r = st.dist;
      camera.position.set(
        Math.sin(st.yaw) * Math.cos(st.pitch) * r,
        Math.sin(st.pitch) * r,
        Math.cos(st.yaw) * Math.cos(st.pitch) * r
      );
      camera.lookAt(0, 0, -0.05);
      renderer.render(scene, camera);
    };

    const afterDraw = (done: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(done, 60);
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
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(done, 55);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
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

    stateRef.current.requestRender = requestRender;

    // Rebuild weapon mesh immediately and paint first frame synchronously
    const rig = buildWeaponMesh(weaponId, attachments, camo, textures, false);
    weaponHolder.add(rig.group);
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
      stateRef.current.yaw -= dx * 0.011;
      stateRef.current.pitch = Math.max(-0.5, Math.min(0.85, stateRef.current.pitch + dy * 0.009));
      requestRender();
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      stateRef.current.dist = Math.max(0.65, Math.min(1.65, stateRef.current.dist + e.deltaY * 0.001));
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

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
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      ro.disconnect();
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
    st.weaponGroup.clear();
    const rig = buildWeaponMesh(weaponId, attachments, camo, st.textures, false);
    st.weaponGroup.add(rig.group);
    st.requestRender?.();
  }, [weaponId, attachments, camo]);

  return (
    <div className="relative w-full h-full min-h-[260px] bg-[#0C1118] border border-white/10">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      <div className="absolute bottom-2.5 right-3 text-[10px] font-mono-num tracking-widest text-slate-400 pointer-events-none">
        DRAG TO ORBIT · SCROLL TO ZOOM
      </div>
    </div>
  );
}
