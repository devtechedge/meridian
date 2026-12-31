import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WEAPONS } from '../data/weapons';
import {
  AttachmentSelection,
  CamoId,
  DestructibleKind,
  FactionId,
  InfectedType,
  ReticleShape,
  WeaponId,
} from '../types';
import { TextureFactory } from './TextureFactory';

export interface WeaponCustomizationVisuals {
  weaponWear?: number;
  reticleShape?: ReticleShape;
  reticleColor?: string;
}

export interface WeaponMeshRig {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  ejectPoint: THREE.Object3D;
  boltGroup: THREE.Group;
  magazineGroup: THREE.Group;
  laserBeam: THREE.Mesh | null;
  laserDot: THREE.Mesh | null;
  lightCone?: THREE.Mesh | null;
  barrelGlowMat?: THREE.MeshStandardMaterial | null;
  opticAnchor: THREE.Vector3;
}

export interface OperatorRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  hitboxHead: THREE.Mesh;
  hitboxUpper: THREE.Mesh;
  hitboxLower: THREE.Mesh;
  muzzlePoint: THREE.Object3D;
  visorMat: THREE.MeshStandardMaterial;
  armorMat: THREE.MeshStandardMaterial;
  hitFlashTimer: number;
}

export interface ViewmodelRig {
  root: THREE.Group;
  swayPivot: THREE.Group;
  weaponPivot: THREE.Group;
  leftArmMesh: THREE.Group;
  rightArmMesh: THREE.Group;
  weaponRig: WeaponMeshRig | null;
  muzzleFlash: THREE.Group;
  muzzleSmoke: THREE.Mesh;
  muzzleLight: THREE.PointLight;
}

export interface TurretRig {
  root: THREE.Group;
  head: THREE.Group;
  barrel: THREE.Group;
  laser: THREE.Mesh;
  muzzlePoint: THREE.Object3D;
}

function makeRoundedBox(w: number, h: number, d: number, bevel = 0.004): THREE.ExtrudeGeometry {
  const hw = Math.max(0.001, w * 0.5 - bevel);
  const hh = Math.max(0.001, h * 0.5 - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, d - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.center();
  return geo;
}

function makeLimbLathe(topR: number, midR: number, botR: number, len: number, segs = 12): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(Math.max(0.005, botR * 0.7), -len * 0.5),
    new THREE.Vector2(botR, -len * 0.44),
    new THREE.Vector2(midR, -len * 0.05),
    new THREE.Vector2(topR * 1.04, len * 0.25),
    new THREE.Vector2(topR, len * 0.46),
    new THREE.Vector2(Math.max(0.005, topR * 0.65), len * 0.5),
  ];
  return new THREE.LatheGeometry(pts, segs);
}

interface BatchBucket {
  mat: THREE.Material;
  geos: THREE.BufferGeometry[];
  castShadow: boolean;
}

const _batchEuler = new THREE.Euler();
const _batchQuat = new THREE.Quaternion();
const _batchPos = new THREE.Vector3();
const _batchScale = new THREE.Vector3();
const _batchMat4 = new THREE.Matrix4();

function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (raw !== geo) raw.dispose();
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const posAttr = geo.getAttribute('position');
  if (!geo.getAttribute('uv') && posAttr) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
  }
  for (const attrName of Object.keys(geo.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      geo.deleteAttribute(attrName);
    }
  }
  return geo;
}

/**
 * Collects static procedural geometries grouped by shared material and merges each
 * bucket into a single draw call via mergeGeometries, disposing intermediates.
 */
class GeoBatcher {
  private buckets = new Map<string, BatchBucket>();

  add(
    rawGeo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos?: [number, number, number],
    rot?: [number, number, number],
    castShadow = false,
    scl?: [number, number, number]
  ): void {
    const geo = normalizeForMerge(rawGeo);
    _batchPos.set(pos ? pos[0] : 0, pos ? pos[1] : 0, pos ? pos[2] : 0);
    _batchEuler.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0);
    _batchQuat.setFromEuler(_batchEuler);
    _batchScale.set(scl ? scl[0] : 1, scl ? scl[1] : 1, scl ? scl[2] : 1);
    _batchMat4.compose(_batchPos, _batchQuat, _batchScale);
    geo.applyMatrix4(_batchMat4);

    const key = mat.uuid;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { mat, geos: [], castShadow: false };
      this.buckets.set(key, bucket);
    }
    if (castShadow) bucket.castShadow = true;
    bucket.geos.push(geo);
  }

  addInMatrix(
    rawGeo: THREE.BufferGeometry,
    mat: THREE.Material,
    parentMatrix: THREE.Matrix4,
    localPos?: [number, number, number],
    localRot?: [number, number, number],
    castShadow = false
  ): void {
    const geo = normalizeForMerge(rawGeo);
    _batchPos.set(localPos ? localPos[0] : 0, localPos ? localPos[1] : 0, localPos ? localPos[2] : 0);
    _batchEuler.set(localRot ? localRot[0] : 0, localRot ? localRot[1] : 0, localRot ? localRot[2] : 0);
    _batchQuat.setFromEuler(_batchEuler);
    _batchScale.set(1, 1, 1);
    _batchMat4.compose(_batchPos, _batchQuat, _batchScale);
    geo.applyMatrix4(_batchMat4);
    geo.applyMatrix4(parentMatrix);

    const key = mat.uuid;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { mat, geos: [], castShadow: false };
      this.buckets.set(key, bucket);
    }
    if (castShadow) bucket.castShadow = true;
    bucket.geos.push(geo);
  }

  flush(target: THREE.Group, prefix = 'wpnBatch'): void {
    let idx = 0;
    this.buckets.forEach((bucket) => {
      if (bucket.geos.length === 0) return;
      const merged =
        bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
      if (bucket.geos.length > 1) {
        for (const g of bucket.geos) g.dispose();
      }
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, bucket.mat);
      mesh.name = `${prefix}_${idx++}`;
      mesh.castShadow = bucket.castShadow;
      target.add(mesh);
    });
    this.buckets.clear();
  }
}

/**
 * Photorealistic multi-part tactical firearm builder using shared TextureFactory PBR materials,
 * batched geometry merging for low draw calls, authentic class silhouettes, and real hollow optics.
 */
