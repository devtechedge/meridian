import * as THREE from 'three';
import { WEAPONS } from '../data/weapons';
import {
  AttachmentSelection,
  CamoId,
  DestructibleKind,
  FactionId,
  InfectedType,
  WeaponId,
} from '../types';
import { TextureFactory } from './TextureFactory';

export interface WeaponMeshRig {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  ejectPoint: THREE.Object3D;
  boltGroup: THREE.Group;
  magazineGroup: THREE.Group;
  laserBeam: THREE.Mesh | null;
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
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
}

export interface TurretRig {
  root: THREE.Group;
  head: THREE.Group;
  barrel: THREE.Group;
  laser: THREE.Mesh;
  muzzlePoint: THREE.Object3D;
}

/**
 * Detailed multi-part procedural weapon reflecting live Gunsmith attachments & camo.
 * Weapon faces forward along -Z so it naturally aligns with Three.js camera forward.
 */
export function buildWeaponMesh(
  weaponId: WeaponId,
  attachments: AttachmentSelection,
  camoId: CamoId,
  textures: TextureFactory,
  forViewmodel = false
): WeaponMeshRig {
  const def = WEAPONS[weaponId];
  const group = new THREE.Group();
  const camoMat = textures.getCamoMaterial(camoId);
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x1b2027,
    roughness: 0.36,
    metalness: 0.78,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x15181c,
    roughness: 0.85,
    metalness: 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.accentColor),
    roughness: 0.32,
    metalness: 0.65,
  });
  const glassLens = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.45,
    roughness: 0.08,
    metalness: 0.3,
    depthWrite: false,
  });

  const isPistol = def.weaponClass === 'PISTOL';
  const isSMG = def.weaponClass === 'SMG';
  const isSG = def.weaponClass === 'SG';
  const isLMG = def.weaponClass === 'LMG';
  const isSR = def.weaponClass === 'SR';

  // Primary receiver body (multi-tier upper + lower for sleek tactical silhouette)
  const recW = isPistol ? 0.032 : isLMG ? 0.072 : 0.048;
  const recH = isPistol ? 0.044 : isLMG ? 0.082 : 0.064;
  const recL = isPistol ? 0.19 : isSMG ? 0.28 : isSR ? 0.42 : isLMG ? 0.45 : 0.35;

  const lowerRec = new THREE.Mesh(
    new THREE.BoxGeometry(recW * 0.94, recH * 0.52, recL * 0.92),
    darkMetal
  );
  lowerRec.position.set(0, -recH * 0.2, 0.015);
  lowerRec.castShadow = !forViewmodel;
  group.add(lowerRec);

  const receiver = new THREE.Mesh(
    new THREE.BoxGeometry(recW, recH * 0.56, recL),
    camoMat
  );
  receiver.position.set(0, recH * 0.22, 0);
  receiver.castShadow = !forViewmodel;
  group.add(receiver);

  // Beveled top bridge + picatinny rail
  const upperBridge = new THREE.Mesh(
    new THREE.BoxGeometry(recW * 0.72, 0.012, recL * 0.96),
    camoMat
  );
  upperBridge.position.set(0, recH * 0.52, -0.005);
  group.add(upperBridge);

  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(recW * 0.48, 0.01, recL * 0.94),
    darkMetal
  );
  rail.position.set(0, recH * 0.62, -0.01);
  group.add(rail);

  // Brass deflector / ejection port detail
  const port = new THREE.Mesh(
    new THREE.BoxGeometry(0.008, recH * 0.26, 0.08),
    gripMat
  );
  port.position.set(recW * 0.5 + 0.001, recH * 0.2, -0.015);
  group.add(port);

  // Accent tactical trim strip
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(recW + 0.003, 0.009, recL * 0.44), accentMat);
  stripe.position.set(0, recH * 0.04, 0.02);
  group.add(stripe);

  // Stock (non-pistol) with buffer tube & ergonomic cheek rest
  if (!isPistol) {
    const stockLen = isSMG ? 0.16 : isSR ? 0.25 : 0.21;
    const bufferTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, stockLen * 0.85, 8),
      darkMetal
    );
    bufferTube.rotation.x = Math.PI / 2;
    bufferTube.position.set(0, 0.005, recL * 0.5 + stockLen * 0.35);
    group.add(bufferTube);

    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.72, 0.042, stockLen * 0.76),
      camoMat
    );
    stock.position.set(0, 0.008, recL * 0.5 + stockLen * 0.62);
    group.add(stock);

    const strut = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.5, 0.018, stockLen * 0.55),
      darkMetal
    );
    strut.position.set(0, -0.032, recL * 0.5 + stockLen * 0.6);
    strut.rotation.x = -0.25;
    group.add(strut);

    const butt = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.8, 0.105, 0.022), gripMat);
    butt.position.set(0, -0.026, recL * 0.5 + stockLen * 0.96);
    group.add(butt);
  }

  // Ergonomic pistol grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.62, 0.115, 0.038), gripMat);
  grip.position.set(0, -recH * 0.5 - 0.042, isPistol ? 0.055 : 0.095);
  grip.rotation.x = 0.32;
  group.add(grip);

  // Trigger guard + trigger blade
  const tguard = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.38, 0.01, 0.058), darkMetal);
  tguard.position.set(0, -recH * 0.5 - 0.024, isPistol ? 0.015 : 0.045);
  group.add(tguard);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.024, 0.009), accentMat);
  trigger.position.set(0, -recH * 0.5 - 0.01, isPistol ? 0.02 : 0.052);
  trigger.rotation.x = 0.28;
  group.add(trigger);

  // Ventilated M-LOK Handguard / Shroud
  const hgLen = isPistol ? 0 : isSMG ? 0.14 : isSR ? 0.25 : isSG ? 0.26 : 0.24;
  if (hgLen > 0) {
    const handguard = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.9, recH * 0.72, hgLen),
      darkMetal
    );
    handguard.position.set(0, 0.006, -(recL * 0.5 + hgLen * 0.45));
    group.add(handguard);

    const hgRail = new THREE.Mesh(
      new THREE.BoxGeometry(recW * 0.46, 0.01, hgLen * 0.96),
      camoMat
    );
    hgRail.position.set(0, recH * 0.42, -(recL * 0.5 + hgLen * 0.45));
    group.add(hgRail);

    // Side ventilation ribs
    for (let s = -1; s <= 1; s += 2) {
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(0.005, 0.014, hgLen * 0.78),
        accentMat
      );
      rib.position.set(s * (recW * 0.46 + 0.002), 0.006, -(recL * 0.5 + hgLen * 0.45));
      group.add(rib);
    }
  }

  // Barrel (scales dynamically with barrel attachment!)
  const barrelBaseLen = isPistol ? 0.09 : isSMG ? 0.16 : isSG ? 0.34 : isSR ? 0.46 : isLMG ? 0.34 : 0.26;
  const barrelMult =
    attachments.barrel === 'cqb' ? 0.72 : attachments.barrel === 'extended' ? 1.38 : 1.0;
  const barrelLen = barrelBaseLen * barrelMult;
  const barrelStart = -(recL * 0.5 + hgLen * 0.72);
  const barrelRadius = isSG ? 0.018 : isSR ? 0.015 : isPistol ? 0.011 : 0.013;

  const barrelMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius * 1.1, barrelLen, 10),
    darkMetal
  );
  barrelMesh.rotation.x = Math.PI / 2;
  barrelMesh.position.set(0, 0.012, barrelStart - barrelLen * 0.5);
  group.add(barrelMesh);

  if (isSG) {
    // Under-barrel pump tube
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, barrelLen * 0.85, 8),
      darkMetal
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, -0.02, barrelStart - barrelLen * 0.42);
    group.add(tube);
  }

  let muzzleZ = barrelStart - barrelLen;

  // Muzzle attachment geometry
  if (attachments.muzzle === 'suppressor') {
    const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 12), gripMat);
    sup.rotation.x = Math.PI / 2;
    sup.position.set(0, 0.012, muzzleZ - 0.075);
    group.add(sup);
    muzzleZ -= 0.155;
  } else if (attachments.muzzle === 'compensator') {
    const comp = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, 0.068), darkMetal);
    comp.position.set(0, 0.012, muzzleZ - 0.03);
    group.add(comp);
    muzzleZ -= 0.065;
  } else if (attachments.muzzle === 'muzzle_brake') {
    const brake = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.028, 0.055), accentMat);
    brake.position.set(0, 0.012, muzzleZ - 0.024);
    group.add(brake);
    muzzleZ -= 0.05;
  } else {
    const fh = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.035, 8), darkMetal);
    fh.rotation.x = Math.PI / 2;
    fh.position.set(0, 0.012, muzzleZ - 0.015);
    group.add(fh);
    muzzleZ -= 0.032;
  }

  // Moving bolt / charging handle group
  const boltGroup = new THREE.Group();
  const bolt = new THREE.Mesh(new THREE.BoxGeometry(recW + 0.012, 0.018, 0.065), darkMetal);
  bolt.position.set(0.014, 0.018, -0.02);
  boltGroup.add(bolt);
  if (def.isBoltAction) {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.052, 8), accentMat);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(recW * 0.5 + 0.026, 0.018, 0.06);
    boltGroup.add(handle);
  }
  group.add(boltGroup);

  // Magazine group (scales with Extended Mag!)
  const magazineGroup = new THREE.Group();
  if (!isPistol) {
    const isExt = attachments.magazine === 'extended';
    if (isLMG) {
      const boxMag = new THREE.Mesh(
        new THREE.BoxGeometry(isExt ? 0.145 : 0.11, isExt ? 0.15 : 0.125, 0.115),
        darkMetal
      );
      boxMag.position.set(0, -recH * 0.5 - 0.065, -0.05);
      magazineGroup.add(boxMag);
    } else if (!isSG) {
      const magH = isExt ? 0.21 : isSMG ? 0.165 : isSR ? 0.11 : 0.155;
      const magMat = attachments.magazine === 'fast_pull' ? accentMat : darkMetal;
      const mag = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.62, magH, 0.058), magMat);
      mag.position.set(0, -recH * 0.5 - magH * 0.42, -0.06);
      mag.rotation.x = isSMG ? -0.08 : -0.18;
      magazineGroup.add(mag);
      if (attachments.magazine === 'hv_armor') {
        const hvBand = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.66, 0.016, 0.062), accentMat);
        hvBand.position.set(0, -recH * 0.5 - magH * 0.72, -0.045);
        magazineGroup.add(hvBand);
      }
    }
  }
  group.add(magazineGroup);

  // Underbarrel attachment
  let laserBeam: THREE.Mesh | null = null;
  if (attachments.underbarrel === 'vertical' && !isPistol) {
    const vgrip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.11, 8), gripMat);
    vgrip.position.set(0, -recH * 0.5 - 0.045, -(recL * 0.5 + hgLen * 0.48));
    group.add(vgrip);
  } else if (attachments.underbarrel === 'angled' && !isPistol) {
    const agrip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.048, 0.095), gripMat);
    agrip.position.set(0, -recH * 0.5 - 0.018, -(recL * 0.5 + hgLen * 0.48));
    agrip.rotation.x = 0.35;
    group.add(agrip);
  } else if (attachments.underbarrel === 'laser') {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.075), darkMetal);
    pod.position.set(recW * 0.5 + 0.014, 0.01, barrelStart + 0.04);
    group.add(pod);
    const beamGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 22, 6);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, -11);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    laserBeam = new THREE.Mesh(beamGeo, beamMat);
    laserBeam.position.set(recW * 0.5 + 0.014, 0.01, barrelStart);
    group.add(laserBeam);
  }

  // Optic attachment
  const opticY = recH * 0.5 + 0.014;
  let opticAnchor = new THREE.Vector3(0, opticY + 0.026, 0.01);

  if (attachments.optic === 'iron') {
    const rear = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.016), darkMetal);
    rear.position.set(0, opticY + 0.01, 0.08);
    group.add(rear);
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.026, 0.012), accentMat);
    front.position.set(0, opticY + 0.011, barrelStart - barrelLen * 0.25);
    group.add(front);
    opticAnchor = new THREE.Vector3(0, opticY + 0.02, 0.08);
  } else if (attachments.optic === 'red_dot') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.055), darkMetal);
    base.position.set(0, opticY + 0.008, 0.01);
    group.add(base);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.028, 0.01), darkMetal);
    frame.position.set(0, opticY + 0.028, 0.01);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.026, 0.022), glassLens);
    lens.position.set(0, opticY + 0.028, 0.004);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.0022, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    dot.position.set(0, opticY + 0.028, 0.005);
    group.add(frame, lens, dot);
    opticAnchor = new THREE.Vector3(0, opticY + 0.028, 0.01);
  } else if (attachments.optic === 'holo') {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.042, 0.072), darkMetal);
    hood.position.set(0, opticY + 0.022, 0.0);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.03), glassLens);
    glass.position.set(0, opticY + 0.028, 0.037);
    const dot = new THREE.Mesh(
      new THREE.RingGeometry(0.003, 0.0046, 12),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide })
    );
    dot.position.set(0, opticY + 0.028, 0.038);
    group.add(hood, glass, dot);
    opticAnchor = new THREE.Vector3(0, opticY + 0.028, 0.02);
  } else if (attachments.optic === 'acog' || attachments.optic === 'sniper_var') {
    const isSnip = attachments.optic === 'sniper_var';
    const scopeLen = isSnip ? 0.25 : 0.14;
    const scopeRad = isSnip ? 0.026 : 0.022;
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.09), darkMetal);
    mount.position.set(0, opticY + 0.012, 0.0);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(scopeRad, scopeRad * 0.9, scopeLen, 14),
      darkMetal
    );
    body.rotation.x = Math.PI / 2;
    body.position.set(0, opticY + 0.042, -0.01);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(scopeRad * 0.85, 14), glassLens);
    lens.position.set(0, opticY + 0.042, -0.01 - scopeLen * 0.5 - 0.002);
    lens.rotation.y = Math.PI;
    const bell = new THREE.Mesh(
      new THREE.CylinderGeometry(scopeRad * 1.18, scopeRad, 0.045, 14),
      darkMetal
    );
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, opticY + 0.042, -0.01 - scopeLen * 0.5 + 0.02);
    group.add(mount, body, lens, bell);
    opticAnchor = new THREE.Vector3(0, opticY + 0.042, 0.0);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.012, muzzleZ - 0.02);
  group.add(muzzlePoint);

  const ejectPoint = new THREE.Object3D();
  ejectPoint.position.set(recW * 0.5 + 0.02, 0.02, 0.0);
  group.add(ejectPoint);

  return { group, muzzlePoint, ejectPoint, boltGroup, magazineGroup, laserBeam, opticAnchor };
}

