import * as THREE from 'three';
import { boxDefToAABB, destructibleToAABB } from '../core/Physics';
import { PERKS } from '../data/weapons';
import {
  buildBollard,
  buildCableReel,
  buildDestructibleProp,
  buildDomFlagBeacon,
  buildEuroPallet,
  buildIbcTote,
  buildOilDrum,
  buildSandbagWall,
  buildShippingCarton,
  buildTrafficCone,
} from '../rendering/MeshBuilders';
import { TextureFactory } from '../rendering/TextureFactory';
import { AABB, DestructibleKind, GameMode, MapDefinition } from '../types';

export interface BuiltDestructibleState {
  id: string;
  kind: DestructibleKind;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  mesh: THREE.Group;
  aabb: AABB;
  broken: boolean;
}

export interface MapSceneBuildParams {
  mapDef: MapDefinition;
  mode: GameMode;
  textures: TextureFactory;
  mapGroup: THREE.Group;
  isSoftwareGl: boolean;
  staticSurgeActive: boolean;
}

export interface MapSceneBuildResult {
  colliders: AABB[];
  destructibles: BuiltDestructibleState[];
  dustPoints: THREE.Points;
  dustBaseY: Float32Array;
  rainLines: THREE.LineSegments;
  rainPositions: Float32Array;
  exhaustFans: THREE.Group[];
  serverLedMeshes: Array<{ mat: THREE.MeshBasicMaterial; phase: number; baseHex: number }>;
  emergencyLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }>;
  orbitalRing: THREE.Group;
  flagVisuals: Array<{
    id: 'A' | 'B' | 'C';
    group: THREE.Group;
    ringMat: THREE.MeshBasicMaterial;
    beamMat: THREE.MeshBasicMaterial;
  }>;
  hardpointRing: THREE.Mesh | null;
  interactMarkers: THREE.Object3D[];
  rotatingLandmarks: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }>;
  ownedTextures: THREE.Texture[];
}