export function buildWeaponMesh(
  weaponId: WeaponId,
  attachments: AttachmentSelection,
  camoId: CamoId,
  textures: TextureFactory,
  forViewmodel = false,
  customization?: WeaponCustomizationVisuals
): WeaponMeshRig {
  const def = WEAPONS[weaponId];
  const group = new THREE.Group();
  const batch = new GeoBatcher();

  const anodized = textures.getWeaponMetalMaterial('anodized');
  const parkerized = textures.getWeaponMetalMaterial('parkerized');
  const fdeMat = textures.getWeaponMetalMaterial('fde');
  const stainless = textures.getWeaponMetalMaterial('stainless');
  const baseCamoMat = camoId === 'matte_carbon' ? anodized : textures.getCamoMaterial(camoId);
  const wear = Math.max(0, Math.min(1, customization?.weaponWear ?? 0));
  const camoMat =
    wear > 0.04 ? textures.getWeaponWearMaterial(baseCamoMat, wear) : baseCamoMat;

  const polymerMat = textures.getPolymerMaterial();
  const rubberMat = textures.getRubberMaterial();
  const brassMat = textures.getBrassMaterial();
  const coatedLens = textures.getOpticLensMaterial('coated', forViewmodel);
  const rubyLens = textures.getOpticLensMaterial('ruby', forViewmodel);
  const shotHullMat = textures.getBarrelMaterial('red_haz');

  const isPistol = def.weaponClass === 'PISTOL';
  const isSMG = def.weaponClass === 'SMG';
  const isSG = def.weaponClass === 'SG';
  const isLMG = def.weaponClass === 'LMG';
  const isSR = def.weaponClass === 'SR';

  const recW = isPistol ? 0.032 : isLMG ? 0.068 : 0.046;
  const recH = isPistol ? 0.044 : isLMG ? 0.08 : 0.06;
  const recL = isPistol ? 0.19 : isSMG ? 0.28 : isSR ? 0.42 : isLMG ? 0.45 : 0.35;

  const trimMat = isSR || isLMG ? parkerized : fdeMat;
  const boltGroup = new THREE.Group();
  boltGroup.name = 'boltGroup';
  const boltBatch = new GeoBatcher();

  // Lower Receiver / Polymer Pistol Frame
  if (isPistol) {
    // Tapered polymer lower frame with beaver tail and dust-cover accessory rail
    batch.add(
      makeRoundedBox(recW * 0.94, recH * 0.46, recL * 0.94, 0.0045),
      polymerMat,
      [0, -recH * 0.22, 0.012],
      undefined,
      !forViewmodel
    );
    const beaverTail = makeRoundedBox(recW * 0.72, 0.016, 0.042, 0.004);
    batch.add(beaverTail, polymerMat, [0, -recH * 0.06, recL * 0.51], [-0.26, 0, 0]);
    // Frame accessory rail dust cover (3 crisp slots)
    batch.add(new THREE.BoxGeometry(recW * 0.72, 0.007, 0.054), polymerMat, [0, -recH * 0.47, -0.052]);
    for (let t = 0; t < 3; t++) {
      batch.add(new THREE.BoxGeometry(recW * 0.76, 0.005, 0.007), rubberMat, [0, -recH * 0.51, -0.036 - t * 0.016]);
    }
    // Sculpted reciprocating slide inside boltGroup so the entire slide cycles on fire!
    boltBatch.add(
      makeRoundedBox(recW * 0.98, recH * 0.54, recL * 0.98, 0.0045),
      camoMat,
      [0, recH * 0.2, 0],
      undefined,
      !forViewmodel
    );
    boltBatch.add(
      new THREE.BoxGeometry(recW * 0.88, recH * 0.14, recL * 0.9),
      anodized,
      [0, recH * 0.45, 0]
    );
    // Machined rear & front cocking serrations on both slide flanks
    for (const side of [-1, 1]) {
      for (let s = 0; s < 5; s++) {
        boltBatch.add(
          new THREE.BoxGeometry(0.003, recH * 0.34, 0.004),
          rubberMat,
          [side * (recW * 0.49), recH * 0.18, 0.042 + s * 0.0095]
        );
      }
      for (let s = 0; s < 3; s++) {
        boltBatch.add(
          new THREE.BoxGeometry(0.003, recH * 0.3, 0.004),
          rubberMat,
          [side * (recW * 0.49), recH * 0.18, -0.048 - s * 0.0095]
        );
      }
    }
    // Top stainless barrel hood peeking inside slide top cutout
    batch.add(new THREE.BoxGeometry(recW * 0.52, 0.011, 0.048), stainless, [0, recH * 0.41, -0.014]);
  } else {
    // Rifle / SMG / LMG / SG / SR Lower Receiver + Flared Magwell
    batch.add(
      makeRoundedBox(recW * 0.94, recH * 0.52, recL * 0.92, 0.0045),
      parkerized,
      [0, -recH * 0.2, 0.015],
      undefined,
      !forViewmodel
    );
    batch.add(
      makeRoundedBox(recW * 1.06, recH * 0.4, 0.084, 0.0035),
      anodized,
      [0, -recH * 0.38, -0.058]
    );

    // Upper Receiver (boxier for LMG, sleek machined for AR/BR/SR)
    batch.add(
      makeRoundedBox(recW * (isLMG ? 1.08 : 1), recH * (isLMG ? 0.68 : 0.58), recL, isLMG ? 0.006 : 0.005),
      camoMat,
      [0, recH * 0.22, 0],
      undefined,
      !forViewmodel
    );

    // Rifle-only ejection port, port cover, deflector, forward assist & charging handle (strictly gated behind !isPistol!)
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.008, recH * 0.27, 0.088), rubberMat);
    port.name = 'port';
    port.position.set(recW * 0.5 + 0.001, recH * 0.21, -0.015);
    const portCover = new THREE.Mesh(new THREE.BoxGeometry(0.004, recH * 0.22, 0.086), anodized);
    portCover.name = 'portCover';
    portCover.position.set(recW * 0.5 + 0.005, recH * 0.05, -0.015);
    portCover.rotation.z = -0.35;
    const deflector = new THREE.Mesh(makeRoundedBox(0.016, 0.022, 0.026, 0.003), anodized);
    deflector.name = 'deflector';
    deflector.position.set(recW * 0.5 + 0.006, recH * 0.21, 0.042);
    deflector.rotation.y = 0.38;
    const fwdAssist = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.028, 10), parkerized);
    fwdAssist.name = 'fwdAssist';
    fwdAssist.rotation.x = Math.PI / 2;
    fwdAssist.rotation.z = -0.25;
    fwdAssist.position.set(recW * 0.5 + 0.008, recH * 0.22, 0.082);
    const chHandle = new THREE.Mesh(makeRoundedBox(recW * 1.18, 0.012, 0.024, 0.002), anodized);
    chHandle.name = 'chHandle';
    chHandle.position.set(0, recH * 0.44, recL * 0.46);
    group.add(port, portCover, deflector, fwdAssist, chHandle);

    // Animated bolt carrier inside boltGroup
    const boltCarrier = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.072, 10), stainless);
    boltCarrier.name = 'boltCarrier';
    boltCarrier.rotation.x = Math.PI / 2;
    boltCarrier.position.set(recW * 0.5 - 0.002, recH * 0.21, -0.015);
    boltGroup.add(boltCarrier);
    boltBatch.add(new THREE.BoxGeometry(0.01, 0.016, 0.068), stainless, [recW * 0.5 + 0.004, recH * 0.21, -0.012]);

    // Iconic bolt-action handle + oversized spherical knob on SR-08
    if (isSR) {
      boltBatch.add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.046, 8), stainless, [recW * 0.5 + 0.022, recH * 0.14, 0.078], [0, 0, Math.PI / 2.2]);
      boltBatch.add(new THREE.SphereGeometry(0.0105, 10, 8), anodized, [recW * 0.5 + 0.042, recH * 0.08, 0.08]);
    }
  }

  // Takedown pins & fire selector (batched)
  if (!isPistol) {
    for (const pz of [-0.072, 0.09]) {
      batch.add(new THREE.CylinderGeometry(0.0052, 0.0052, recW + 0.009, 10), stainless, [0, -recH * 0.22, pz], [0, 0, Math.PI / 2]);
    }
  }
  batch.add(new THREE.BoxGeometry(recW + 0.011, 0.008, 0.02), anodized, [0, -recH * 0.14, isPistol ? 0.032 : 0.068], [0.55, 0, 0]);

  // Precision MIL-STD-1913 Picatinny rail spine + batched chamfered teeth (1 draw call!)
  if (!isPistol) {
    batch.add(new THREE.BoxGeometry(recW * 0.46, 0.0055, recL * 0.94), parkerized, [0, recH * 0.535, -0.005]);
    const toothCount = Math.floor(recL / 0.013);
    for (let t = 0; t < toothCount; t++) {
      const tz = -recL * 0.46 + t * 0.0125;
      batch.add(new THREE.BoxGeometry(recW * 0.5, 0.0042, 0.006), anodized, [0, recH * 0.585, tz]);
    }
    // Folded MBUS backup rear iron sight
    batch.add(makeRoundedBox(0.024, 0.014, 0.032, 0.002), polymerMat, [0, recH * 0.615, recL * 0.36]);
  }

  // LMG-6 hinged top cover with feed tray & offset carry handle
  if (isLMG) {
    batch.add(makeRoundedBox(recW * 1.12, 0.018, 0.22, 0.004), parkerized, [0, recH * 0.58, -0.05]);
    // Feed tray side latches
    batch.add(new THREE.BoxGeometry(recW * 1.18, 0.01, 0.044), stainless, [0, recH * 0.5, -0.06]);
    // Offset carry handle
    batch.add(new THREE.CylinderGeometry(0.005, 0.005, 0.052, 8), anodized, [0.022, recH * 0.72, -0.14], [0, 0, -0.35]);
    batch.add(new THREE.CylinderGeometry(0.009, 0.009, 0.088, 10), rubberMat, [0.034, recH * 0.86, -0.1], [Math.PI / 2, 0, 0]);
  }

  // SG-12 side-saddle shell rack holding 4 visible shotgun hulls on the left receiver flank
  if (isSG) {
    batch.add(new THREE.BoxGeometry(0.012, 0.046, 0.135), polymerMat, [-recW * 0.5 - 0.006, 0.004, -0.02]);
    for (let s = 0; s < 4; s++) {
      const sz = -0.065 + s * 0.03;
      batch.add(new THREE.CylinderGeometry(0.0092, 0.0092, 0.048, 10), shotHullMat, [-recW * 0.5 - 0.013, 0.012, sz]);
      batch.add(new THREE.CylinderGeometry(0.0096, 0.0096, 0.013, 10), brassMat, [-recW * 0.5 - 0.013, -0.016, sz]);
    }
  }

  // Distinct Class-Specific Buttstock
  if (!isPistol) {
    const stockLen = isSMG ? 0.16 : isSR ? 0.27 : isLMG ? 0.24 : 0.22;
    if (isSMG) {
      // Folding / collapsing skeletonized PDW wire stock
      batch.add(makeRoundedBox(recW * 0.82, 0.036, 0.032, 0.004), parkerized, [0, 0.002, recL * 0.5 + 0.014]);
      for (const side of [-1, 1]) {
        batch.add(new THREE.CylinderGeometry(0.0045, 0.0045, stockLen * 0.94, 8), anodized, [side * recW * 0.34, 0.012, recL * 0.5 + stockLen * 0.48], [Math.PI / 2, 0, 0]);
        batch.add(new THREE.CylinderGeometry(0.004, 0.004, stockLen * 0.88, 8), anodized, [side * recW * 0.34, -0.022, recL * 0.5 + stockLen * 0.48], [Math.PI / 2 - 0.14, 0, 0]);
      }
      batch.add(makeRoundedBox(recW * 0.78, 0.092, 0.018, 0.004), rubberMat, [0, -0.012, recL * 0.5 + stockLen * 0.95]);
    } else if (isSR) {
      // Precision sniper chassis stock with adjustable cheek riser & folded rear monopod
      batch.add(makeRoundedBox(recW * 0.86, 0.034, stockLen * 0.92, 0.005), parkerized, [0, -0.006, recL * 0.5 + stockLen * 0.46]);
      batch.add(makeRoundedBox(recW * 0.76, 0.032, stockLen * 0.48, 0.006), rubberMat, [0, 0.032, recL * 0.5 + stockLen * 0.56]);
      batch.add(new THREE.CylinderGeometry(0.005, 0.005, 0.044, 8), stainless, [0, 0.012, recL * 0.5 + stockLen * 0.44]);
      batch.add(new THREE.CylinderGeometry(0.005, 0.005, 0.044, 8), stainless, [0, 0.012, recL * 0.5 + stockLen * 0.66]);
      // Folded monopod pod under rear chassis
      batch.add(new THREE.CylinderGeometry(0.009, 0.008, 0.068, 10), anodized, [0, -0.046, recL * 0.5 + stockLen * 0.74], [Math.PI / 2, 0, 0]);
      batch.add(makeRoundedBox(recW * 0.92, 0.132, 0.028, 0.006), rubberMat, [0, -0.022, recL * 0.5 + stockLen * 0.97]);
    } else {
      // Tactical Crane / CTR buttstock (AR / BR / SG / LMG)
      batch.add(new THREE.CylinderGeometry(0.02, 0.02, 0.018, 12), stainless, [0, 0.006, recL * 0.5 + 0.008], [Math.PI / 2, 0, 0]);
      batch.add(new THREE.CylinderGeometry(0.0145, 0.0145, stockLen * 0.88, 12), anodized, [0, 0.006, recL * 0.5 + stockLen * 0.36], [Math.PI / 2, 0, 0]);
      batch.add(makeRoundedBox(recW * 0.84, 0.042, stockLen * 0.72, 0.006), trimMat, [0, 0.012, recL * 0.5 + stockLen * 0.62]);
      batch.add(new THREE.BoxGeometry(recW * 0.48, 0.018, stockLen * 0.6), polymerMat, [0, -0.036, recL * 0.5 + stockLen * 0.6], [-0.28, 0, 0]);
      batch.add(new THREE.BoxGeometry(recW * 0.4, 0.012, 0.055), rubberMat, [0, -0.015, recL * 0.5 + stockLen * 0.58]);
      batch.add(makeRoundedBox(recW * 0.88, 0.12, 0.024, 0.005), rubberMat, [0, -0.026, recL * 0.5 + stockLen * 0.96]);
    }
  }

  // Ergonomic Textured Pistol Grip (batched via parent matrix so baseplate always aligns flush)
  const gripPos = new THREE.Vector3(0, -recH * 0.5 - 0.044, isPistol ? 0.055 : 0.095);
  const gripQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, 0, 0));
  const gripMat4 = new THREE.Matrix4().compose(gripPos, gripQuat, new THREE.Vector3(1, 1, 1));
  batch.addInMatrix(makeRoundedBox(recW * 0.62, 0.118, 0.04, 0.006), isPistol ? polymerMat : trimMat, gripMat4);
  batch.addInMatrix(new THREE.BoxGeometry(recW * 0.58, 0.012, 0.042), rubberMat, gripMat4, [0, -0.059, 0]);

  batch.add(new THREE.BoxGeometry(recW * 0.34, 0.008, 0.062), anodized, [0, -recH * 0.5 - 0.026, isPistol ? 0.015 : 0.044]);
  batch.add(new THREE.BoxGeometry(0.0055, 0.024, 0.007), stainless, [0, -recH * 0.5 - 0.01, isPistol ? 0.02 : 0.052], [0.28, 0, 0]);

  // Handguard / Shroud + Gas Tube + Class-Specific Hardware
  const hgLen = isPistol ? 0 : isSMG ? 0.15 : isSR ? 0.28 : isSG ? 0.27 : 0.26;
  let lightCone: THREE.Mesh | null = null;
  if (hgLen > 0) {
    batch.add(makeRoundedBox(recW * 0.94, recH * 0.74, hgLen, 0.006), trimMat, [0, 0.006, -(recL * 0.5 + hgLen * 0.45)]);
    batch.add(new THREE.BoxGeometry(recW * 0.46, 0.009, hgLen * 0.96), anodized, [0, recH * 0.43, -(recL * 0.5 + hgLen * 0.45)]);

    // Batched M-LOK slots & heat-shield ribs
    const slots = Math.max(3, Math.floor(hgLen / 0.05));
    for (let i = 0; i < slots; i++) {
      const sz = -(recL * 0.5 + 0.036 + i * 0.044);
      batch.add(new THREE.BoxGeometry(recW * 0.98, 0.012, 0.026), rubberMat, [0, 0.006, sz]);
      batch.add(new THREE.BoxGeometry(recW * 0.5, 0.008, 0.013), anodized, [0, recH * 0.49, sz]);
    }

    // LMG-6 ribbed barrel cooling shroud + folded bipod legs
    if (isLMG) {
      for (let f = 0; f < 5; f++) {
        const fz = -(recL * 0.5 + 0.04 + f * 0.044);
        batch.add(new THREE.CylinderGeometry(recW * 0.42, recW * 0.42, 0.012, 12), anodized, [0, 0.012, fz], [Math.PI / 2, 0, 0]);
      }
      for (const side of [-1, 1]) {
        batch.add(new THREE.CylinderGeometry(0.006, 0.005, 0.21, 8), parkerized, [side * 0.032, -0.042, -(recL * 0.5 + hgLen * 0.72)], [Math.PI / 2 + 0.06, 0, side * 0.08]);
        batch.add(new THREE.BoxGeometry(0.016, 0.016, 0.024), rubberMat, [side * 0.04, -0.048, -(recL * 0.5 + hgLen * 0.34)]);
      }
    }

    // Stainless steel gas tube
    if (!isSG) {
      batch.add(new THREE.CylinderGeometry(0.0045, 0.0045, hgLen * 0.92, 8), stainless, [0, 0.027, -(recL * 0.5 + hgLen * 0.45)], [Math.PI / 2, 0, 0]);
    }

    // SureFire Scout M600 weapon light with emissive lens + soft additive beam cone
    if (!isSG) {
      const lightZ = -(recL * 0.5 + hgLen * 0.66);
      const lightX = recW * 0.58 + 0.004;
      batch.add(new THREE.BoxGeometry(0.014, 0.012, 0.036), anodized, [recW * 0.52, 0.012, lightZ + 0.01]);
      batch.add(new THREE.CylinderGeometry(0.011, 0.011, 0.095, 12), parkerized, [lightX, 0.015, lightZ - 0.01], [Math.PI / 2, 0, 0]);
      batch.add(new THREE.CylinderGeometry(0.014, 0.012, 0.03, 12), anodized, [lightX, 0.015, lightZ - 0.064], [Math.PI / 2, 0, 0]);
      const lightLens = new THREE.Mesh(
        new THREE.CircleGeometry(0.0115, 12),
        textures.getWeaponLightLensMaterial()
      );
      lightLens.position.set(lightX, 0.015, lightZ - 0.08);
      lightLens.rotation.y = Math.PI;
      group.add(lightLens);

      // Subtle volumetric beam cone extending forward from the bezel (fades cleanly to zero alpha)
      const coneLen = forViewmodel ? 0.36 : 0.48;
      const coneGeo = new THREE.ConeGeometry(0.068, coneLen, 14, 1, true);
      coneGeo.rotateX(Math.PI / 2);
      coneGeo.translate(0, 0, -coneLen * 0.5);
      lightCone = new THREE.Mesh(coneGeo, textures.getWeaponLightConeMaterial());
      lightCone.name = 'lightCone';
      lightCone.position.set(lightX, 0.015, lightZ - 0.08);
      group.add(lightCone);
    }
  }

  // Barrel (+ fluted grooves for SR, vented heat shield & ribbed pump forend for SG)
  const barrelLen =
    attachments.barrel === 'cqb'
      ? isPistol ? 0.07 : isSR ? 0.24 : 0.14
      : attachments.barrel === 'extended'
        ? isPistol ? 0.14 : isSR ? 0.54 : 0.34
        : isPistol ? 0.1 : isSR ? 0.42 : isSMG ? 0.16 : 0.24;
  const barrelStart = -recL * 0.5 - hgLen * 0.85;
  const barrelRad = isSR ? 0.0125 : isSG ? 0.0155 : 0.0105;
  batch.add(
    new THREE.CylinderGeometry(barrelRad * 0.92, barrelRad * 1.12, barrelLen + (isPistol ? 0.03 : 0.06), 14),
    isPistol ? stainless : parkerized,
    [0, 0.012, barrelStart - barrelLen * 0.45],
    [Math.PI / 2, 0, 0]
  );

  if (isSR) {
    // Machined longitudinal barrel fluting ribs
    for (let fl = 0; fl < 4; fl++) {
      const ang = (fl / 4) * Math.PI * 2 + Math.PI / 4;
      batch.add(
        new THREE.BoxGeometry(0.004, 0.004, barrelLen * 0.78),
        anodized,
        [Math.cos(ang) * (barrelRad * 0.95), 0.012 + Math.sin(ang) * (barrelRad * 0.95), barrelStart - barrelLen * 0.44]
      );
    }
  }

  if (isSG) {
    // Under-barrel tubular magazine tube + barrel clamp + vented heat shield + ribbed pump forend
    batch.add(new THREE.CylinderGeometry(0.013, 0.013, barrelLen + 0.04, 12), anodized, [0, -0.016, barrelStart - barrelLen * 0.42], [Math.PI / 2, 0, 0]);
    batch.add(new THREE.BoxGeometry(0.032, 0.042, 0.016), stainless, [0, -0.002, barrelStart - barrelLen * 0.68]);
    // Vented upper heat shield over shotgun barrel
    batch.add(new THREE.BoxGeometry(0.034, 0.007, barrelLen * 0.76), anodized, [0, 0.028, barrelStart - barrelLen * 0.38]);
    for (let v = 0; v < 6; v++) {
      batch.add(new THREE.BoxGeometry(0.036, 0.004, 0.01), rubberMat, [0, 0.03, barrelStart - 0.04 - v * 0.028]);
    }
    batch.add(makeRoundedBox(0.042, 0.036, 0.14, 0.006), rubberMat, [0, -0.02, barrelStart - 0.04]);
    for (let r = 0; r < 6; r++) {
      batch.add(new THREE.BoxGeometry(0.046, 0.039, 0.009), polymerMat, [0, -0.02, barrelStart - 0.092 + r * 0.02]);
    }
  }

  // Muzzle Device
  const muzzleZ = barrelStart - barrelLen * 0.92;
  if (attachments.muzzle === 'suppressor') {
    batch.add(new THREE.CylinderGeometry(0.021, 0.021, 0.17, 16), parkerized, [0, 0.012, muzzleZ - 0.065], [Math.PI / 2, 0, 0]);
    batch.add(new THREE.CylinderGeometry(0.0225, 0.0225, 0.018, 16), fdeMat, [0, 0.012, muzzleZ + 0.01], [Math.PI / 2, 0, 0]);
    batch.add(new THREE.CircleGeometry(0.011, 12), rubberMat, [0, 0.012, muzzleZ - 0.151], [0, Math.PI, 0]);
  } else if (attachments.muzzle === 'compensator' || attachments.muzzle === 'muzzle_brake') {
    batch.add(makeRoundedBox(0.028, 0.028, 0.056, 0.003), anodized, [0, 0.012, muzzleZ - 0.022]);
    batch.add(new THREE.BoxGeometry(0.03, 0.013, 0.014), rubberMat, [0, 0.012, muzzleZ - 0.022]);
  } else if (isPistol) {
    // Exposed beveled barrel crown
    batch.add(new THREE.CylinderGeometry(0.0082, 0.009, 0.014, 12), stainless, [0, 0.012, muzzleZ - 0.004], [Math.PI / 2, 0, 0]);
    batch.add(new THREE.CircleGeometry(0.0052, 10), rubberMat, [0, 0.012, muzzleZ - 0.0115], [0, Math.PI, 0]);
  } else {
    batch.add(new THREE.CylinderGeometry(0.014, 0.013, 0.044, 12), parkerized, [0, 0.012, muzzleZ - 0.016], [Math.PI / 2, 0, 0]);
    batch.add(new THREE.CircleGeometry(0.008, 10), rubberMat, [0, 0.012, muzzleZ - 0.039], [0, Math.PI, 0]);
  }

  // Magazine Group (batched per material; pistol gets flush angled mag baseplate!)
  const magazineGroup = new THREE.Group();
  magazineGroup.name = 'magazineGroup';
  const magBatch = new GeoBatcher();
  if (isPistol) {
    magBatch.addInMatrix(
      makeRoundedBox(recW * 0.64, 0.02, 0.048, 0.0035),
      rubberMat,
      gripMat4,
      [0, -0.068, 0]
    );
    if (attachments.magazine === 'extended') {
      magBatch.addInMatrix(
        makeRoundedBox(recW * 0.62, 0.042, 0.044, 0.003),
        anodized,
        gripMat4,
        [0, -0.095, 0]
      );
    }
  } else if (isLMG) {
    magBatch.add(makeRoundedBox(0.098, 0.142, 0.108, 0.007), trimMat, [0, -recH * 0.5 - 0.068, -0.055]);
    // Visible brass ammo belt feeding up into top cover tray
    for (let b = 0; b < 5; b++) {
      magBatch.add(
        new THREE.CylinderGeometry(0.0048, 0.0048, 0.038, 6),
        brassMat,
        [-0.046 + b * 0.003, -recH * 0.08 + b * 0.016, -0.055],
        [Math.PI / 2, 0, 0]
      );
    }
  } else if (!isSG) {
    const isExt = attachments.magazine === 'extended';
    const magMat = attachments.magazine === 'fast_pull' ? trimMat : polymerMat;
    const segs = isExt ? 3 : 2;
    const segH = isSR ? 0.058 : isSMG ? 0.068 : 0.072;
    let my = -recH * 0.5 - 0.036;
    let mz = -0.062;
    for (let i = 0; i < segs; i++) {
      const tilt = isSMG ? -0.08 : -0.16 - i * 0.1;
      magBatch.add(makeRoundedBox(recW * 0.58, segH, 0.056, 0.004), magMat, [0, my, mz], [tilt, 0, 0]);
      if (i === 0) {
        for (let r = -1; r <= 1; r++) {
          magBatch.add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.036, 6), brassMat, [recW * 0.29, my + r * 0.011, mz], [Math.PI / 2, 0, 0]);
        }
      }
      magBatch.add(new THREE.BoxGeometry(recW * 0.62, 0.009, 0.058), rubberMat, [0, my - segH * 0.35, mz + 0.005], [tilt, 0, 0]);
      my -= segH * 0.85;
      mz -= Math.sin(-tilt) * segH * 0.82;
    }
    if (attachments.magazine === 'fast_pull') {
      magBatch.add(new THREE.TorusGeometry(0.016, 0.0035, 6, 12), rubberMat, [0, my + 0.006, mz + 0.005]);
    }
  }
  magBatch.flush(magazineGroup, 'magBatch');
  group.add(magazineGroup);

  // Underbarrel attachment (Vertical Grip, Angled Grip, PEQ-15 Laser Module + beam + surface dot)
  const hgBottomY = 0.006 - recH * 0.37;
  let laserBeam: THREE.Mesh | null = null;
  let laserDot: THREE.Mesh | null = null;
  if (attachments.underbarrel === 'vertical' && !isPistol) {
    batch.add(new THREE.BoxGeometry(0.036, 0.014, 0.042), anodized, [0, hgBottomY - 0.002, -(recL * 0.5 + hgLen * 0.48)]);
    batch.add(new THREE.CylinderGeometry(0.015, 0.017, 0.1, 12), rubberMat, [0, hgBottomY - 0.052, -(recL * 0.5 + hgLen * 0.48)]);
  } else if (attachments.underbarrel === 'angled' && !isPistol) {
    batch.add(new THREE.BoxGeometry(0.032, 0.012, 0.105), anodized, [0, hgBottomY - 0.003, -(recL * 0.5 + hgLen * 0.48)]);
    batch.add(makeRoundedBox(0.03, 0.032, 0.095, 0.005), polymerMat, [0, hgBottomY - 0.017, -(recL * 0.5 + hgLen * 0.48)], [0.28, 0, 0]);
  } else if (attachments.underbarrel === 'laser') {
    const laserMats = textures.getLaserMaterials();
    const lx = isPistol ? 0 : recW * 0.5 + 0.016;
    const ly = isPistol ? -recH * 0.58 : 0.01;
    const lz = isPistol ? -0.052 : barrelStart + 0.05;
    batch.add(makeRoundedBox(0.034, 0.024, 0.084, 0.004), fdeMat, [lx, ly, lz]);
    const lensDot = new THREE.Mesh(new THREE.CircleGeometry(0.005, 8), laserMats.dot);
    lensDot.position.set(lx, ly, lz - 0.043);
    lensDot.rotation.y = Math.PI;
    group.add(lensDot);

    const beamGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 22, 6);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, -11);
    laserBeam = new THREE.Mesh(beamGeo, laserMats.beam);
    laserBeam.name = 'laserBeam';
    laserBeam.position.set(lx, ly, lz - 0.045);
    group.add(laserBeam);

    laserDot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), laserMats.dot);
    laserDot.name = 'laserDot';
    laserDot.position.set(lx, ly, lz - 18);
    group.add(laserDot);
  }

  // Optics: textured emissive reticles for red_dot/holo + rear ocular lens for acog/sniper_var
  const opticY = recH * 0.6 + 0.006;
  let opticAnchor = new THREE.Vector3(0, opticY + 0.026, 0.01);

  if (attachments.optic === 'iron') {
    batch.add(makeRoundedBox(0.028, 0.024, 0.018, 0.002), anodized, [0, opticY + 0.01, 0.08]);
    batch.add(new THREE.BoxGeometry(0.006, 0.026, 0.012), anodized, [0, opticY + 0.011, barrelStart - barrelLen * 0.25]);
    opticAnchor = new THREE.Vector3(0, opticY + 0.02, 0.08);
  } else if (attachments.optic === 'red_dot') {
    batch.add(makeRoundedBox(0.032, 0.018, 0.044, 0.0025), anodized, [0, opticY + 0.008, 0.01]);
    batch.add(new THREE.CylinderGeometry(0.018, 0.018, 0.056, 18, 1, true), parkerized, [0, opticY + 0.031, 0.01], [Math.PI / 2, 0, 0]);
    batch.add(new THREE.TorusGeometry(0.0175, 0.0028, 8, 20), anodized, [0, opticY + 0.031, -0.018]);
    batch.add(new THREE.TorusGeometry(0.0175, 0.0028, 8, 20), anodized, [0, opticY + 0.031, 0.038]);
    batch.add(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 10), anodized, [0.02, opticY + 0.035, 0.01], [0, 0, Math.PI / 2]);
    batch.add(new THREE.CylinderGeometry(0.0055, 0.0055, 0.009, 10), anodized, [0, opticY + 0.052, 0.01]);
    batch.add(new THREE.BoxGeometry(0.006, 0.01, 0.024), parkerized, [-0.019, opticY + 0.008, 0.014]);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.016, 18), rubyLens);
    lens.position.set(0, opticY + 0.031, -0.012);
    const reticleMat = customization?.reticleShape
      ? textures.getCustomReticleMaterial(customization.reticleShape, customization.reticleColor ?? '#ff4b4b')
      : textures.getReticleMaterial('red_dot');
    const reticle = new THREE.Mesh(
      new THREE.PlaneGeometry(0.018, 0.018),
      reticleMat
    );
    reticle.name = 'redDotReticle';
    reticle.position.set(0, opticY + 0.031, 0.01);
    group.add(lens, reticle);
    if (!forViewmodel) {
      const lensRear = new THREE.Mesh(new THREE.CircleGeometry(0.0155, 18), coatedLens);
      lensRear.position.set(0, opticY + 0.031, 0.035);
      group.add(lensRear);
    }
    opticAnchor = new THREE.Vector3(0, opticY + 0.031, 0.01);
  } else if (attachments.optic === 'holo') {
    batch.add(makeRoundedBox(0.044, 0.016, 0.072, 0.003), fdeMat, [0, opticY + 0.007, 0.0]);
    batch.add(new THREE.BoxGeometry(0.005, 0.036, 0.068), fdeMat, [-0.02, opticY + 0.03, 0.0]);
    batch.add(new THREE.BoxGeometry(0.005, 0.036, 0.068), fdeMat, [0.02, opticY + 0.03, 0.0]);
    batch.add(new THREE.BoxGeometry(0.046, 0.005, 0.068), fdeMat, [0, opticY + 0.048, 0.0]);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 0.03), coatedLens);
    glass.position.set(0, opticY + 0.03, 0.026);
    const holoMat = customization?.reticleShape
      ? textures.getCustomReticleMaterial(customization.reticleShape, customization.reticleColor ?? '#ff4b4b')
      : textures.getReticleMaterial('holo');
    const holoRet = new THREE.Mesh(
      new THREE.PlaneGeometry(0.024, 0.024),
      holoMat
    );
    holoRet.name = 'holoReticle';
    holoRet.position.set(0, opticY + 0.03, 0.027);
    group.add(glass, holoRet);
    opticAnchor = new THREE.Vector3(0, opticY + 0.03, 0.02);
  } else if (attachments.optic === 'acog' || attachments.optic === 'sniper_var') {
    const isSnip = attachments.optic === 'sniper_var';
    const scopeLen = isSnip ? 0.27 : 0.15;
    const scopeRad = isSnip ? 0.024 : 0.02;
    batch.add(makeRoundedBox(0.032, 0.024, 0.1, 0.003), anodized, [0, opticY + 0.012, 0.0]);
    batch.add(new THREE.CylinderGeometry(scopeRad, scopeRad * 0.9, scopeLen, 18), parkerized, [0, opticY + 0.042, -0.01], [Math.PI / 2, 0, 0]);
    batch.add(new THREE.CylinderGeometry(0.01, 0.01, 0.018, 12), stainless, [0, opticY + 0.042 + scopeRad + 0.006, 0.0]);
    batch.add(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 12), stainless, [scopeRad + 0.006, opticY + 0.042, 0.0], [0, 0, Math.PI / 2]);
    batch.add(new THREE.CylinderGeometry(scopeRad * 1.24, scopeRad, 0.056, 18), parkerized, [0, opticY + 0.042, -0.01 - scopeLen * 0.5 + 0.02], [Math.PI / 2, 0, 0]);
    // Front objective lens
    const frontLens = new THREE.Mesh(new THREE.CircleGeometry(scopeRad * 0.88, 18), coatedLens);
    frontLens.name = 'scopeObjectiveLens';
    frontLens.position.set(0, opticY + 0.042, -0.01 - scopeLen * 0.5 - 0.002);
    frontLens.rotation.y = Math.PI;
    // Rear ocular lens + protective bezel ring
    const rearZ = -0.01 + scopeLen * 0.5 + 0.002;
    batch.add(new THREE.TorusGeometry(scopeRad * 0.92, 0.0026, 8, 18), anodized, [0, opticY + 0.042, rearZ]);
    const rearLens = new THREE.Mesh(new THREE.CircleGeometry(scopeRad * 0.82, 18), coatedLens);
    rearLens.name = 'scopeOcularLens';
    rearLens.position.set(0, opticY + 0.042, rearZ - 0.001);
    group.add(frontLens, rearLens);
    opticAnchor = new THREE.Vector3(0, opticY + 0.042, 0.0);
  }

  boltBatch.flush(boltGroup, 'boltBatch');
  group.add(boltGroup);
  batch.flush(group, 'wpnBatch');

  // Heated barrel-tip emissive sleeve (dark at rest, glows cherry-orange under sustained fire)
  const barrelGlowMat = forViewmodel
    ? new THREE.MeshStandardMaterial({
        color: 0x262a30,
        roughness: 0.42,
        metalness: 0.85,
        emissive: 0x000000,
        emissiveIntensity: 0,
      })
    : null;
  if (barrelGlowMat) {
    const glowSleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0108, 0.0108, Math.min(0.14, barrelLen * 0.42), 10),
      barrelGlowMat
    );
    glowSleeve.rotation.x = Math.PI / 2;
    glowSleeve.position.set(0, 0.012, muzzleZ + Math.min(0.08, barrelLen * 0.28));
    glowSleeve.name = 'barrelHeatSleeve';
    group.add(glowSleeve);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.012, muzzleZ - 0.02);
  group.add(muzzlePoint);

  const ejectPoint = new THREE.Object3D();
  ejectPoint.position.set(recW * 0.5 + 0.022, 0.02, 0.0);
  group.add(ejectPoint);

  return { group, muzzlePoint, ejectPoint, boltGroup, magazineGroup, laserBeam, laserDot, lightCone, barrelGlowMat, opticAnchor };
}