export function buildViewmodelRig(
  weaponId: WeaponId,
  attachments: AttachmentSelection,
  camoId: CamoId,
  textures: TextureFactory,
  faction: FactionId
): ViewmodelRig {
  const root = new THREE.Group();
  const swayPivot = new THREE.Group();
  const weaponPivot = new THREE.Group();

  const sleeveColor = faction === 'helio' ? 0x3b4754 : 0x3b463d;
  const cuffColor = faction === 'helio' ? 0x222a33 : 0x242923;
  const gloveColor = 0x161a1f;
  const sleeveMat = new THREE.MeshStandardMaterial({ color: sleeveColor, roughness: 0.78, metalness: 0.12 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: cuffColor, roughness: 0.52, metalness: 0.3 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: gloveColor, roughness: 0.85, metalness: 0.15 });
  const watchMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: new THREE.Color(0x0ea5b7),
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });

  // Left arm reaching cleanly to handguard
  const leftArmMesh = new THREE.Group();
  const lFore = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.06, 0.32), sleeveMat);
  lFore.position.set(0, 0, 0.15);
  const lCuff = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.064, 0.05), cuffMat);
  lCuff.position.set(0, 0, 0.005);
  const lWatch = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, 0.026), watchMat);
  lWatch.position.set(0.015, 0.034, 0.035);
  const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.052, 0.082), gloveMat);
  lHand.position.set(0, 0.004, -0.045);
  leftArmMesh.add(lFore, lCuff, lWatch, lHand);
  leftArmMesh.position.set(-0.075, -0.078, -0.17);
  leftArmMesh.rotation.set(0.2, -0.34, 0.08);

  // Right arm holding grip
  const rightArmMesh = new THREE.Group();
  const rFore = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.064, 0.3), sleeveMat);
  rFore.position.set(0, 0, 0.16);
  const rCuff = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.068, 0.05), cuffMat);
  rCuff.position.set(0, 0, 0.03);
  const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.058, 0.08), gloveMat);
  rHand.position.set(0, 0, -0.005);
  rightArmMesh.add(rFore, rCuff, rHand);
  rightArmMesh.position.set(0.038, -0.09, 0.12);
  rightArmMesh.rotation.set(0.08, 0.1, 0);

  const weaponRig = buildWeaponMesh(weaponId, attachments, camoId, textures, true);

  // Muzzle flash sprite
  const flashGeo = new THREE.ConeGeometry(0.055, 0.2, 7);
  flashGeo.rotateX(-Math.PI / 2);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.visible = false;
  muzzleFlash.position.copy(weaponRig.muzzlePoint.position);

  const muzzleLight = new THREE.PointLight(0xffb454, 0, 6, 2);
  muzzleLight.position.copy(weaponRig.muzzlePoint.position);

  weaponPivot.add(weaponRig.group, leftArmMesh, rightArmMesh, muzzleFlash, muzzleLight);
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
    muzzleLight,
  };
}