export function buildMapScene(params: MapSceneBuildParams): MapSceneBuildResult {
  const { mapDef, mode, textures, mapGroup, isSoftwareGl, staticSurgeActive } = params;

  const colliders: AABB[] = [];
  const destructibles: BuiltDestructibleState[] = [];
  const exhaustFans: THREE.Group[] = [];
  const serverLedMeshes: Array<{ mat: THREE.MeshBasicMaterial; phase: number; baseHex: number }> = [];
  const emergencyLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];
  const flagVisuals: MapSceneBuildResult['flagVisuals'] = [];
  const interactMarkers: THREE.Object3D[] = [];
  const rotatingLandmarks: MapSceneBuildResult['rotatingLandmarks'] = [];
  const ownedTextures: THREE.Texture[] = [];
  let hardpointRing: THREE.Mesh | null = null;

  // Real-time GLSL Rayleigh/Mie sky dome + drifting volumetric FBM clouds + broken orbital ring
  const sunDir = new THREE.Vector3(mapDef.sunPos.x, mapDef.sunPos.y, mapDef.sunPos.z).normalize();
  const sky = textures.createSkyDome(mapDef.skyTopHex, mapDef.skyHorizonHex, sunDir);
  mapGroup.add(sky);
  const orbitalRing = textures.createOrbitalRing();
  mapGroup.add(orbitalRing);

  // Extended surrounding floor ground so outdoor arenas never sit over void
  const extGeo = new THREE.PlaneGeometry(360, 360);
  const extMat = textures.getFloorMaterial(mapDef.floorMaterial, 140, 140);
  const extFloor = new THREE.Mesh(extGeo, extMat);
  extFloor.rotation.x = -Math.PI / 2;
  extFloor.position.y = -0.02;
  extFloor.receiveShadow = true;
  mapGroup.add(extFloor);

  // Playable tactical floor slab
  const spanX = mapDef.bounds.maxX - mapDef.bounds.minX + 4;
  const spanZ = mapDef.bounds.maxZ - mapDef.bounds.minZ + 4;
  const floorMat = textures.getFloorMaterial(mapDef.floorMaterial, spanX, spanZ);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(spanX, spanZ), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(
    (mapDef.bounds.minX + mapDef.bounds.maxX) * 0.5,
    0,
    (mapDef.bounds.minZ + mapDef.bounds.maxZ) * 0.5
  );
  floor.receiveShadow = true;
  mapGroup.add(floor);

  // Flooded drydock pit with custom GLSL Fresnel water shader & submerged concrete basin
  if (mapDef.hasWaterPit && mapDef.waterPitBounds) {
    const wb = mapDef.waterPitBounds;
    const basin = new THREE.Mesh(
      new THREE.PlaneGeometry(wb.w, wb.d),
      new THREE.MeshStandardMaterial({ color: 0x0b1a22, roughness: 0.92, metalness: 0.04 })
    );
    basin.rotation.x = -Math.PI / 2;
    basin.position.set(wb.x, 0.008, wb.z);
    mapGroup.add(basin);

    const waterMat = textures.createRealisticWaterMaterial(
      sunDir,
      mapDef.sunHex,
      mapDef.skyHorizonHex
    );
    const water = new THREE.Mesh(new THREE.PlaneGeometry(wb.w, wb.d), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(wb.x, 0.032, wb.z);
    mapGroup.add(water);
  }

  // Shared architectural steel, girder, coping, and security fence materials
  const aoMat = textures.getContactShadowMaterial();
  const girderMat = textures.getGirderSteelMaterial();
  const trimSteelMat = new THREE.MeshStandardMaterial({ color: 0x2a313a, roughness: 0.44, metalness: 0.78 });
  const galvanizedMat = new THREE.MeshStandardMaterial({ color: 0x8b95a1, roughness: 0.36, metalness: 0.85 });
  const fixtureMat = new THREE.MeshBasicMaterial({ color: 0xffe4b0 });
  const copingMat = new THREE.MeshStandardMaterial({ color: 0x5d6268, roughness: 0.88, metalness: 0.06 });
  const chainLinkMat = textures.getChainLinkMaterial();

  // Distant multi-tier glass curtain-wall skyscrapers & industrial port silhouettes
  const stackMat = girderMat;
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const dist = 78 + (i % 3) * 18;
    const h = 20 + (i % 4) * 11;
    const w = 11 + (i % 3) * 5.5;
    const tx = Math.cos(ang) * dist;
    const tz = Math.sin(ang) * dist;
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, -1, tz);
    tGroup.rotation.y = -ang;

    const facadeMat = textures.getSkyscraperFacadeMaterial(i % 4);
    const mainTower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.78), facadeMat);
    mainTower.position.y = h * 0.5;
    tGroup.add(mainTower);

    const upperH = h * (0.18 + (i % 2) * 0.12);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, upperH, w * 0.52), stackMat);
    upper.position.set((i % 2 === 0 ? -1 : 1) * w * 0.08, h + upperH * 0.5, 0);
    tGroup.add(upper);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.55, w * 0.78 + 0.35), copingMat);
    parapet.position.y = h + 0.18;
    tGroup.add(parapet);

    if (i % 3 === 0) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.75, h * 0.65, 12), stackMat);
      stack.position.set(w * 0.25, h + h * 0.24, w * 0.18);
      tGroup.add(stack);
    }
    if (i % 4 === 1) {
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.85, 14, 0.85), trimSteelMat);
      mast.position.set(0, h + upperH + 6.5, 0);
      const jib = new THREE.Mesh(new THREE.BoxGeometry(20, 0.75, 0.85), stackMat);
      jib.position.set(5.5, h + upperH + 12.2, 0);
      tGroup.add(mast, jib);
    }

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 7.5, 6), galvanizedMat);
    antenna.position.set(0, h + upperH + 3.7, 0);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 8, 8),
      i % 2 === 0 ? redBeaconMat : amberBeaconMat
    );
    beacon.position.set(0, h + upperH + 7.5, 0);
    tGroup.add(antenna, beacon);

    mapGroup.add(tGroup);
  }

  // Soft additive worklight beam cone material
  const beamConeCanvas = document.createElement('canvas');
  beamConeCanvas.width = 64;
  beamConeCanvas.height = 128;
  const bctx = beamConeCanvas.getContext('2d')!;
  const bg = bctx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, 'rgba(255, 224, 168, 0.55)');
  bg.addColorStop(0.55, 'rgba(255, 210, 140, 0.16)');
  bg.addColorStop(1, 'rgba(255, 200, 120, 0)');
  bctx.fillStyle = bg;
  bctx.fillRect(0, 0, 64, 128);
  const beamConeTex = new THREE.CanvasTexture(beamConeCanvas);
  ownedTextures.push(beamConeTex);
  const worklightConeMat = new THREE.MeshBasicMaterial({
    map: beamConeTex,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Build solids, architectural trims, steel crane trusses, cargo doors, perimeter chain-link fences & AABBs
  for (const s of mapDef.solids) {
    const isOverheadBeam = s.id.includes('beam') || s.id === 'gantry';
    const isCraneLeg = s.id.startsWith('crane_') && !isOverheadBeam;
    const isConcreteWall =
      s.material === 'concrete' && !isOverheadBeam && !isCraneLeg && Math.max(s.w, s.d) >= 4.0;
    const mat = isOverheadBeam || isCraneLeg
      ? girderMat
      : isConcreteWall
        ? textures.getFloorMaterial('concrete', Math.max(s.w, s.d) * 0.9, Math.max(4, s.h * 2.2))
        : textures.getSurfaceMaterial(s.material);
    if (s.isRamp && s.rampDir) {
      const group = new THREE.Group();
      const run = s.rampDir === 'px' || s.rampDir === 'nx' ? s.w : s.d;
      const width = s.rampDir === 'px' || s.rampDir === 'nx' ? s.d : s.w;
      const length = Math.hypot(run, s.h);
      const angle = Math.atan2(s.h, run);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.24, length), mat);
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, length), girderMat);
      railL.position.set(-width * 0.5 + 0.08, 0.2, 0);
      const railR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, length), girderMat);
      railR.position.set(width * 0.5 - 0.08, 0.2, 0);
      const cleatCount = Math.max(4, Math.floor(length / 1.4));
      const rampDeck = new THREE.Group();
      rampDeck.rotation.order = 'YXZ';
      rampDeck.add(deck, railL, railR);
      for (const side of [-1, 1]) {
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, length), galvanizedMat);
        topRail.position.set(side * (width * 0.5 - 0.08), 1.05, 0);
        rampDeck.add(topRail);
        for (let pi = 0; pi <= 3; pi++) {
          const pz = -length * 0.45 + (pi / 3) * (length * 0.9);
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 0.06), galvanizedMat);
          post.position.set(side * (width * 0.5 - 0.08), 0.6, pz);
          rampDeck.add(post);
        }
      }
      for (let ci = 1; ci < cleatCount; ci++) {
        const cz = -length * 0.5 + (ci / cleatCount) * length;
        const cleat = new THREE.Mesh(new THREE.BoxGeometry(width - 0.34, 0.04, 0.08), trimSteelMat);
        cleat.position.set(0, 0.13, cz);
        rampDeck.add(cleat);
      }
      rampDeck.position.set(s.x, s.y + s.h * 0.5 - 0.08, s.z);
      if (s.rampDir === 'nz') {
        rampDeck.rotation.y = 0;
      } else if (s.rampDir === 'pz') {
        rampDeck.rotation.y = Math.PI;
      } else if (s.rampDir === 'px') {
        rampDeck.rotation.y = -Math.PI / 2;
      } else {
        rampDeck.rotation.y = Math.PI / 2;
      }
      rampDeck.rotation.x = angle;
      group.add(rampDeck);
      const baseSupport = new THREE.Mesh(new THREE.BoxGeometry(s.w * 0.94, s.h * 0.45, s.d * 0.45), mat);
      baseSupport.position.set(
        s.x + (s.rampDir === 'px' ? s.w * 0.22 : s.rampDir === 'nx' ? -s.w * 0.22 : 0),
        s.y + s.h * 0.225,
        s.z + (s.rampDir === 'pz' ? s.d * 0.22 : s.rampDir === 'nz' ? -s.d * 0.22 : 0)
      );
      group.add(baseSupport);
      mapGroup.add(group);
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), mat);
      mesh.position.set(s.x, s.y + s.h * 0.5, s.z);
      mesh.castShadow = s.castShadow !== false && !isSoftwareGl;
      mesh.receiveShadow = true;
      mapGroup.add(mesh);

      if (s.y <= 0.05 && s.h >= 0.8 && s.w >= 1 && s.d >= 1) {
        const ao = new THREE.Mesh(new THREE.PlaneGeometry(s.w + 1.0, s.d + 1.0), aoMat);
        ao.rotation.x = -Math.PI / 2;
        ao.position.set(s.x, 0.016, s.z);
        mapGroup.add(ao);
      }

      if (isCraneLeg) {
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.48, 0.85, s.d + 0.48), copingMat);
        plinth.position.set(s.x, 0.425, s.z);
        const collar = new THREE.Mesh(
          new THREE.BoxGeometry(s.w + 0.22, 0.26, s.d + 0.22),
          trimSteelMat
        );
        collar.position.set(s.x, 0.94, s.z);
        const hazardBand = new THREE.Mesh(
          new THREE.BoxGeometry(s.w + 0.08, 0.55, s.d + 0.08),
          textures.getSurfaceMaterial('caution')
        );
        hazardBand.position.set(s.x, 1.38, s.z);
        mapGroup.add(plinth, collar, hazardBand);
      }

      if (s.y <= 0.05 && s.h >= 0.9 && s.w >= 1 && s.d >= 1 && !s.id.startsWith('w_')) {
        const shLen = Math.min(8.5, s.h * 1.15);
        const sh = new THREE.Mesh(
          new THREE.PlaneGeometry(shLen, Math.max(s.w, s.d) * 0.94),
          textures.getDirectionalShadowMaterial()
        );
        sh.rotation.x = -Math.PI / 2;
        const sunAng = Math.atan2(-sunDir.z, -sunDir.x);
        sh.rotation.z = -sunAng;
        sh.position.set(
          s.x - sunDir.x * (shLen * 0.45 + Math.min(s.w, s.d) * 0.25),
          0.014,
          s.z - sunDir.z * (shLen * 0.45 + Math.min(s.w, s.d) * 0.25)
        );
        mapGroup.add(sh);
      }

      if (s.material === 'concrete' && s.h <= 1.6 && s.h >= 0.9 && s.w >= 2.5) {
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(s.w + 0.14, 0.12, s.d + 0.14),
          copingMat
        );
        cap.position.set(s.x, s.y + s.h - 0.04, s.z);
        mapGroup.add(cap);
        const cautionMat = textures.getSurfaceMaterial('caution');
        for (const sx of [-1, 1]) {
          const strip = new THREE.Mesh(
            new THREE.BoxGeometry(0.18, s.h * 0.55, s.d + 0.04),
            cautionMat
          );
          strip.position.set(s.x + sx * (s.w * 0.5 - 0.06), s.y + s.h * 0.45, s.z);
          mapGroup.add(strip);
        }
      }

      if (s.id === 'w_north' || s.id === 'w_south' || s.id === 'w_west' || s.id === 'w_east') {
        const coping = new THREE.Mesh(
          new THREE.BoxGeometry(s.w + 0.28, 0.26, s.d + 0.28),
          copingMat
        );
        coping.position.set(s.x, s.y + s.h + 0.13, s.z);
        mapGroup.add(coping);

        const isAlongX = s.w > s.d;
        const fenceLen = isAlongX ? s.w : s.d;
        const fenceH = 2.4;
        const fenceGeo = new THREE.PlaneGeometry(fenceLen, fenceH);
        const fenceMesh = new THREE.Mesh(fenceGeo, chainLinkMat);
        fenceMesh.position.set(s.x, s.y + s.h + 0.26 + fenceH * 0.5, s.z);
        if (!isAlongX) fenceMesh.rotation.y = Math.PI / 2;
        mapGroup.add(fenceMesh);

        const topRail = new THREE.Mesh(
          new THREE.BoxGeometry(isAlongX ? fenceLen : 0.09, 0.09, isAlongX ? 0.09 : fenceLen),
          galvanizedMat
        );
        topRail.position.set(s.x, s.y + s.h + 0.26 + fenceH, s.z);
        mapGroup.add(topRail);

        const inward = s.id === 'w_north' ? 1.06 : s.id === 'w_south' ? -1.06 : s.id === 'w_west' ? 1.06 : -1.06;
        const conduit = new THREE.Mesh(
          new THREE.BoxGeometry(isAlongX ? fenceLen : 0.08, 0.08, isAlongX ? 0.08 : fenceLen),
          galvanizedMat
        );
        conduit.position.set(isAlongX ? s.x : s.x + inward, 3.6, isAlongX ? s.z + inward : s.z);
        mapGroup.add(conduit);

        const grimeMat = new THREE.MeshBasicMaterial({ color: 0x161b21, transparent: true, opacity: 0.42 });
        const grime = new THREE.Mesh(new THREE.PlaneGeometry(fenceLen, 0.95), grimeMat);
        grime.position.set(isAlongX ? s.x : s.x + inward * 0.98, 0.475, isAlongX ? s.z + inward * 0.98 : s.z);
        if (s.id === 'w_south') grime.rotation.y = Math.PI;
        else if (s.id === 'w_west') grime.rotation.y = Math.PI / 2;
        else if (s.id === 'w_east') grime.rotation.y = -Math.PI / 2;
        mapGroup.add(grime);

        const postCount = Math.max(4, Math.floor(fenceLen / 8));
        for (let pi = 0; pi <= postCount; pi++) {
          const frac = pi / postCount - 0.5;
          const px = isAlongX ? s.x + frac * fenceLen : s.x;
          const pz = isAlongX ? s.z : s.z + frac * fenceLen;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, fenceH + 0.15, 6), galvanizedMat);
          post.position.set(px, s.y + s.h + 0.26 + fenceH * 0.5, pz);
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.52, 5), galvanizedMat);
          arm.position.set(
            isAlongX ? px : px + inward * 0.14,
            s.y + s.h + 0.26 + fenceH + 0.2,
            isAlongX ? pz + inward * 0.14 : pz
          );
          if (isAlongX) arm.rotation.x = inward > 0 ? 0.58 : -0.58;
          else arm.rotation.z = inward > 0 ? -0.58 : 0.58;
          mapGroup.add(post, arm);

          if (pi % 2 === 0 && pi > 0 && pi < postCount) {
            const pil = new THREE.Mesh(
              new THREE.BoxGeometry(isAlongX ? 0.9 : 0.55, s.h, isAlongX ? 0.55 : 0.9),
              copingMat
            );
            pil.position.set(isAlongX ? px : s.x + inward * 0.96, s.h * 0.5, isAlongX ? s.z + inward * 0.96 : pz);
            const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.18), fixtureMat);
            lamp.position.set(isAlongX ? px : s.x + inward * 1.24, 4.15, isAlongX ? s.z + inward * 1.24 : pz);
            mapGroup.add(pil, lamp);
          }
        }
      }

      if (
        (s.material === 'container_amber' ||
          s.material === 'container_teal' ||
          s.material === 'container_slate') &&
        s.h >= 2.4 &&
        s.w >= 2.5
      ) {
        const postW = 0.22;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(postW, s.h + 0.06, postW), trimSteelMat);
            post.position.set(
              s.x + sx * (s.w * 0.5 - 0.04),
              s.y + s.h * 0.5,
              s.z + sz * (s.d * 0.5 - 0.04)
            );
            mapGroup.add(post);
          }
        }
        const roofLip = new THREE.Mesh(
          new THREE.BoxGeometry(s.w + 0.08, 0.14, s.d + 0.08),
          trimSteelMat
        );
        roofLip.position.set(s.x, s.y + s.h - 0.04, s.z);
        mapGroup.add(roofLip);

        if (s.d >= 6 && s.w <= 4.5) {
          const code =
            s.material === 'container_amber'
              ? 'MAEU 482910'
              : s.material === 'container_teal'
                ? 'MSCU 773109'
                : 'HLXU 219044';
          const placMat = textures.getContainerPlacardMaterial(code);
          for (const sideX of [-1, 1]) {
            const plac = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.8), placMat);
            plac.position.set(s.x + sideX * (s.w * 0.5 + 0.03), s.y + s.h * 0.56, s.z - s.d * 0.22);
            plac.rotation.y = sideX > 0 ? Math.PI / 2 : -Math.PI / 2;
            mapGroup.add(plac);
          }
          for (const dirZ of [-1, 1]) {
            const endZ = s.z + dirZ * (s.d * 0.5 + 0.035);
            const seam = new THREE.Mesh(new THREE.BoxGeometry(0.06, s.h - 0.28, 0.04), trimSteelMat);
            seam.position.set(s.x, s.y + s.h * 0.5, endZ);
            mapGroup.add(seam);
            for (const rx of [-0.95, -0.36, 0.36, 0.95]) {
              const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, s.h - 0.34, 6), galvanizedMat);
              rod.position.set(s.x + rx, s.y + s.h * 0.5, endZ + dirZ * 0.025);
              mapGroup.add(rod);
              const handle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.05), trimSteelMat);
              handle.position.set(s.x + rx + 0.06, s.y + 1.05, endZ + dirZ * 0.045);
              mapGroup.add(handle);
            }
            for (const hy of [0.55, s.h * 0.5, s.h - 0.55]) {
              for (const hx of [-s.w * 0.45, s.w * 0.45]) {
                const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.06), trimSteelMat);
                hinge.position.set(s.x + hx, s.y + hy, endZ);
                mapGroup.add(hinge);
              }
            }
          }
        }
      }

      if (s.id === 'cat_w' || s.id === 'cat_e') {
        const deckY = s.y + s.h;
        const sideSign = s.id === 'cat_w' ? 1 : -1;
        const railX = s.x + sideSign * (s.w * 0.5 - 0.08);
        const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, s.d), galvanizedMat);
        midRail.position.set(railX, deckY + 0.52, s.z);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, s.d), galvanizedMat);
        topRail.position.set(railX, deckY + 1.05, s.z);
        mapGroup.add(midRail, topRail);
        for (let ri = -3; ri <= 3; ri++) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.08, 0.06), galvanizedMat);
          post.position.set(railX, deckY + 0.54, s.z + (ri / 3) * (s.d * 0.48));
          mapGroup.add(post);
        }
      }

      if (isOverheadBeam) {
        const ribCount = Math.max(4, Math.floor(Math.max(s.w, s.d) / 6));
        for (let ri = 0; ri <= ribCount; ri++) {
          const rf = ri / ribCount - 0.5;
          const rib = new THREE.Mesh(
            new THREE.BoxGeometry(s.d > s.w ? s.w : 0.42, 0.55, s.d > s.w ? 0.42 : s.d),
            trimSteelMat
          );
          rib.position.set(
            s.d > s.w ? s.x : s.x + rf * s.w * 0.92,
            s.y - 0.28,
            s.d > s.w ? s.z + rf * s.d * 0.92 : s.z
          );
          mapGroup.add(rib);
        }
        const lightCount = s.d > s.w ? 3 : 4;
        for (let li = 0; li < lightCount; li++) {
          const frac = (li + 0.5) / lightCount - 0.5;
          const housing = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, 0.52), trimSteelMat);
          const lens = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.36), fixtureMat);
          const lx = s.d > s.w ? s.x : s.x + frac * s.w * 0.72;
          const lz = s.d > s.w ? s.z + frac * s.d * 0.72 : s.z;
          housing.position.set(lx, s.y - 0.14, lz);
          lens.position.set(lx, s.y - 0.26, lz);
          mapGroup.add(housing, lens);

          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(3.2, 7.2, 12, 1, true),
            worklightConeMat
          );
          cone.position.set(lx, s.y - 3.85, lz);
          mapGroup.add(cone);
        }
        if (s.id === 'crane_wbeam' || s.id === 'crane_ebeam') {
          const cableX = s.id === 'crane_wbeam' ? s.x + 1.8 : s.x - 1.8;
          for (const cz of [-7, 7]) {
            const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 7.5, 6), galvanizedMat);
            cable.position.set(cableX, s.y - 3.75, cz);
            const spreader = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.45), girderMat);
            spreader.position.set(cableX, s.y - 7.5, cz);
            mapGroup.add(cable, spreader);
          }
        }
      }
    }
    colliders.push(boxDefToAABB(s));
  }

  // Industrial port dressing: crane diagonal X-bracing, drums, pallets, cones, sandbags, decals & golden-hour sunbeams
  if (mapDef.id === 'drydock') {
    for (const sideX of [-31, 31]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 36.2), girderMat);
      brace.position.set(sideX, 15.2, 0);
      const lowerBrace = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 36.2), girderMat);
      lowerBrace.position.set(sideX, 9.8, 0);
      mapGroup.add(brace, lowerBrace);
      for (const bz of [-12, 0, 12]) {
        const diag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 8.2), girderMat);
        diag.position.set(sideX, 12.5, bz);
        diag.rotation.x = bz === 0 ? 0.65 : -0.65;
        mapGroup.add(diag);
      }
    }

    const drumSpecs: Array<[number, number, 'red_haz' | 'blue_ind' | 'olive_fuel']> = [
      [-14.6, 15.8, 'red_haz'], [-14.0, 15.1, 'blue_ind'], [-14.9, 14.9, 'olive_fuel'],
      [14.6, 15.8, 'olive_fuel'], [14.1, 15.0, 'red_haz'],
      [-14.5, -15.6, 'blue_ind'], [-15.0, -14.8, 'olive_fuel'],
      [14.6, -15.4, 'red_haz'],
      [-19.5, 31.2, 'red_haz'], [-19.0, 32.0, 'blue_ind'],
      [19.4, 31.4, 'olive_fuel'], [19.1, 32.2, 'red_haz'],
      [-19.4, -31.5, 'blue_ind'], [19.4, -31.2, 'olive_fuel'],
    ];
    for (const [dx, dz, variant] of drumSpecs) {
      const drum = buildOilDrum(variant, textures);
      drum.position.set(dx, 0, dz);
      drum.rotation.y = ((dx * 17 + dz * 31) % 628) / 100;
      mapGroup.add(drum);
    }

    const palletCoords: Array<[number, number, number]> = [
      [-20.2, 29.0, 0.14], [20.2, 29.0, -0.22],
      [-14.2, 4.8, 0.08], [14.2, -4.8, -0.15],
      [-26.8, 14.5, 0.42], [26.8, -14.5, -0.35],
    ];
    for (const [px, pz, rot] of palletCoords) {
      const p1 = buildEuroPallet(textures);
      p1.position.set(px, 0, pz);
      p1.rotation.y = rot;
      mapGroup.add(p1);
      const p2 = buildEuroPallet(textures);
      p2.position.set(px + 0.06, 0.145, pz - 0.04);
      p2.rotation.y = rot + 0.18;
      mapGroup.add(p2);
    }

    const coneCoords: Array<[number, number]> = [
      [-9.8, 7.6], [9.8, 7.6], [-9.8, -7.6], [9.8, -7.6],
      [-21.8, 15.2], [21.8, -15.2], [-1.8, 20.5], [1.8, 20.5],
    ];
    for (const [cx, cz] of coneCoords) {
      const cone = buildTrafficCone();
      cone.position.set(cx, 0, cz);
      mapGroup.add(cone);
    }

    const bagSpecs: Array<[number, number, number, number]> = [
      [-12.6, 25.4, 2.2, 0.25], [12.6, 25.4, 2.2, -0.25],
      [-12.6, -25.4, 2.2, -0.25], [12.6, -25.4, 2.2, 0.25],
    ];
    for (const [bx, bz, blen, brot] of bagSpecs) {
      const wall = buildSandbagWall(blen, textures);
      wall.position.set(bx, 0, bz);
      wall.rotation.y = brot;
      mapGroup.add(wall);
    }

    const bayMat = textures.getGroundDecalMaterial('bay');
    for (const [gx, gz, gw, gd, grot] of [
      [0, 18.5, 5.2, 3.4, 0],
      [0, -18.5, 5.2, 3.4, Math.PI],
      [0, 28.0, 5.2, 3.4, 0],
      [0, -28.0, 5.2, 3.4, Math.PI],
    ] as Array<[number, number, number, number, number]>) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(gw, gd), bayMat);
      d.rotation.x = -Math.PI / 2;
      d.rotation.z = grot;
      d.position.set(gx, 0.015, gz);
      mapGroup.add(d);
    }

    const grateMat = textures.getGroundDecalMaterial('grate');
    for (const [gx, gz] of [
      [-11.8, 10.5], [11.8, 10.5], [-11.8, -10.5], [11.8, -10.5],
      [-11.8, 24.0], [11.8, 24.0],
    ] as Array<[number, number]>) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), grateMat);
      g.rotation.x = -Math.PI / 2;
      g.position.set(gx, 0.014, gz);
      mapGroup.add(g);
    }

    const oilMat = textures.getGroundDecalMaterial('oil');
    for (const [ox, oz, os, orot] of [
      [-5.5, 22.5, 3.6, 0.4], [6.5, 16.5, 3.2, 1.2],
      [-14.0, 13.0, 2.8, 2.1], [14.2, -13.0, 3.0, 0.7], [3.8, -23.0, 3.4, 1.8],
    ] as Array<[number, number, number, number]>) {
      const o = new THREE.Mesh(new THREE.PlaneGeometry(os, os * 0.78), oilMat);
      o.rotation.x = -Math.PI / 2;
      o.rotation.z = orot;
      o.position.set(ox, 0.013, oz);
      mapGroup.add(o);
    }

    const shaftCanvas = document.createElement('canvas');
    shaftCanvas.width = 128;
    shaftCanvas.height = 256;
    const sctx = shaftCanvas.getContext('2d')!;
    const sg = sctx.createRadialGradient(64, 128, 8, 64, 128, 120);
    sg.addColorStop(0, 'rgba(255, 222, 168, 0.28)');
    sg.addColorStop(0.55, 'rgba(255, 206, 145, 0.08)');
    sg.addColorStop(1, 'rgba(255, 200, 130, 0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 128, 256);
    const shaftTex = new THREE.CanvasTexture(shaftCanvas);
    ownedTextures.push(shaftTex);
    const shaftMat = new THREE.MeshBasicMaterial({
      map: shaftTex,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const [sx, sy, sz] of [
      [-4, 10.5, 4],
      [6, 11.2, -6],
      [0, 10.8, 16],
    ] as Array<[number, number, number]>) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(11, 30), shaftMat);
      shaft.position.set(sx, sy, sz);
      shaft.rotation.set(0.14, 0.42, -0.58);
      mapGroup.add(shaft);
    }

    const cableMat = new THREE.MeshBasicMaterial({ color: 0x161a1f });
    for (const [cz, sag] of [[-18, 2.2], [-2, 1.8], [18, 2.4]] as Array<[number, number]>) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-24, 15.8, cz),
        new THREE.Vector3(0, 15.8 - sag, cz + 0.6),
        new THREE.Vector3(24, 15.8, cz),
      ]);
      const cGeo = new THREE.TubeGeometry(curve, 18, 0.045, 5, false);
      mapGroup.add(new THREE.Mesh(cGeo, cableMat));
    }

    const puddleMat = textures.createRainPuddleMaterial(sunDir, mapDef.sunHex, mapDef.skyHorizonHex);
    for (const [px, pz, pw, pd, prot] of [
      [-4.2, 19.5, 6.4, 4.2, 0.3],
      [5.8, 14.5, 5.2, 3.6, -0.5],
      [-12.2, 21.0, 4.8, 3.2, 1.1],
      [10.5, 22.8, 5.8, 3.8, 0.7],
      [2.4, -19.5, 6.2, 4.0, -0.4],
    ] as Array<[number, number, number, number, number]>) {
      const puddle = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.rotation.z = prot;
      puddle.position.set(px, 0.019, pz);
      mapGroup.add(puddle);
    }

    for (const [bx, bz] of [
      [-11.2, 26.8], [11.2, 26.8], [-11.2, -26.8], [11.2, -26.8],
      [-14.2, 18.8], [14.2, 18.8], [-14.2, -18.8], [14.2, -18.8],
    ] as Array<[number, number]>) {
      const bol = buildBollard();
      bol.position.set(bx, 0, bz);
      mapGroup.add(bol);
    }

    for (const [rx, rz, rot] of [
      [-19.8, 25.4, 0.3], [19.8, -25.4, 1.1], [-26.2, 18.5, -0.4],
    ] as Array<[number, number, number]>) {
      const reel = buildCableReel(textures);
      reel.position.set(rx, 0, rz);
      reel.rotation.y = rot;
      mapGroup.add(reel);
    }

    for (const [tx, tz, rot] of [
      [-19.6, 34.8, 0.12], [19.6, 34.8, -0.18], [-19.6, -34.8, 0.25], [19.6, -34.8, -0.1],
    ] as Array<[number, number, number]>) {
      const tote = buildIbcTote(textures);
      tote.position.set(tx, 0, tz);
      tote.rotation.y = rot;
      mapGroup.add(tote);
    }

    for (const [cx, cz, ry] of [
      [-14.4, 24.4, 0.22], [14.4, 24.6, -0.18], [-14.4, -24.4, 0.4],
    ] as Array<[number, number, number]>) {
      const b1 = buildShippingCarton();
      b1.position.set(cx, 0, cz);
      b1.rotation.y = ry;
      const b2 = buildShippingCarton();
      b2.position.set(cx + 0.1, 0.42, cz - 0.05);
      b2.rotation.y = ry + 0.32;
      mapGroup.add(b1, b2);
    }
  }

  // Subtle atmospheric drifting dust motes / coastal sea mist
  const moteCount = mapDef.id === 'relay' ? 140 : 180;
  const motePos = new Float32Array(moteCount * 3);
  const moteBaseY = new Float32Array(moteCount);
  const spanXm = mapDef.bounds.maxX - mapDef.bounds.minX;
  const spanZm = mapDef.bounds.maxZ - mapDef.bounds.minZ;
  for (let i = 0; i < moteCount; i++) {
    const rx = ((i * 9301 + 49297) % 233280) / 233280;
    const ry = ((i * 7193 + 12347) % 233280) / 233280;
    const rz = ((i * 5471 + 81919) % 233280) / 233280;
    motePos[i * 3] = mapDef.bounds.minX + rx * spanXm;
    const py = 0.6 + ry * 12;
    motePos[i * 3 + 1] = py;
    moteBaseY[i] = py;
    motePos[i * 3 + 2] = mapDef.bounds.minZ + rz * spanZm;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: mapDef.id === 'relay' ? 0xbce6ff : 0xf1ece2,
    map: textures.getSoftParticleTexture(),
    size: 0.22,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const dustPoints = new THREE.Points(moteGeo, moteMat);
  mapGroup.add(dustPoints);

  // Wind-angled rain streak sheet (visible during Static Surge)
  const rainCount = 320;
  const rainPositions = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    const rx = ((i * 7919 + 1231) % 9973) / 9973;
    const ry = ((i * 6271 + 4441) % 9973) / 9973;
    const rz = ((i * 4219 + 8887) % 9973) / 9973;
    const px = mapDef.bounds.minX + rx * spanXm;
    const py = ry * 18;
    const pz = mapDef.bounds.minZ + rz * spanZm;
    const idx = i * 6;
    rainPositions[idx] = px;
    rainPositions[idx + 1] = py;
    rainPositions[idx + 2] = pz;
    rainPositions[idx + 3] = px + 0.14;
    rainPositions[idx + 4] = py - 0.92;
    rainPositions[idx + 5] = pz + 0.08;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xa5c8e0,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.visible = staticSurgeActive;
  mapGroup.add(rainLines);

  // Low-draw-call InstancedMesh micro-clutter across ALL maps
  const dummy = new THREE.Object3D();
  const stopGeo = new THREE.BoxGeometry(1.65, 0.13, 0.22);
  const stopMat = new THREE.MeshStandardMaterial({ color: 0x62666b, roughness: 0.92, metalness: 0.04 });
  const stopCount = 12;
  const stopInst = new THREE.InstancedMesh(stopGeo, stopMat, stopCount);
  stopInst.castShadow = true;
  stopInst.receiveShadow = true;
  for (let i = 0; i < stopCount; i++) {
    const rx = ((i * 3571 + 211) % 997) / 997;
    const rz = ((i * 5801 + 907) % 997) / 997;
    const side = i % 2 === 0 ? 1 : -1;
    dummy.position.set(
      THREE.MathUtils.lerp(mapDef.bounds.minX + 4, mapDef.bounds.maxX - 4, rx),
      0.065,
      side * (Math.abs(mapDef.bounds.maxZ) * 0.42 + rz * 6)
    );
    dummy.rotation.set(0, ((i % 3) - 1) * 0.06, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    stopInst.setMatrixAt(i, dummy.matrix);
  }
  stopInst.instanceMatrix.needsUpdate = true;
  mapGroup.add(stopInst);

  const chipGeo = new THREE.DodecahedronGeometry(0.065, 0);
  const chipMat = new THREE.MeshStandardMaterial({ color: 0x4b4e52, roughness: 0.96, metalness: 0.02 });
  const chipCount = 72;
  const chipInst = new THREE.InstancedMesh(chipGeo, chipMat, chipCount);
  chipInst.receiveShadow = true;
  for (let i = 0; i < chipCount; i++) {
    const rx = ((i * 9301 + 49297) % 233280) / 233280;
    const rz = ((i * 5471 + 81919) % 233280) / 233280;
    const sc = 0.55 + ((i * 29) % 10) * 0.14;
    dummy.position.set(
      mapDef.bounds.minX + 2 + rx * (spanXm - 4),
      0.025,
      mapDef.bounds.minZ + 2 + rz * (spanZm - 4)
    );
    dummy.rotation.set(i * 0.7, i * 1.1, i * 0.4);
    dummy.scale.set(sc * 1.35, sc * 0.55, sc);
    dummy.updateMatrix();
    chipInst.setMatrixAt(i, dummy.matrix);
  }
  chipInst.instanceMatrix.needsUpdate = true;
  mapGroup.add(chipInst);

  const boxGeo = new THREE.BoxGeometry(0.32, 0.24, 0.18);
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.52, metalness: 0.65 });
  const boxCount = 10;
  const boxInst = new THREE.InstancedMesh(boxGeo, boxMat, boxCount);
  for (let i = 0; i < boxCount; i++) {
    const edgeX = i % 2 === 0 ? mapDef.bounds.minX + 0.55 : mapDef.bounds.maxX - 0.55;
    const rz = (i + 0.5) / boxCount;
    dummy.position.set(edgeX, 1.35, mapDef.bounds.minZ + 4 + rz * (spanZm - 8));
    dummy.rotation.set(0, Math.PI * 0.5, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    boxInst.setMatrixAt(i, dummy.matrix);
  }
  boxInst.instanceMatrix.needsUpdate = true;
  mapGroup.add(boxInst);

  // Map-specific animated mechanical details & full environmental parity across all maps
  if (mapDef.id === 'relay' || mapDef.id === 'iron_crossing' || mapDef.id === 'breakwater') {
    const fanHousingMat = new THREE.MeshStandardMaterial({ color: 0x252b34, roughness: 0.5, metalness: 0.78 });
    const fanBladeMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.42, metalness: 0.8 });
    const ledColors = [0x22d3ee, 0x22c55e, 0xf59e0b];
    for (let i = 0; i < 3; i++) {
      const housing = new THREE.Group();
      housing.position.set(-14 + i * 14, 5.2, mapDef.bounds.minZ + 0.45);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.08, 8, 18), fanHousingMat);
      housing.add(rim);
      const rotor = new THREE.Group();
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.02), fanBladeMat);
        blade.rotation.z = (b * Math.PI) / 2;
        blade.position.set(Math.sin(-(b * Math.PI) / 2) * 0.31, Math.cos((b * Math.PI) / 2) * 0.31, 0);
        rotor.add(blade);
      }
      housing.add(rotor);
      exhaustFans.push(rotor);
      mapGroup.add(housing);

      const ledHex = ledColors[i % ledColors.length];
      const ledMat = new THREE.MeshBasicMaterial({ color: ledHex });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.04), ledMat);
      led.position.set(-12 + i * 12, 2.2, mapDef.bounds.maxZ - 0.3);
      mapGroup.add(led);
      serverLedMeshes.push({ mat: ledMat, phase: i * 1.7, baseHex: ledHex });
    }

    // Shared animated GLSL puddles with raindrop ripple response on all outdoor/mixed arenas
    const sharedPuddleMat = textures.createRainPuddleMaterial(sunDir, mapDef.sunHex, mapDef.skyHorizonHex);
    const puddleSpots: Array<[number, number, number, number]> =
      mapDef.id === 'relay'
        ? [[-10, 12, 5.2, 4.0], [11, -11, 4.6, 3.6], [0, 21, 5.8, 3.4]]
        : mapDef.id === 'iron_crossing'
          ? [[-4.5, 14, 4.8, 3.2], [5.5, -13, 4.5, 3.4], [0, -24, 5.2, 2.9]]
          : [[-9, 13, 5.6, 4.2], [8, -14, 5.4, 4.0], [-14, -4, 4.2, 3.6], [10, 22, 4.8, 3.2]];
    for (const [px, pz, pw, pd] of puddleSpots) {
      const pMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), sharedPuddleMat);
      pMesh.rotation.x = -Math.PI / 2;
      pMesh.position.set(px, 0.014, pz);
      mapGroup.add(pMesh);
    }

    // Atmospheric volumetric shafts matching each map's signature hue
    const shaftColor =
      mapDef.id === 'relay' ? 0x99d9ff : mapDef.id === 'iron_crossing' ? 0xffcb80 : 0xa5f3fc;
    const shaftMat = new THREE.MeshBasicMaterial({
      color: shaftColor,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const shaftGeo = new THREE.ConeGeometry(4.4, 17, 10, 1, true);
    const shaftCoords: Array<[number, number]> =
      mapDef.id === 'relay'
        ? [[0, 0], [-14, -14], [14, 14]]
        : mapDef.id === 'iron_crossing'
          ? [[0, 0], [-12, 12], [12, -12]]
          : [[0, 0], [21, 0], [-18, 12]];
    for (const [sx, sz] of shaftCoords) {
      const s = new THREE.Mesh(shaftGeo, shaftMat);
      s.position.set(sx, 8.2, sz);
      s.rotation.z = 0.16;
      mapGroup.add(s);
    }

    // Instanced safety bollards framing spawn lanes
    const bollardGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.85, 8);
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55, metalness: 0.28 });
    const bollardPositions: Array<[number, number]> = [
      [-18, mapDef.bounds.minZ + 6], [-10, mapDef.bounds.minZ + 6], [10, mapDef.bounds.minZ + 6], [18, mapDef.bounds.minZ + 6],
      [-18, mapDef.bounds.maxZ - 6], [-10, mapDef.bounds.maxZ - 6], [10, mapDef.bounds.maxZ - 6], [18, mapDef.bounds.maxZ - 6],
    ];
    const bollardInst = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardPositions.length);
    for (let i = 0; i < bollardPositions.length; i++) {
      const [bx, bz] = bollardPositions[i];
      dummy.position.set(bx, 0.425, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardInst.setMatrixAt(i, dummy.matrix);
    }
    bollardInst.instanceMatrix.needsUpdate = true;
    bollardInst.computeBoundingSphere();
    mapGroup.add(bollardInst);

    if (mapDef.id === 'relay') {
      // Rotating radar dish landmark perched atop the central spire
      const dishPivot = new THREE.Group();
      dishPivot.position.set(0, 12.6, 0);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 3.0, 8), fanHousingMat);
      mast.position.y = -1.2;
      const dish = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 0.9, 14, 1, true),
        new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.38, metalness: 0.65, side: THREE.DoubleSide })
      );
      dish.rotation.x = Math.PI * 0.42;
      dish.position.set(0, 0.6, 0.4);
      const strobe = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xef4444 })
      );
      strobe.position.set(0, 2.0, 0);
      dishPivot.add(mast, dish, strobe);
      mapGroup.add(dishPivot);
      rotatingLandmarks.push({ obj: dishPivot, axis: 'y', speed: 0.52 });

      // Painted helipad ring marking near South approach
      const heliRing = new THREE.Mesh(
        new THREE.RingGeometry(3.2, 3.65, 28),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
      );
      heliRing.rotation.x = -Math.PI / 2;
      heliRing.position.set(0, 0.02, 22);
      mapGroup.add(heliRing);

      // Raised overhead cable tray truss spanning East-West
      const trayGeo = new THREE.BoxGeometry(mapDef.bounds.maxX - mapDef.bounds.minX - 6, 0.24, 0.95);
      const tray = new THREE.Mesh(trayGeo, fanHousingMat);
      tray.position.set(0, 7.6, -12);
      mapGroup.add(tray);
    } else if (mapDef.id === 'iron_crossing') {
      // Twin instanced railway sleepers & steel rails flanking the derailed freight cars
      const sleeperGeo = new THREE.BoxGeometry(2.7, 0.1, 0.32);
      const sleeperMat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.92, metalness: 0.05 });
      const sleeperCount = 26 * 2;
      const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
      let sIdx = 0;
      for (const trackX of [-9.5, 9.5]) {
        for (let k = 0; k < 26; k++) {
          const z = mapDef.bounds.minZ + 3 + k * 2.55;
          dummy.position.set(trackX, 0.03, z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          sleepers.setMatrixAt(sIdx++, dummy.matrix);
        }
        for (const railOff of [-0.78, 0.78]) {
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(0.11, 0.14, mapDef.bounds.maxZ - mapDef.bounds.minZ - 2),
            fanBladeMat
          );
          rail.position.set(trackX + railOff, 0.09, 0);
          mapGroup.add(rail);
        }
      }
      sleepers.instanceMatrix.needsUpdate = true;
      sleepers.computeBoundingSphere();
      mapGroup.add(sleepers);

      // Rotating amber warning beacon under the central gantry
      const beaconPivot = new THREE.Group();
      beaconPivot.position.set(0, 6.85, 0);
      const beaconBar = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.18, 0.18),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      beaconPivot.add(beaconBar);
      mapGroup.add(beaconPivot);
      rotatingLandmarks.push({ obj: beaconPivot, axis: 'y', speed: 2.1 });
    } else if (mapDef.id === 'breakwater') {
      // Instanced concrete coastal tetrapod armor blocks along outer seawall edge
      const tetraGeo = new THREE.OctahedronGeometry(1.35, 0);
      const tetraMat = new THREE.MeshStandardMaterial({ color: 0x626b73, roughness: 0.9, metalness: 0.05 });
      const tetraCount = 24;
      const tetras = new THREE.InstancedMesh(tetraGeo, tetraMat, tetraCount);
      for (let i = 0; i < tetraCount; i++) {
        const side = i % 2 === 0 ? mapDef.bounds.minX - 5.2 : mapDef.bounds.maxX + 5.2;
        const z = mapDef.bounds.minZ + 2 + Math.floor(i / 2) * 6.2;
        dummy.position.set(side + Math.sin(i * 1.9) * 1.4, 0.9, z);
        dummy.rotation.set(i * 0.6, i * 1.1, i * 0.3);
        const sc = 0.85 + (i % 4) * 0.16;
        dummy.scale.set(sc, sc * 0.9, sc);
        dummy.updateMatrix();
        tetras.setMatrixAt(i, dummy.matrix);
      }
      tetras.instanceMatrix.needsUpdate = true;
      tetras.computeBoundingSphere();
      mapGroup.add(tetras);

      // Rotating coastal beacon atop east overpass deck
      const lighthouse = new THREE.Group();
      lighthouse.position.set(21, 5.4, 0);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 2.6, 8), fanHousingMat);
      pole.position.y = -1.3;
      const sweep = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.22, 0.22),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee })
      );
      lighthouse.add(pole, sweep);
      mapGroup.add(lighthouse);
      rotatingLandmarks.push({ obj: lighthouse, axis: 'y', speed: 1.4 });
    }
  }

  // Build destructible props
  for (const d of mapDef.destructibles) {
    const group = buildDestructibleProp(d.kind, d.w, d.h, d.d, textures);
    group.position.set(d.x, d.y, d.z);
    mapGroup.add(group);
    const aabb = destructibleToAABB(d);
    colliders.push(aabb);
    destructibles.push({
      id: d.id,
      kind: d.kind,
      hp: d.hp,
      maxHp: d.hp,
      x: d.x,
      y: d.y,
      z: d.z,
      w: d.w,
      h: d.h,
      d: d.d,
      mesh: group,
      aabb,
      broken: false,
    });
  }

  // Accent lights (budgeted to max 5 point lights)
  const maxLights = Math.min(5, mapDef.accentLights.length);
  for (let i = 0; i < maxLights; i++) {
    const l = mapDef.accentLights[i];
    const pt = new THREE.PointLight(new THREE.Color(l.color), l.intensity, l.distance, 1.5);
    pt.position.set(l.x, l.y, l.z);
    mapGroup.add(pt);
    if (l.emergency) {
      emergencyLights.push({ light: pt, baseIntensity: l.intensity, phase: i * 1.9 });
    }
  }

  // Mode-specific world beacons
  if (mode === 'DOM') {
    for (const f of mapDef.domFlags) {
      const visual = buildDomFlagBeacon(f.id, f.radius);
      visual.group.position.set(f.x, f.y, f.z);
      mapGroup.add(visual.group);
      flagVisuals.push({ id: f.id, ...visual });
    }
  } else if (mode === 'HP' && mapDef.hardpoints.length > 0) {
    const hp0 = mapDef.hardpoints[0];
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    hardpointRing = new THREE.Mesh(new THREE.RingGeometry(hp0.radius - 0.25, hp0.radius, 40), ringMat);
    hardpointRing.rotation.x = -Math.PI / 2;
    hardpointRing.position.set(hp0.x, hp0.y + 0.06, hp0.z);
    mapGroup.add(hardpointRing);
  } else if (mode === 'SURVIVAL') {
    for (const wb of mapDef.wallBuys) {
      const plaque = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.42, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.8 })
      );
      plaque.position.set(wb.x, wb.y, wb.z);
      plaque.rotation.y = wb.rotY;
      mapGroup.add(plaque);
      interactMarkers.push(plaque);
    }
    if (mapDef.mysteryCratePos) {
      const crate = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.9, 0.95),
        new THREE.MeshStandardMaterial({
          color: 0x1b3a4b,
          emissive: 0x0e7490,
          emissiveIntensity: 0.55,
          roughness: 0.4,
          metalness: 0.65,
        })
      );
      box.position.y = 0.45;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.3, 14, 8, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      beam.position.y = 7.4;
      crate.add(box, beam);
      crate.position.set(mapDef.mysteryCratePos.x, mapDef.mysteryCratePos.y, mapDef.mysteryCratePos.z);
      mapGroup.add(crate);
    }

    for (const pt of mapDef.perkTerminals) {
      const term = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 2.0, 0.7),
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: new THREE.Color(PERKS[pt.perkId].accentHex),
          emissiveIntensity: 0.6,
          roughness: 0.35,
          metalness: 0.7,
        })
      );
      term.position.set(pt.x, pt.y + 1.0, pt.z);
      mapGroup.add(term);
    }
  }

  return {
    colliders,
    destructibles,
    dustPoints,
    dustBaseY: moteBaseY,
    rainLines,
    rainPositions,
    exhaustFans,
    serverLedMeshes,
    emergencyLights,
    orbitalRing,
    flagVisuals,
    hardpointRing,
    interactMarkers,
    rotatingLandmarks,
    ownedTextures,
  };
}