export function buildViewmodelRig(
  weaponId: WeaponId,
  attachments: AttachmentSelection,
  camoId: CamoId,
  textures: TextureFactory,
  faction: FactionId,
  customization?: WeaponCustomizationVisuals
): ViewmodelRig {
  const root = new THREE.Group();
  const swayPivot = new THREE.Group();
  const weaponPivot = new THREE.Group();

  const sleeveMat = textures.getCamoFabricMaterial(faction === 'helio' ? 'multicam' : 'ranger_green');
  const cuffMat = textures.getCuffMaterial();
  const gloveMat = textures.getFabricMaterial(0x282622, 0.88, 0.06);
  const knuckleMat = textures.getKnuckleMaterial();
  const watchDialMat = textures.getWatchDialMaterial();
  const watchMetal = textures.getWeaponMetalMaterial('stainless');

  // Left sculpted forearm sweeping naturally from lower-left into an authentic C-clamp grip
  const leftArmMesh = new THREE.Group();
  leftArmMesh.name = 'leftArmMesh';
  const lBatch = new GeoBatcher();
  lBatch.add(makeLimbLathe(0.038, 0.046, 0.033, 0.39, 16), sleeveMat, [0, 0, 0.19], [Math.PI / 2, 0, 0]);
  lBatch.add(new THREE.CylinderGeometry(0.035, 0.038, 0.042, 16), cuffMat, [0, 0, 0.01], [Math.PI / 2, 0, 0]);
  lBatch.add(makeRoundedBox(0.022, 0.008, 0.032, 0.002), gloveMat, [0.028, 0.022, 0.012]);
  // Rugged round brushed-titanium tactical watch
  lBatch.add(new THREE.TorusGeometry(0.0345, 0.006, 8, 20), cuffMat, [0, 0, 0.042]);
  lBatch.add(new THREE.CylinderGeometry(0.02, 0.021, 0.011, 20), watchMetal, [0.006, 0.035, 0.042]);
  // Gloved palm, carbon knuckle guard, 4 wrapped fingers, thumb
  lBatch.add(makeRoundedBox(0.054, 0.034, 0.068, 0.012), gloveMat, [0.016, -0.004, -0.04]);
  lBatch.add(makeRoundedBox(0.048, 0.012, 0.02, 0.004), knuckleMat, [0.016, 0.015, -0.04]);
  for (let fi = 0; fi < 4; fi++) {
    lBatch.add(new THREE.CylinderGeometry(0.0068, 0.0058, 0.046, 8), gloveMat, [0.038, 0.013, -0.061 + fi * 0.015], [0, 0, Math.PI / 1.92]);
  }
  lBatch.add(new THREE.CylinderGeometry(0.0078, 0.0062, 0.048, 8), gloveMat, [0.008, 0.024, -0.054], [Math.PI / 2.4, 0.14, -0.58]);
  lBatch.flush(leftArmMesh, 'lArmBatch');
  const lWatchFace = new THREE.Mesh(new THREE.CircleGeometry(0.0165, 20), watchDialMat);
  lWatchFace.rotation.x = -Math.PI / 2;
  lWatchFace.position.set(0.006, 0.0412, 0.042);
  leftArmMesh.add(lWatchFace);
  leftArmMesh.position.set(-0.092, -0.064, -0.212);
  leftArmMesh.rotation.set(0.14, -0.44, 0.22);

  // Right sculpted forearm gripping pistol grip with cuff tab, knuckle guard, wrapped fingers & trigger finger
  const rightArmMesh = new THREE.Group();
  rightArmMesh.name = 'rightArmMesh';
  const rBatch = new GeoBatcher();
  rBatch.add(makeLimbLathe(0.038, 0.045, 0.032, 0.34, 14), sleeveMat, [0, 0, 0.17], [Math.PI / 2, 0, 0]);
  rBatch.add(new THREE.CylinderGeometry(0.034, 0.036, 0.042, 14), cuffMat, [0, 0, 0.028], [Math.PI / 2, 0, 0]);
  rBatch.add(makeRoundedBox(0.056, 0.046, 0.07, 0.01), gloveMat, [0, 0, -0.01]);
  rBatch.flush(rightArmMesh, 'rArmBatch');

  const rCuffTab = new THREE.Mesh(makeRoundedBox(0.022, 0.008, 0.03, 0.002), gloveMat);
  rCuffTab.name = 'rCuffTab';
  rCuffTab.position.set(-0.026, 0.024, 0.026);
  const rKnuckle = new THREE.Mesh(makeRoundedBox(0.046, 0.012, 0.02, 0.004), knuckleMat);
  rKnuckle.name = 'rKnuckle';
  rKnuckle.position.set(0.008, 0.024, -0.022);
  rightArmMesh.add(rCuffTab, rKnuckle);

  // 3 fingers wrapped snugly around the pistol grip
  for (let fi = 0; fi < 3; fi++) {
    const rFinger = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0058, 0.048, 8), gloveMat);
    rFinger.name = `rFinger_${fi}`;
    rFinger.rotation.set(0.18, 0.1, Math.PI / 1.85);
    rFinger.position.set(-0.022, -0.006 - fi * 0.013, -0.036 + fi * 0.008);
    rightArmMesh.add(rFinger);
  }
  // Thumb wrapping the inner frame side
  const rThumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.006, 0.044, 8), gloveMat);
  rThumb.name = 'rThumb';
  rThumb.rotation.set(Math.PI / 2.2, -0.18, 0.42);
  rThumb.position.set(-0.026, 0.022, -0.024);
  // Articulated trigger finger reaching forward into trigger guard
  const rTriggerFinger = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0052, 0.056, 8), gloveMat);
  rTriggerFinger.name = 'rTriggerFinger';
  rTriggerFinger.rotation.set(Math.PI / 2.1, 0.05, 0.16);
  rTriggerFinger.position.set(-0.012, 0.014, -0.058);
  rightArmMesh.add(rThumb, rTriggerFinger);

  rightArmMesh.position.set(0.038, -0.088, 0.12);
  rightArmMesh.rotation.set(0.08, 0.1, 0);

  const weaponRig = buildWeaponMesh(weaponId, attachments, camoId, textures, true, customization);

  // Multi-plane incandescent volumetric plasma muzzle flash burst (additive!)
  const muzzleFlash = new THREE.Group();
  muzzleFlash.name = 'muzzleFlash';
  const flashTex = textures.getMuzzleFlashTexture();
  const flashMat = new THREE.MeshBasicMaterial({
    map: flashTex,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), flashMat);
  const p2 = p1.clone();
  p2.rotation.y = Math.PI / 2;
  const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), flashMat);
  p3.rotation.x = Math.PI / 2;
  muzzleFlash.add(p1, p2, p3);
  muzzleFlash.visible = false;
  muzzleFlash.position.copy(weaponRig.muzzlePoint.position);

  // Lingering muzzle smoke wisp anchor (dedicated material opacity so it fades independently)
  const smokeMat = new THREE.MeshBasicMaterial({
    map: textures.getSmokePuffTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const muzzleSmoke = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), smokeMat);
  muzzleSmoke.name = 'muzzleSmoke';
  muzzleSmoke.visible = false;
  muzzleSmoke.position.copy(weaponRig.muzzlePoint.position);

  const muzzleLight = new THREE.PointLight(0xffb454, 0, 9, 2);
  muzzleLight.position.copy(weaponRig.muzzlePoint.position);

  weaponPivot.add(weaponRig.group, leftArmMesh, rightArmMesh, muzzleFlash, muzzleSmoke, muzzleLight);
  swayPivot.add(weaponPivot);
  root.add(swayPivot);

  return {
    root,
    swayPivot,
    weaponPivot,
    leftArmMesh,
    rightArmMesh,
    weaponRig,
    muzzleFlash,
    muzzleSmoke,
    muzzleLight,
  };
}