/**
 * Articulated multi-part 3D operator avatar with distinct faction palettes & hitbox meshes.
 * Bottom center pivot at y = 0.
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
  hips.position.y = 0.9;
  root.add(hips);

  // Grounded military tactical palettes (distinct silhouettes without blown-out white)
  let armorHex = faction === 'helio' ? 0x5c6b7a : 0x455246;
  let undersuitHex = faction === 'helio' ? 0x1e252e : 0x202421;
  let visorHex = faction === 'helio' ? 0x22d3ee : 0xef4444;
  let trimHex = faction === 'helio' ? 0x2e3744 : 0x6b5a3c;
  let accentHex = faction === 'helio' ? 0xf59e0b : 0xb91c1c;

  if (isInfected) {
    undersuitHex = 0x18131a;
    armorHex = infectedType === 'brute' ? 0x3b2a2a : infectedType === 'crawler' ? 0x2a1f16 : 0x2c2030;
    visorHex = infectedType === 'crawler' ? 0xf59e0b : infectedType === 'brute' ? 0xef4444 : 0xe879f9;
    trimHex = visorHex;
    accentHex = visorHex;
  }

  const armorMat = new THREE.MeshStandardMaterial({
    color: armorHex,
    roughness: 0.56,
    metalness: 0.28,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: undersuitHex,
    roughness: 0.86,
    metalness: 0.1,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimHex,
    roughness: 0.45,
    metalness: 0.5,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.22,
    roughness: 0.4,
    metalness: 0.45,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: visorHex,
    emissive: new THREE.Color(visorHex),
    emissiveIntensity: isInfected ? 1.8 : 1.05,
    roughness: 0.15,
    metalness: 0.35,
  });

  // Contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 16),
    textures.getContactShadowMaterial()
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Legs with knee pads & heavy combat boots
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.135, 0, 0);
  const lThigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.17), suitMat);
  lThigh.position.y = -0.21;
  const lHolster = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.1), trimMat);
  lHolster.position.set(-0.095, -0.22, 0);
  const lKnee = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), trimMat);
  lKnee.position.set(0, -0.43, -0.085);
  const lShin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.4, 0.15), armorMat);
  lShin.position.y = -0.62;
  const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.26), trimMat);
  lBoot.position.set(0, -0.84, -0.045);
  leftLeg.add(lThigh, lHolster, lKnee, lShin, lBoot);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.135, 0, 0);
  const rThigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.17), suitMat);
  rThigh.position.y = -0.21;
  const rKnee = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), trimMat);
  rKnee.position.set(0, -0.43, -0.085);
  const rShin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.4, 0.15), armorMat);
  rShin.position.y = -0.62;
  const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.12, 0.26), trimMat);
  rBoot.position.set(0, -0.84, -0.045);
  rightLeg.add(rThigh, rKnee, rShin, rBoot);
  hips.add(leftLeg, rightLeg);

  // Tactical belt + pouches
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.26), trimMat);
  belt.position.y = 0.04;
  hips.add(belt);

  // Torso & tactical plate carrier
  const torso = new THREE.Group();
  torso.position.y = 0.08;
  const abdomen = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.22), suitMat);
  abdomen.position.y = 0.12;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.34, 0.27), armorMat);
  chest.position.y = 0.36;
  chest.castShadow = true;
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.3), trimMat);
  plate.position.set(0, 0.35, -0.01);
  // Front mag pouches + shoulder straps
  const pouchBar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.05), suitMat);
  pouchBar.position.set(0, 0.24, -0.17);
  const shoulderPatchL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.18), accentMat);
  shoulderPatchL.position.set(-0.15, 0.535, 0);
  const shoulderPatchR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.18), accentMat);
  shoulderPatchR.position.set(0.15, 0.535, 0);
  // Backpack radio unit + comms antenna
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.14), trimMat);
  pack.position.set(0, 0.36, 0.18);
  const packCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.16), armorMat);
  packCap.position.set(0, 0.46, 0.19);
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 0.03), visorMat);
  beacon.position.set(0, 0.46, 0.272);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.34, 6), suitMat);
  antenna.position.set(0.11, 0.62, 0.18);
  torso.add(abdomen, chest, plate, pouchBar, shoulderPatchL, shoulderPatchR, pack, packCap, beacon, antenna);
  hips.add(torso);

  // Head & ballistic helmet with NVG mount + comms headset
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.1, 8), suitMat);
  neck.position.y = 0.03;
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.23), suitMat);
  skull.position.y = 0.15;
  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.29), armorMat);
  helmet.position.y = 0.22;
  helmet.castShadow = true;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.062, 0.04), visorMat);
  visor.position.set(0, 0.155, -0.118);
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.042, 0.3), trimMat);
  brow.position.set(0, 0.26, -0.005);
  const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.04), trimMat);
  nvgMount.position.set(0, 0.24, -0.155);
  const earL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.1), trimMat);
  earL.position.set(-0.135, 0.15, 0);
  const earR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.1), trimMat);
  earR.position.set(0.135, 0.15, 0);
  head.add(neck, skull, helmet, visor, brow, nvgMount, earL, earR);
  torso.add(head);

  // Arms bent cleanly forward around the rifle (use X pitch toward -Z, slight Y yaw inward)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 0.44, -0.02);
  const lPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.13, 0.18), armorMat);
  const lUpper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.11), suitMat);
  lUpper.position.set(0, -0.12, -0.06);
  lUpper.rotation.x = 0.65;
  const lForearm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.1), armorMat);
  lForearm.position.set(0.14, -0.18, -0.22);
  lForearm.rotation.set(1.38, 0, -0.55);
  const lGlove = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.11), trimMat);
  lGlove.position.set(0.24, -0.15, -0.34);
  if (isInfected) {
    leftArm.add(lPauldron, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 0.11), suitMat));
    leftArm.children[1].position.y = -0.22;
    leftArm.rotation.x = -1.25;
  } else {
    leftArm.add(lPauldron, lUpper, lForearm, lGlove);
  }
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 0.44, -0.02);
  const rPauldron = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.13, 0.18), armorMat);
  const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.11), suitMat);
  rUpper.position.set(0, -0.12, -0.06);
  rUpper.rotation.x = 0.65;
  const rForearm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.25, 0.1), armorMat);
  rForearm.position.set(-0.04, -0.18, -0.18);
  rForearm.rotation.set(1.42, 0, 0.25);
  const rGlove = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.11), trimMat);
  rGlove.position.set(-0.07, -0.15, -0.26);
  if (isInfected) {
    rightArm.add(rPauldron, new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.46, 0.11), suitMat));
    rightArm.children[1].position.y = -0.22;
    rightArm.rotation.x = -1.25;
  } else {
    rightArm.add(rPauldron, rUpper, rForearm, rGlove);
  }
  torso.add(rightArm);

  // Weapon mount held cleanly in front of right shoulder
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.18, 0.31, -0.34);
  let muzzlePoint = new THREE.Object3D();
  if (!isInfected) {
    const wRig = buildWeaponMesh(
      weaponId,
      { optic: 'red_dot', muzzle: 'standard', barrel: 'standard', underbarrel: 'none', magazine: 'standard' },
      'matte_carbon',
      textures,
      false
    );
    wRig.group.scale.setScalar(1.08);
    weaponMount.add(wRig.group);
    muzzlePoint = wRig.muzzlePoint;
  } else {
    weaponMount.add(muzzlePoint);
  }
  torso.add(weaponMount);

  // Invisible simplified hitbox meshes (for fast accurate hit-zone raycasting)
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

  if (isInfected && infectedType === 'brute') {
    root.scale.setScalar(1.24);
  } else if (isInfected && infectedType === 'crawler') {
    root.scale.set(0.95, 0.62, 1.15);
  }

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

export function buildDestructibleProp(
  kind: DestructibleKind,
  w: number,
  h: number,
  d: number,
  textures: TextureFactory
): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'glass') {
    const frameMat = textures.getSurfaceMaterial('metal');
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), textures.getSurfaceMaterial('glass'));
    pane.position.y = h * 0.5;
    g.add(pane);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.08, d + 0.08), frameMat);
    frameTop.position.y = h;
    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.08, d + 0.08), frameMat);
    frameBot.position.y = 0.04;
    g.add(frameTop, frameBot);
  } else if (kind === 'crate') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), textures.getSurfaceMaterial('wood'));
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.03, 0.09, d + 0.03),
      textures.getSurfaceMaterial('metal')
    );
    band.position.y = h * 0.5;
    g.add(body, band);
  } else if (kind === 'barrier') {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(w, h * 0.45, d),
      textures.getSurfaceMaterial('concrete')
    );
    base.position.y = h * 0.225;
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.96, h * 0.55, d * 0.72),
      textures.getSurfaceMaterial('caution')
    );
    top.position.y = h * 0.725;
    base.castShadow = true;
    top.castShadow = true;
    g.add(base, top);
  } else {
    // Pressurized amber conduit cylinder
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.44, w * 0.48, h, 12),
      textures.getSurfaceMaterial('conduit')
    );
    cyl.position.y = h * 0.5;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.52, w * 0.52, 0.14, 12),
      textures.getSurfaceMaterial('metal')
    );
    cap.position.y = h;
    const foot = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.56, w * 0.56, 0.14, 12),
      textures.getSurfaceMaterial('metal')
    );
    foot.position.y = 0.07;
    g.add(cyl, cap, foot);
  }
  return g;
}

export function buildAutoTurret(faction: FactionId, textures: TextureFactory): TurretRig {
  const root = new THREE.Group();
  const metal = textures.getSurfaceMaterial('metal');
  const accentColor = faction === 'helio' ? 0xf59e0b : 0xef4444;
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: new THREE.Color(accentColor),
    emissiveIntensity: 0.75,
    roughness: 0.3,
    metalness: 0.6,
  });

  // Tripod legs
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.08), metal);
    const ang = (i / 3) * Math.PI * 2;
    leg.position.set(Math.cos(ang) * 0.32, 0.4, Math.sin(ang) * 0.32);
    leg.rotation.z = Math.cos(ang) * 0.42;
    leg.rotation.x = -Math.sin(ang) * 0.42;
    root.add(leg);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.22, 10), metal);
  hub.position.y = 0.86;
  root.add(hub);

  const head = new THREE.Group();
  head.position.y = 1.08;
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.48), metal);
  const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.05), accentMat);
  sensor.position.set(0, 0.05, -0.25);
  const barrel = new THREE.Group();
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.56, 8), metal);
  b1.rotation.x = Math.PI / 2;
  b1.position.set(-0.07, -0.02, -0.45);
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.56, 8), metal);
  b2.rotation.x = Math.PI / 2;
  b2.position.set(0.07, -0.02, -0.45);
  barrel.add(b1, b2);

  // Crimson laser scan beam
  const laserGeo = new THREE.CylinderGeometry(0.006, 0.006, 18, 6);
  laserGeo.rotateX(Math.PI / 2);
  laserGeo.translate(0, 0, -9);
  const laser = new THREE.Mesh(
    laserGeo,
    new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.45, depthWrite: false })
  );
  laser.position.set(0, 0.05, -0.26);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, -0.02, -0.75);

  head.add(housing, sensor, barrel, laser, muzzlePoint);
  root.add(head);

  return { root, head, barrel, laser, muzzlePoint };
}

export function buildReconDrone(faction: FactionId): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e252e, roughness: 0.4, metalness: 0.72 });
  const glowColor = faction === 'helio' ? 0x22d3ee : 0xef4444;
  const glowMat = new THREE.MeshBasicMaterial({ color: glowColor });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 2.0), bodyMat);
  const wings = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 0.55), bodyMat);
  wings.position.z = -0.1;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.3), bodyMat);
  tail.position.z = 0.9;
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), glowMat);
  beacon.position.y = -0.16;
  g.add(hull, wings, tail, beacon);
  return g;
}

export function buildDomFlagBeacon(label: 'A' | 'B' | 'C', radius: number): {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 3.8, 8),
    new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.4, metalness: 0.75 })
  );
  pole.position.y = 1.9;
  group.add(pole);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.18, radius, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  group.add(ring);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.85, 8.5, 16, 1, true),
    beamMat
  );
  beam.position.y = 4.25;
  group.add(beam);

  // Subtle top diamond marker
  const top = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), ringMat);
  top.position.y = 4.1;
  top.name = `flag_diamond_${label}`;
  group.add(top);

  return { group, ringMat, beamMat };
}