/**
 * Photorealistic modern special-operations soldier rig with MultiCam/Ranger-Green ripstop camo,
 * sculpted LatheGeometry anatomy, Crye JPC plate carrier + 3 PMAGs, high-cut FAST helmet +
 * flipped-up PVS-31 NVGs + Peltor ComTac comms headset + boom mic, balaclava sealing the neck,
 * dark tinted ballistic goggles, battle belt, IFAK, assault pack, and lace-up combat boots.
 */
export function buildOperatorRig(
  faction: FactionId,
  weaponId: WeaponId,
  textures: TextureFactory,
  isInfected = false,
  infectedType?: InfectedType
): OperatorRig {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  root.add(hips);

  const suitMat = isInfected
    ? textures.getCamoFabricMaterial('infected')
    : textures.getCamoFabricMaterial(faction === 'helio' ? 'multicam' : 'ranger_green');
  const gearMat = textures.getMolleWebbingMaterial(isInfected ? '#2b2025' : faction === 'helio' ? '#5e5545' : '#3d4738');
  const armorMat = new THREE.MeshStandardMaterial({
    color: isInfected ? 0x2c1d22 : faction === 'helio' ? 0x6b6150 : 0x454f40,
    roughness: 0.72,
    metalness: 0.14,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: isInfected ? 0x241d22 : faction === 'helio' ? 0x5c5344 : 0x3a4337,
    roughness: 0.84,
    metalness: 0.12,
  });
  const darkNylon = textures.getFabricMaterial(0x1f2226, 0.9, 0.06);
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x3a3228, roughness: 0.88, metalness: 0.06 });
  const visorColor = isInfected
    ? infectedType === 'crawler' ? 0xd97706 : infectedType === 'brute' ? 0xdc2626 : 0xa855f7
    : faction === 'helio' ? 0x1e3a4c : 0x3c2020;
  const visorMat = new THREE.MeshStandardMaterial({
    color: visorColor,
    emissive: new THREE.Color(isInfected ? visorColor : 0x09131a),
    emissiveIntensity: isInfected ? 1.35 : 0.15,
    roughness: 0.08,
    metalness: 0.88,
  });
  const patchMat = new THREE.MeshStandardMaterial({
    color: faction === 'helio' ? 0x7a6d56 : 0x6e322c,
    roughness: 0.85,
  });
  const pmagMat = new THREE.MeshStandardMaterial({ color: 0x262624, roughness: 0.76, metalness: 0.08 });
  const nvgLensMat = new THREE.MeshStandardMaterial({
    color: 0x206854,
    emissive: new THREE.Color(0x0d3629),
    emissiveIntensity: 0.4,
    roughness: 0.05,
    metalness: 0.85,
  });

  // Soft ground contact shadow disc + directional sun cast shadow
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 24),
    textures.getContactShadowMaterial()
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.018;
  root.add(shadowDisc);
  const dirShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.55, 0.72),
    textures.getDirectionalShadowMaterial()
  );
  dirShadow.rotation.x = -Math.PI / 2;
  dirShadow.rotation.z = -0.46;
  dirShadow.position.set(-0.62, 0.016, -0.3);
  root.add(dirShadow);

  // Anatomically contoured legs (LatheGeometry quads + calves + cargo pockets + AirFlex knee pads + coyote boots)
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.125, 0, 0);
    const thigh = new THREE.Mesh(makeLimbLathe(0.098, 0.094, 0.074, 0.48, 16), suitMat);
    thigh.position.y = -0.22;
    const cargoPocket = new THREE.Mesh(makeRoundedBox(0.036, 0.15, 0.11, 0.008), suitMat);
    cargoPocket.position.set(side * 0.088, -0.25, 0.0);
    const knee = new THREE.Mesh(makeRoundedBox(0.102, 0.125, 0.056, 0.022), armorMat);
    knee.position.set(0, -0.44, -0.068);
    const kneeCap = new THREE.Mesh(makeRoundedBox(0.074, 0.072, 0.022, 0.01), darkNylon);
    kneeCap.position.set(0, -0.44, -0.094);
    const shin = new THREE.Mesh(makeLimbLathe(0.078, 0.075, 0.056, 0.44, 16), suitMat);
    shin.position.y = -0.63;
    // Combat lace-up coyote boots with sculpted rubber lug sole, toe bumper & heel counter
    const bootUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.07, 0.15, 14), bootMat);
    bootUpper.position.set(0, -0.81, 0);
    const bootFoot = new THREE.Mesh(makeRoundedBox(0.128, 0.086, 0.255, 0.022), bootMat);
    bootFoot.position.set(0, -0.86, -0.052);
    const sole = new THREE.Mesh(makeRoundedBox(0.135, 0.03, 0.268, 0.006), darkNylon);
    sole.position.set(0, -0.905, -0.052);
    leg.add(thigh, cargoPocket, knee, kneeCap, shin, bootUpper, bootFoot, sole);
    if (side === 1) {
      // Tactical drop-leg holster + strapped Safariland rig
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 16), darkNylon);
      strap.rotation.x = Math.PI / 2;
      strap.position.set(0, -0.2, 0);
      const holster = new THREE.Mesh(makeRoundedBox(0.058, 0.17, 0.1, 0.012), darkNylon);
      holster.position.set(0.098, -0.2, 0.01);
      leg.add(strap, holster);
    }
    return leg;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  hips.add(leftLeg, rightLeg);

  // Pelvis + Ronin Battle Belt with IFAK medkit, dump pouch & tourniquet
  const pelvis = new THREE.Mesh(makeRoundedBox(0.365, 0.17, 0.245, 0.042), suitMat);
  pelvis.position.y = 0.025;
  const belt = new THREE.Mesh(makeRoundedBox(0.4, 0.075, 0.27, 0.016), gearMat);
  belt.position.y = 0.07;
  const ifak = new THREE.Mesh(makeRoundedBox(0.14, 0.11, 0.08, 0.016), gearMat);
  ifak.position.set(0.09, 0.065, 0.155);
  const dumpPouch = new THREE.Mesh(makeRoundedBox(0.14, 0.13, 0.075, 0.018), darkNylon);
  dumpPouch.position.set(-0.1, 0.045, 0.15);
  const tq = new THREE.Mesh(makeRoundedBox(0.042, 0.11, 0.042, 0.008), darkNylon);
  tq.position.set(-0.195, 0.05, 0.04);
  hips.add(pelvis, belt, ifak, dumpPouch, tq);

  // Contoured Torso, Sloped Trapezius Collar & Crye JPC MOLLE Plate Carrier
  const torso = new THREE.Group();
  torso.position.y = 0.09;
  const abdomen = new THREE.Mesh(makeLimbLathe(0.19, 0.172, 0.165, 0.29, 18), suitMat);
  abdomen.scale.set(1.06, 1, 0.74);
  abdomen.position.y = 0.135;
  const chest = new THREE.Mesh(makeRoundedBox(0.42, 0.36, 0.255, 0.048), suitMat);
  chest.position.y = 0.36;
  chest.castShadow = true;
  // Sloped trapezius shoulders connecting seamlessly into the neck collar
  const traps = new THREE.Mesh(makeLimbLathe(0.11, 0.18, 0.21, 0.12, 16), suitMat);
  traps.scale.set(1.18, 1, 0.68);
  traps.position.y = 0.545;

  // Front & Rear MOLLE ceramic armor plates + cummerbund
  const frontPlate = new THREE.Mesh(makeRoundedBox(0.285, 0.315, 0.058, 0.018), gearMat);
  frontPlate.position.set(0, 0.35, -0.136);
  const backPlate = new THREE.Mesh(makeRoundedBox(0.285, 0.315, 0.056, 0.018), gearMat);
  backPlate.position.set(0, 0.35, 0.134);
  const cummerbund = new THREE.Mesh(makeRoundedBox(0.43, 0.145, 0.265, 0.022), gearMat);
  cummerbund.position.set(0, 0.25, 0);

  // Shoulder straps connecting front/rear plate carrier
  for (const sx of [-0.118, 0.118]) {
    const strap = new THREE.Mesh(makeRoundedBox(0.072, 0.038, 0.275, 0.01), armorMat);
    strap.position.set(sx, 0.532, 0);
    torso.add(strap);
  }
  // 3 Curved PMAGs visibly tucked in elastic chest pouches
  for (let m = -1; m <= 1; m++) {
    const pouch = new THREE.Mesh(makeRoundedBox(0.072, 0.12, 0.048, 0.008), gearMat);
    pouch.position.set(m * 0.088, 0.26, -0.17);
    const magTop = new THREE.Mesh(makeRoundedBox(0.054, 0.06, 0.028, 0.004), pmagMat);
    magTop.position.set(m * 0.088, 0.315, -0.17);
    torso.add(pouch, magTop);
  }
  // PTT Radio, whip antenna & chest admin flag patch
  const adminPatch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.052, 0.012), patchMat);
  adminPatch.position.set(0, 0.435, -0.168);
  const radio = new THREE.Mesh(makeRoundedBox(0.058, 0.125, 0.04, 0.008), darkNylon);
  radio.position.set(-0.158, 0.36, -0.128);
  const whipAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.007, 0.34, 8), darkNylon);
  whipAnt.position.set(-0.158, 0.58, -0.124);

  // Realistic Back Panel Assault Pack (rounded Crye zip-on pack, compression straps, IR patch, comms cable & hydration tube)
  const pack = new THREE.Mesh(makeRoundedBox(0.255, 0.295, 0.115, 0.028), gearMat);
  pack.position.set(0, 0.35, 0.188);
  const packTop = new THREE.Mesh(makeRoundedBox(0.235, 0.075, 0.125, 0.02), armorMat);
  packTop.position.set(0, 0.465, 0.192);
  const packStrL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.018), darkNylon);
  packStrL.position.set(-0.076, 0.34, 0.242);
  const packStrR = packStrL.clone();
  packStrR.position.x = 0.076;
  const backPatch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.012), patchMat);
  backPatch.position.set(0, 0.445, 0.26);
  const radioWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0065, 0.42, 8), darkNylon);
  radioWhip.position.set(0.108, 0.63, 0.175);
  const hydroTube = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.09, 0.48, 0.18),
        new THREE.Vector3(0.12, 0.56, 0.08),
        new THREE.Vector3(0.125, 0.54, -0.12),
        new THREE.Vector3(0.10, 0.42, -0.17),
      ]),
      10,
      0.0085,
      6,
      false
    ),
    darkNylon
  );

  torso.add(
    abdomen, chest, traps, frontPlate, backPlate, cummerbund,
    adminPatch, radio, whipAnt, pack, packTop, packStrL, packStrR, backPatch, radioWhip, hydroTube
  );
  hips.add(torso);

  // Sculpted Head + Balaclava Neck Gaiter + High-Cut FAST Helmet + PVS-31 NVGs + Battery Cable + ComTac Headset
  const head = new THREE.Group();
  head.position.set(0, 0.555, 0);
  const neck = new THREE.Mesh(makeLimbLathe(0.08, 0.088, 0.112, 0.17, 16), darkNylon);
  neck.position.y = 0.04;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.112, 20, 16), darkNylon);
  skull.scale.set(0.96, 1.08, 1.06);
  skull.position.y = 0.165;

  const helmetShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmetMat
  );
  helmetShell.scale.set(1.03, 1.02, 1.13);
  helmetShell.position.y = 0.18;
  helmetShell.castShadow = true;

  // Helmet rear battery/counterweight pouch + top IR strobe + cable routing to front mount
  const counterWeight = new THREE.Mesh(makeRoundedBox(0.12, 0.068, 0.052, 0.014), gearMat);
  counterWeight.position.set(0, 0.17, 0.152);
  const strobe = new THREE.Mesh(makeRoundedBox(0.045, 0.022, 0.062, 0.006), darkNylon);
  strobe.position.set(0, 0.322, 0.03);
  const nvgCord = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.02, 0.19, 0.15),
        new THREE.Vector3(0.11, 0.25, 0.08),
        new THREE.Vector3(0.09, 0.28, -0.06),
        new THREE.Vector3(0.02, 0.265, -0.14),
      ]),
      12,
      0.0045,
      6,
      false
    ),
    darkNylon
  );
  // Side ARC accessory rails + padded Peltor ComTac earcups
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(makeRoundedBox(0.018, 0.036, 0.115, 0.005), darkNylon);
    rail.position.set(sx * 0.138, 0.18, 0.015);
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.042, 16), darkNylon);
    ear.rotation.z = Math.PI / 2;
    ear.position.set(sx * 0.14, 0.145, 0.012);
    head.add(rail, ear);
  }
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.125, 6), darkNylon);
  boom.rotation.x = Math.PI / 2.2;
  boom.rotation.z = -0.35;
  boom.position.set(-0.11, 0.118, -0.065);

  const goggles = new THREE.Mesh(
    new THREE.CylinderGeometry(0.119, 0.114, 0.056, 20, 1, true, Math.PI * 0.72, Math.PI * 0.56),
    visorMat
  );
  goggles.position.set(0, 0.165, -0.018);
  const goggleFrame = new THREE.Mesh(
    new THREE.CylinderGeometry(0.121, 0.116, 0.011, 20, 1, true, Math.PI * 0.72, Math.PI * 0.56),
    darkNylon
  );
  goggleFrame.position.set(0, 0.193, -0.018);
  const browRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.141, 0.139, 0.016, 22, 1, true, Math.PI * 0.65, Math.PI * 0.7),
    darkNylon
  );
  browRim.position.set(0, 0.205, -0.02);

  const nvgArm = new THREE.Mesh(makeRoundedBox(0.054, 0.056, 0.062, 0.008), darkNylon);
  nvgArm.position.set(0, 0.26, -0.144);
  for (const nx of [-0.034, 0.034]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.095, 14), darkNylon);
    tube.rotation.x = Math.PI / 3.2;
    tube.position.set(nx, 0.295, -0.155);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.017, 14), nvgLensMat);
    lens.position.set(nx, 0.318, -0.196);
    lens.rotation.x = -Math.PI * 0.18;
    head.add(tube, lens);
  }

  head.add(neck, skull, helmetShell, counterWeight, strobe, nvgCord, boom, goggles, goggleFrame, browRim, nvgArm);
  torso.add(head);

  // Contoured Articulated Arms (LatheGeometry biceps/forearms gripping rifle forward)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.235, 0.445, -0.01);
  const lShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), suitMat);
  if (isInfected) {
    const arm = new THREE.Mesh(makeLimbLathe(0.056, 0.052, 0.04, 0.48, 12), suitMat);
    arm.position.y = -0.23;
    leftArm.add(lShoulder, arm);
    leftArm.rotation.x = -1.25;
  } else {
    const lUpper = new THREE.Mesh(makeLimbLathe(0.062, 0.058, 0.048, 0.27, 12), suitMat);
    lUpper.position.set(0.01, -0.12, -0.055);
    lUpper.rotation.x = 0.62;
    const lElbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), darkNylon);
    lElbow.position.set(0.025, -0.21, -0.12);
    const lForearm = new THREE.Mesh(makeLimbLathe(0.05, 0.048, 0.036, 0.28, 12), suitMat);
    lForearm.position.set(0.14, -0.18, -0.22);
    lForearm.rotation.set(1.38, 0, -0.58);
    const lGlove = new THREE.Mesh(makeRoundedBox(0.072, 0.068, 0.09, 0.012), darkNylon);
    lGlove.position.set(0.24, -0.15, -0.33);
    leftArm.add(lShoulder, lUpper, lElbow, lForearm, lGlove);
  }
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.235, 0.445, -0.01);
  const rShoulder = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), suitMat);
  if (isInfected) {
    const arm = new THREE.Mesh(makeLimbLathe(0.056, 0.052, 0.04, 0.48, 12), suitMat);
    arm.position.y = -0.23;
    rightArm.add(rShoulder, arm);
    rightArm.rotation.x = -1.25;
  } else {
    const rUpper = new THREE.Mesh(makeLimbLathe(0.062, 0.058, 0.048, 0.27, 12), suitMat);
    rUpper.position.set(-0.01, -0.12, -0.055);
    rUpper.rotation.x = 0.62;
    const rElbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), darkNylon);
    rElbow.position.set(-0.015, -0.21, -0.11);
    const rForearm = new THREE.Mesh(makeLimbLathe(0.05, 0.048, 0.036, 0.26, 12), suitMat);
    rForearm.position.set(-0.045, -0.18, -0.185);
    rForearm.rotation.set(1.42, 0, 0.25);
    const rGlove = new THREE.Mesh(makeRoundedBox(0.072, 0.068, 0.09, 0.012), darkNylon);
    rGlove.position.set(-0.068, -0.15, -0.26);
    rightArm.add(rShoulder, rUpper, rElbow, rForearm, rGlove);
  }
  torso.add(rightArm);

  // Rifle mounted cleanly across right shoulder
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.165, 0.31, -0.34);
  let muzzlePoint = new THREE.Object3D();
  if (!isInfected) {
    const wRig = buildWeaponMesh(
      weaponId,
      { optic: 'holo', muzzle: 'standard', barrel: 'standard', underbarrel: 'none', magazine: 'standard' },
      'matte_carbon',
      textures,
      false
    );
    wRig.group.scale.setScalar(1.06);
    weaponMount.add(wRig.group);
    muzzlePoint = wRig.muzzlePoint;
  } else {
    weaponMount.add(muzzlePoint);
  }
  torso.add(weaponMount);

  // Invisible hit-zone raycast boxes
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitboxHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.34), hitMat);
  hitboxHead.position.set(0, 0.17, 0);
  hitboxHead.userData = { hitZone: 'head' };
  head.add(hitboxHead);

  const hitboxUpper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.36), hitMat);
  hitboxUpper.position.set(0, 0.34, 0);
  hitboxUpper.userData = { hitZone: 'upper_torso' };
  torso.add(hitboxUpper);

  const hitboxLower = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.88, 0.36), hitMat);
  hitboxLower.position.set(0, 0.44, 0);
  hitboxLower.userData = { hitZone: 'lower_torso' };
  root.add(hitboxLower);

  if (isInfected && infectedType === 'brute') root.scale.setScalar(1.24);
  else if (isInfected && infectedType === 'crawler') root.scale.set(0.95, 0.62, 1.15);

  return {
    root,
    hips,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    hitboxHead,
    hitboxUpper,
    hitboxLower,
    muzzlePoint,
    visorMat,
    armorMat,
    hitFlashTimer: 0,
  };
}

/**
 * High-detail industrial port dressing props (oil drums, Euro pallets, traffic cones, sandbag walls).
 */
export function buildOilDrum(
  variant: 'red_haz' | 'blue_ind' | 'olive_fuel',
  textures: TextureFactory
): THREE.Group {
  const g = new THREE.Group();
  const mat = textures.getBarrelMaterial(variant);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.45, metalness: 0.78 });
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 20), mat);
  cyl.position.y = 0.44;
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  g.add(cyl);
  for (const ry of [0.02, 0.29, 0.59, 0.86]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.292, 0.014, 8, 20), rimMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = ry;
    g.add(hoop);
  }
  const bung = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 10), rimMat);
  bung.position.set(0.14, 0.885, 0.08);
  const ao = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), textures.getContactShadowMaterial());
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.018;
  g.add(bung, ao);
  return g;
}

export function buildEuroPallet(textures: TextureFactory): THREE.Group {
  const g = new THREE.Group();
  const wood = textures.getSurfaceMaterial('wood');
  for (let i = -2; i <= 2; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.026, 0.14), wood);
    plank.position.set(0, 0.13, i * 0.165);
    plank.castShadow = true;
    plank.receiveShadow = true;
    g.add(plank);
  }
  for (const bx of [-0.5, 0, 0.5]) {
    for (const bz of [-0.32, 0, 0.32]) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.12), wood);
      blk.position.set(bx, 0.06, bz);
      g.add(blk);
    }
  }
  for (const bz of [-0.32, 0, 0.32]) {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.024, 0.12), wood);
    runner.position.set(0, 0.012, bz);
    g.add(runner);
  }
  return g;
}

export function buildTrafficCone(): THREE.Group {
  const g = new THREE.Group();
  const orange = new THREE.MeshStandardMaterial({ color: 0xd9561a, roughness: 0.52, metalness: 0.06 });
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.04, 0.38),
    new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.85 })
  );
  base.position.y = 0.02;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.68, 16), orange);
  cone.position.y = 0.36;
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.088, 0.11, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xe6e8ec, roughness: 0.3, metalness: 0.2 })
  );
  collar.position.y = 0.44;
  g.add(base, cone, collar);
  return g;
}

export function buildSandbagWall(length: number, textures: TextureFactory): THREE.Group {
  const g = new THREE.Group();
  const bagMat = textures.getFabricMaterial(0x7c7058, 0.94, 0.02);
  const bagGeo = makeRoundedBox(0.56, 0.18, 0.32, 0.065);
  const cols = Math.max(2, Math.round(length / 0.52));
  for (let row = 0; row < 4; row++) {
    const offset = (row % 2) * 0.24;
    for (let c = 0; c < cols; c++) {
      const bx = -length * 0.5 + 0.28 + c * 0.52 + offset * 0.6;
      if (bx > length * 0.5 - 0.1) continue;
      const bag = new THREE.Mesh(bagGeo, bagMat);
      bag.position.set(bx, 0.09 + row * 0.165, ((row + c) % 2 === 0 ? 1 : -1) * 0.018);
      bag.rotation.y = (((row * 7 + c * 13) % 11) - 5) * 0.018;
      bag.castShadow = true;
      bag.receiveShadow = true;
      g.add(bag);
    }
  }
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(length + 0.5, 0.9), textures.getContactShadowMaterial());
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.018;
  g.add(ao);
  return g;
}

/**
 * Additional ultra-detailed industrial harbor prop builders (bollards, cable reels, IBC totes, shipping cartons).
 */
export function buildBollard(): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.72, metalness: 0.45 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xbe8b28, roughness: 0.48, metalness: 0.28 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.09, 14), baseMat);
  base.position.y = 0.045;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.95, 14), yellowMat);
  post.position.y = 0.52;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), baseMat);
  cap.position.y = 0.995;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.093, 0.093, 0.09, 14),
    new THREE.MeshStandardMaterial({ color: 0xd9dfe6, roughness: 0.3, metalness: 0.25 })
  );
  band.position.y = 0.84;
  g.add(base, post, cap, band);
  return g;
}

export function buildCableReel(textures: TextureFactory): THREE.Group {
  const g = new THREE.Group();
  const wood = textures.getSurfaceMaterial('wood');
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x1a1e23, roughness: 0.78, metalness: 0.42 });
  for (const fx of [-0.34, 0.34]) {
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.075, 22), wood);
    flange.rotation.z = Math.PI / 2;
    flange.position.set(fx, 0.58, 0);
    flange.castShadow = true;
    g.add(flange);
  }
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.62, 20), cableMat);
  core.rotation.z = Math.PI / 2;
  core.position.set(0, 0.58, 0);
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), textures.getContactShadowMaterial());
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.017;
  g.add(core, ao);
  return g;
}

export function buildIbcTote(textures: TextureFactory): THREE.Group {
  const g = new THREE.Group();
  const pallet = buildEuroPallet(textures);
  g.add(pallet);
  const tankMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9dce0,
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.6,
    transparent: true,
    opacity: 0.88,
  });
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x8b95a0, roughness: 0.34, metalness: 0.88 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.65, metalness: 0.15 });
  const tank = new THREE.Mesh(makeRoundedBox(0.96, 0.96, 1.12, 0.06), tankMat);
  tank.position.set(0, 0.63, 0);
  g.add(tank);
  for (const ry of [0.22, 0.54, 0.86, 1.1]) {
    for (const sx of [-0.495, 0.495]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 1.14), cageMat);
      bar.position.set(sx, ry, 0);
      g.add(bar);
    }
    for (const sz of [-0.57, 0.57]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.025, 0.025), cageMat);
      bar.position.set(0, ry, sz);
      g.add(bar);
    }
  }
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 12), capMat);
  lid.position.set(0, 1.12, 0);
  const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10), capMat);
  valve.rotation.x = Math.PI / 2;
  valve.position.set(0, 0.24, 0.61);
  g.add(lid, valve);
  return g;
}

export function buildShippingCarton(): THREE.Group {
  const g = new THREE.Group();
  const cardMat = new THREE.MeshStandardMaterial({ color: 0x8f7656, roughness: 0.94, metalness: 0.02 });
  const tapeMat = new THREE.MeshStandardMaterial({ color: 0xb69c72, roughness: 0.65, metalness: 0.04 });
  const box = new THREE.Mesh(makeRoundedBox(0.58, 0.42, 0.46, 0.01), cardMat);
  box.position.y = 0.21;
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.59, 0.012, 0.075), tapeMat);
  tape.position.y = 0.421;
  g.add(box, tape);
  return g;
}

export function buildDestructibleProp(
  kind: DestructibleKind,
  w: number,
  h: number,
  d: number,
  textures: TextureFactory
): THREE.Group {
  const g = new THREE.Group();
  const steelMat = textures.getGirderSteelMaterial();

  if (kind === 'glass') {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), textures.getSurfaceMaterial('glass'));
    pane.position.y = h * 0.5;
    g.add(pane);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.1, d + 0.1), steelMat);
    frameTop.position.y = h;
    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.12, d + 0.1), steelMat);
    frameBot.position.y = 0.06;
    g.add(frameTop, frameBot);
    const span = Math.max(w, d);
    const mullionCount = Math.max(2, Math.floor(span / 1.4));
    for (let i = 0; i <= mullionCount; i++) {
      const f = i / mullionCount - 0.5;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), steelMat);
      if (d > w) m.position.set(0, h * 0.5, f * d);
      else m.position.set(f * w, h * 0.5, 0);
      g.add(m);
    }
  } else if (kind === 'crate') {
    const body = new THREE.Mesh(makeRoundedBox(w, h, d, 0.025), textures.getSurfaceMaterial('wood'));
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    for (const by of [0.16, 0.84]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.075, d + 0.03), steelMat);
      band.position.y = h * by;
      g.add(band);
    }
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.5, d + 0.5), textures.getContactShadowMaterial());
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = 0.018;
    g.add(skirt);
  } else if (kind === 'barrier') {
    // True sloped concrete Jersey barrier with forklift lifting slots & orange chevron tabs
    const hw = d * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(hw, h * 0.25);
    shape.lineTo(hw * 0.44, h);
    shape.lineTo(-hw * 0.44, h);
    shape.lineTo(-hw, h * 0.25);
    shape.closePath();
    const ext = new THREE.ExtrudeGeometry(shape, {
      depth: w,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.024,
      bevelSegments: 2,
    });
    ext.center();
    ext.rotateY(Math.PI / 2);
    const body = new THREE.Mesh(ext, textures.getSurfaceMaterial('concrete'));
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xc95a1e, roughness: 0.45, metalness: 0.15 });
    for (const mx of [-w * 0.34, w * 0.34]) {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, d * 0.49), orangeMat);
      tab.position.set(mx, h * 0.85, 0);
      g.add(tab);
    }
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.6, d + 0.65), textures.getContactShadowMaterial());
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = 0.018;
    g.add(body, skirt);
  } else {
    // Pressurized industrial tank/conduit
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.42, w * 0.46, h * 0.88, 20),
      textures.getSurfaceMaterial('conduit')
    );
    cyl.position.y = h * 0.48;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(w * 0.42, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
      steelMat
    );
    dome.position.y = h * 0.92;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.58, w * 0.62, 0.16, 18), steelMat);
    foot.position.y = 0.08;
    for (const ry of [0.32, 0.68]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(w * 0.45, 0.036, 8, 20), steelMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = h * ry;
      g.add(collar);
    }
    const skirt = new THREE.Mesh(new THREE.CircleGeometry(w * 0.88, 18), textures.getContactShadowMaterial());
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = 0.018;
    g.add(cyl, dome, foot, skirt);
  }
  return g;
}

export function buildAutoTurret(faction: FactionId, textures: TextureFactory): TurretRig {
  const root = new THREE.Group();
  const metal = textures.getGirderSteelMaterial();
  const accentColor = faction === 'helio' ? 0xf59e0b : 0xef4444;
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: new THREE.Color(accentColor),
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.7,
  });

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, 0.96, 12), metal);
    leg.position.set(Math.cos(ang) * 0.32, 0.42, Math.sin(ang) * 0.32);
    leg.rotation.z = Math.cos(ang) * 0.42;
    leg.rotation.x = -Math.sin(ang) * 0.42;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.04, 12), metal);
    pad.position.set(Math.cos(ang) * 0.5, 0.02, Math.sin(ang) * 0.5);
    root.add(leg, pad);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.24, 16), metal);
  hub.position.y = 0.86;
  root.add(hub);

  const head = new THREE.Group();
  head.position.y = 1.1;
  const housing = new THREE.Mesh(makeRoundedBox(0.38, 0.26, 0.52, 0.024), metal);
  const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.05), accentMat);
  sensor.position.set(0, 0.06, -0.26);
  const barrel = new THREE.Group();
  for (const bx of [-0.075, 0.075]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.62, 12), metal);
    b.rotation.x = Math.PI / 2;
    b.position.set(bx, -0.02, -0.48);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.26, 12), metal);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(bx, -0.02, -0.34);
    barrel.add(b, shroud);
  }

  const laserGeo = new THREE.CylinderGeometry(0.005, 0.005, 18, 6);
  laserGeo.rotateX(Math.PI / 2);
  laserGeo.translate(0, 0, -9);
  const laser = new THREE.Mesh(
    laserGeo,
    new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.35, depthWrite: false })
  );
  laser.position.set(0, 0.06, -0.27);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, -0.02, -0.8);

  head.add(housing, sensor, barrel, laser, muzzlePoint);
  root.add(head);

  return { root, head, barrel, laser, muzzlePoint };
}

export function buildReconDrone(faction: FactionId): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x262c34,
    roughness: 0.38,
    metalness: 0.78,
    clearcoat: 0.22,
  });
  const glowColor = faction === 'helio' ? 0x22d3ee : 0xef4444;
  const glowMat = new THREE.MeshBasicMaterial({ color: glowColor });
  const hull = new THREE.Mesh(makeRoundedBox(1.15, 0.26, 2.2, 0.04), bodyMat);
  const wings = new THREE.Mesh(makeRoundedBox(3.8, 0.09, 0.62, 0.02), bodyMat);
  wings.position.z = -0.08;
  const tail = new THREE.Mesh(makeRoundedBox(1.35, 0.08, 0.32, 0.015), bodyMat);
  tail.position.z = 0.96;
  const finL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.32), bodyMat);
  finL.position.set(-0.62, 0.18, 0.96);
  const finR = finL.clone();
  finR.position.x = 0.62;
  const gimbal = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), glowMat);
  gimbal.position.set(0, -0.18, -0.35);
  g.add(hull, wings, tail, finL, finR, gimbal);
  return g;
}

export function buildDomFlagBeacon(label: 'A' | 'B' | 'C', radius: number): {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  const basePlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.68, 0.14, 18),
    new THREE.MeshStandardMaterial({ color: 0x2b323b, roughness: 0.52, metalness: 0.72 })
  );
  basePlate.position.y = 0.07;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.085, 3.8, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.4, metalness: 0.8 })
  );
  pole.position.y = 1.9;
  group.add(basePlate, pole);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.16, radius, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  group.add(ring);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.12,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.85, 8.5, 16, 1, true), beamMat);
  beam.position.y = 4.25;
  group.add(beam);

  const top = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), ringMat);
  top.position.y = 4.05;
  top.name = `FlagMarker_${label}`;
  group.add(top);

  return { group, ringMat, beamMat };
}
