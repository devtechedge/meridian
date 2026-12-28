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

function makeRoundedBox(w: number, h: number, d: number, bevel = 0.004): THREE.ExtrudeGeometry {
  const hw = w * 0.5 - bevel;
  const hh = h * 0.5 - bevel;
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

/**
 * High-detail multi-part procedural tactical weapon reflecting live Gunsmith attachments & camo.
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

  const gunmetal = new THREE.MeshPhysicalMaterial({
    color: 0x3b4654,
    roughness: 0.3,
    metalness: 0.85,
    clearcoat: 0.22,
    clearcoatRoughness: 0.32,
  });
  const anodizedSteel = new THREE.MeshStandardMaterial({
    color: 0x627080,
    roughness: 0.24,
    metalness: 0.9,
  });
  const polymerMat = new THREE.MeshStandardMaterial({
    color: 0x252c35,
    roughness: 0.8,
    metalness: 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.accentColor),
    roughness: 0.3,
    metalness: 0.72,
  });
  const coatedLens = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.48,
    roughness: 0.05,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const isPistol = def.weaponClass === 'PISTOL';
  const isSMG = def.weaponClass === 'SMG';
  const isSG = def.weaponClass === 'SG';
  const isLMG = def.weaponClass === 'LMG';
  const isSR = def.weaponClass === 'SR';

  const recW = isPistol ? 0.032 : isLMG ? 0.07 : 0.046;
  const recH = isPistol ? 0.044 : isLMG ? 0.082 : 0.062;
  const recL = isPistol ? 0.19 : isSMG ? 0.28 : isSR ? 0.42 : isLMG ? 0.45 : 0.35;

  // Beveled Lower Receiver + Flared Magwell
  const lowerRec = new THREE.Mesh(makeRoundedBox(recW * 0.94, recH * 0.52, recL * 0.92, 0.004), gunmetal);
  lowerRec.position.set(0, -recH * 0.2, 0.015);
  lowerRec.castShadow = !forViewmodel;
  group.add(lowerRec);

  if (!isPistol) {
    const magwell = new THREE.Mesh(makeRoundedBox(recW * 1.04, recH * 0.38, 0.082, 0.003), anodizedSteel);
    magwell.position.set(0, -recH * 0.38, -0.058);
    group.add(magwell);
  }

  // Beveled Upper Receiver (painted with live camo)
  const receiver = new THREE.Mesh(makeRoundedBox(recW, recH * 0.58, recL, 0.0045), camoMat);
  receiver.position.set(0, recH * 0.22, 0);
  receiver.castShadow = !forViewmodel;
  group.add(receiver);

  // Brass deflector & ejection dust cover
  const port = new THREE.Mesh(new THREE.BoxGeometry(0.008, recH * 0.28, 0.088), anodizedSteel);
  port.position.set(recW * 0.5 + 0.001, recH * 0.2, -0.015);
  group.add(port);
  const deflector = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.022), gunmetal);
  deflector.position.set(recW * 0.5 + 0.005, recH * 0.2, 0.036);
  deflector.rotation.y = 0.35;
  group.add(deflector);

  // Takedown pins & fire selector switch
  for (const pz of [-0.07, 0.09]) {
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, recW + 0.008, 8), anodizedSteel);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(0, -recH * 0.22, pz);
    group.add(pin);
  }
  const selector = new THREE.Mesh(new THREE.BoxGeometry(recW + 0.01, 0.008, 0.022), accentMat);
  selector.position.set(0, -recH * 0.14, 0.068);
  selector.rotation.x = 0.45;
  group.add(selector);

  // Accent machined inlay strip
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(recW + 0.003, 0.008, recL * 0.42), accentMat);
  stripe.position.set(0, recH * 0.03, 0.02);
  group.add(stripe);

  // Upper Picatinny rail spine + individual rail teeth
  const railSpine = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.52, 0.008, recL * 0.94), gunmetal);
  railSpine.position.set(0, recH * 0.55, -0.005);
  group.add(railSpine);
  const toothCount = Math.floor(recL / 0.026);
  for (let t = 0; t < toothCount; t++) {
    const tz = -recL * 0.44 + t * 0.025;
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.56, 0.007, 0.013), anodizedSteel);
    tooth.position.set(0, recH * 0.62, tz);
    group.add(tooth);
  }

  // Ergonomic Buttstock (Buffer tube, castle nut, cheek riser, strut, rubber buttpad)
  if (!isPistol) {
    const stockLen = isSMG ? 0.16 : isSR ? 0.25 : 0.21;
    const castleNut = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.018, 10), anodizedSteel);
    castleNut.rotation.x = Math.PI / 2;
    castleNut.position.set(0, 0.006, recL * 0.5 + 0.008);
    group.add(castleNut);

    const bufferTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, stockLen * 0.85, 10),
      gunmetal
    );
    bufferTube.rotation.x = Math.PI / 2;
    bufferTube.position.set(0, 0.006, recL * 0.5 + stockLen * 0.36);
    group.add(bufferTube);

    const cheek = new THREE.Mesh(makeRoundedBox(recW * 0.78, 0.036, stockLen * 0.74, 0.004), camoMat);
    cheek.position.set(0, 0.014, recL * 0.5 + stockLen * 0.62);
    group.add(cheek);

    const lowerStrut = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.46, 0.016, stockLen * 0.58), polymerMat);
    lowerStrut.position.set(0, -0.034, recL * 0.5 + stockLen * 0.6);
    lowerStrut.rotation.x = -0.26;
    group.add(lowerStrut);

    const buttpad = new THREE.Mesh(makeRoundedBox(recW * 0.82, 0.112, 0.022, 0.004), polymerMat);
    buttpad.position.set(0, -0.024, recL * 0.5 + stockLen * 0.96);
    group.add(buttpad);
  }

  // Stippled Ergonomic Pistol Grip + Trigger Guard + Curved Trigger
  const gripGroup = new THREE.Group();
  gripGroup.position.set(0, -recH * 0.5 - 0.042, isPistol ? 0.055 : 0.095);
  gripGroup.rotation.x = 0.34;
  const grip = new THREE.Mesh(makeRoundedBox(recW * 0.6, 0.116, 0.038, 0.005), polymerMat);
  const gripCap = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.56, 0.012, 0.04), anodizedSteel);
  gripCap.position.set(0, -0.058, 0);
  gripGroup.add(grip, gripCap);
  group.add(gripGroup);

  const tguard = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.36, 0.009, 0.062), gunmetal);
  tguard.position.set(0, -recH * 0.5 - 0.026, isPistol ? 0.015 : 0.044);
  group.add(tguard);
  const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.025, 0.008), accentMat);
  trigger.position.set(0, -recH * 0.5 - 0.01, isPistol ? 0.02 : 0.052);
  trigger.rotation.x = 0.3;
  group.add(trigger);

  // Ventilated M-LOK Handguard / Shroud + Gas Block & Gas Tube
  const hgLen = isPistol ? 0 : isSMG ? 0.14 : isSR ? 0.26 : isSG ? 0.27 : 0.25;
  if (hgLen > 0) {
    const handguard = new THREE.Mesh(makeRoundedBox(recW * 0.92, recH * 0.72, hgLen, 0.005), gunmetal);
    handguard.position.set(0, 0.006, -(recL * 0.5 + hgLen * 0.45));
    group.add(handguard);

    const hgRail = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.44, 0.009, hgLen * 0.96), camoMat);
    hgRail.position.set(0, recH * 0.42, -(recL * 0.5 + hgLen * 0.45));
    group.add(hgRail);

    // Side ventilation ribs + machined slots
    for (let s = -1; s <= 1; s += 2) {
      for (let v = 0; v < 4; v++) {
        const vz = -(recL * 0.5 + 0.035 + v * (hgLen * 0.21));
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.016, hgLen * 0.12), polymerMat);
        slot.position.set(s * (recW * 0.46 + 0.001), 0.008, vz);
        group.add(slot);
      }
      const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.008, hgLen * 0.72), accentMat);
      accentStrip.position.set(s * (recW * 0.46 + 0.002), -0.012, -(recL * 0.5 + hgLen * 0.45));
      group.add(accentStrip);
    }
  }

  // Barrel (scales dynamically with barrel attachment!)
  const barrelBaseLen = isPistol ? 0.09 : isSMG ? 0.16 : isSG ? 0.34 : isSR ? 0.48 : isLMG ? 0.34 : 0.26;
  const barrelMult =
    attachments.barrel === 'cqb' ? 0.72 : attachments.barrel === 'extended' ? 1.38 : 1.0;
  const barrelLen = barrelBaseLen * barrelMult;
  const barrelStart = -(recL * 0.5 + hgLen * 0.72);
  const barrelRadius = isSG ? 0.017 : isSR ? 0.014 : isPistol ? 0.01 : 0.0125;

  const barrelMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(barrelRadius, barrelRadius * 1.12, barrelLen, 14),
    anodizedSteel
  );
  barrelMesh.rotation.x = Math.PI / 2;
  barrelMesh.position.set(0, 0.012, barrelStart - barrelLen * 0.5);
  group.add(barrelMesh);

  if (!isPistol && !isSG) {
    // Low-profile gas block + stainless gas tube
    const gasBlock = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 0.026), gunmetal);
    gasBlock.position.set(0, 0.022, barrelStart - barrelLen * 0.32);
    group.add(gasBlock);
    const gasTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, barrelLen * 0.4, 8), anodizedSteel);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.032, barrelStart - barrelLen * 0.16);
    group.add(gasTube);
  }

  if (isSG) {
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.013, 0.013, barrelLen * 0.85, 10),
      gunmetal
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, -0.02, barrelStart - barrelLen * 0.42);
    group.add(tube);
    const pump = new THREE.Mesh(makeRoundedBox(0.056, 0.044, 0.14, 0.006), polymerMat);
    pump.position.set(0, -0.024, barrelStart - barrelLen * 0.38);
    group.add(pump);
  }

  let muzzleZ = barrelStart - barrelLen;

  // Muzzle attachment geometry (fluted suppressor, vented compensator, muzzle brake, flash hider)
  if (attachments.muzzle === 'suppressor') {
    const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.17, 16), polymerMat);
    sup.rotation.x = Math.PI / 2;
    sup.position.set(0, 0.012, muzzleZ - 0.08);
    group.add(sup);
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0028, 6, 16), anodizedSteel);
      collar.position.set(0, 0.012, muzzleZ - 0.03 - rIdx * 0.055);
      group.add(collar);
    }
    muzzleZ -= 0.165;
  } else if (attachments.muzzle === 'compensator') {
    const comp = new THREE.Mesh(makeRoundedBox(0.032, 0.034, 0.072, 0.003), gunmetal);
    comp.position.set(0, 0.012, muzzleZ - 0.032);
    group.add(comp);
    const portTop = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.016), polymerMat);
    portTop.position.set(0, 0.028, muzzleZ - 0.032);
    group.add(portTop);
    muzzleZ -= 0.068;
  } else if (attachments.muzzle === 'muzzle_brake') {
    const brake = new THREE.Mesh(makeRoundedBox(0.044, 0.028, 0.058, 0.003), anodizedSteel);
    brake.position.set(0, 0.012, muzzleZ - 0.026);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.008, 0.014), accentMat);
    band.position.set(0, 0.012, muzzleZ - 0.04);
    group.add(brake, band);
    muzzleZ -= 0.052;
  } else {
    const fh = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.0145, 0.04, 12), gunmetal);
    fh.rotation.x = Math.PI / 2;
    fh.position.set(0, 0.012, muzzleZ - 0.018);
    group.add(fh);
    muzzleZ -= 0.036;
  }

  // Moving bolt / charging handle group
  const boltGroup = new THREE.Group();
  const bolt = new THREE.Mesh(new THREE.BoxGeometry(recW + 0.012, 0.016, 0.062), anodizedSteel);
  bolt.position.set(0.014, 0.018, -0.015);
  boltGroup.add(bolt);
  if (def.isBoltAction) {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.056, 8), anodizedSteel);
    handle.rotation.z = Math.PI / 2;
    handle.position.set(recW * 0.5 + 0.028, 0.018, 0.06);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 10), accentMat);
    knob.position.set(recW * 0.5 + 0.055, 0.018, 0.06);
    boltGroup.add(handle, knob);
  }
  group.add(boltGroup);

  // Curved multi-segment Magazine group
  const magazineGroup = new THREE.Group();
  if (!isPistol) {
    const isExt = attachments.magazine === 'extended';
    if (isLMG) {
      const boxMag = new THREE.Mesh(
        makeRoundedBox(isExt ? 0.145 : 0.11, isExt ? 0.15 : 0.125, 0.115, 0.006),
        gunmetal
      );
      boxMag.position.set(0, -recH * 0.5 - 0.068, -0.055);
      magazineGroup.add(boxMag);
    } else if (!isSG) {
      const magMat = attachments.magazine === 'fast_pull' ? accentMat : polymerMat;
      const segs = isExt ? 3 : 2;
      const segH = isSR ? 0.058 : isSMG ? 0.08 : 0.072;
      let my = -recH * 0.5 - 0.036;
      let mz = -0.062;
      for (let i = 0; i < segs; i++) {
        const tilt = isSMG ? -0.08 : -0.16 - i * 0.1;
        const seg = new THREE.Mesh(makeRoundedBox(recW * 0.58, segH, 0.056, 0.003), magMat);
        seg.position.set(0, my, mz);
        seg.rotation.x = tilt;
        magazineGroup.add(seg);
        // Grip rib ring
        const rib = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.62, 0.009, 0.058), anodizedSteel);
        rib.position.set(0, my - segH * 0.35, mz + 0.005);
        rib.rotation.x = tilt;
        magazineGroup.add(rib);
        my -= segH * 0.85;
        mz -= Math.sin(-tilt) * segH * 0.82;
      }
      if (attachments.magazine === 'hv_armor') {
        const hvBand = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.64, 0.015, 0.06), accentMat);
        hvBand.position.set(0, my + 0.025, mz + 0.008);
        magazineGroup.add(hvBand);
      }
    }
  }
  group.add(magazineGroup);

  // Underbarrel attachment (Vertical Grip, Angled Grip, PEQ-15 Laser Module)
  let laserBeam: THREE.Mesh | null = null;
  if (attachments.underbarrel === 'vertical' && !isPistol) {
    const vgrip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.019, 0.11, 10), polymerMat);
    vgrip.position.set(0, -recH * 0.5 - 0.044, -(recL * 0.5 + hgLen * 0.48));
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.04), anodizedSteel);
    clamp.position.set(0, -recH * 0.5 + 0.004, -(recL * 0.5 + hgLen * 0.48));
    group.add(vgrip, clamp);
  } else if (attachments.underbarrel === 'angled' && !isPistol) {
    const agrip = new THREE.Mesh(makeRoundedBox(0.032, 0.044, 0.098, 0.004), polymerMat);
    agrip.position.set(0, -recH * 0.5 - 0.016, -(recL * 0.5 + hgLen * 0.48));
    agrip.rotation.x = 0.35;
    group.add(agrip);
  } else if (attachments.underbarrel === 'laser') {
    const pod = new THREE.Mesh(makeRoundedBox(0.032, 0.028, 0.082, 0.003), gunmetal);
    pod.position.set(recW * 0.5 + 0.016, 0.01, barrelStart + 0.05);
    const lensDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.005, 8),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    lensDot.position.set(recW * 0.5 + 0.016, 0.01, barrelStart + 0.008);
    lensDot.rotation.y = Math.PI;
    group.add(pod, lensDot);

    const beamGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 22, 6);
    beamGeo.rotateX(Math.PI / 2);
    beamGeo.translate(0, 0, -11);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    laserBeam = new THREE.Mesh(beamGeo, beamMat);
    laserBeam.position.set(recW * 0.5 + 0.016, 0.01, barrelStart);
    group.add(laserBeam);
  }

  // Coated Precision Optics
  const opticY = recH * 0.62 + 0.006;
  let opticAnchor = new THREE.Vector3(0, opticY + 0.026, 0.01);

  if (attachments.optic === 'iron') {
    const rear = new THREE.Mesh(makeRoundedBox(0.03, 0.026, 0.018, 0.002), gunmetal);
    rear.position.set(0, opticY + 0.01, 0.08);
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.026, 0.012), accentMat);
    front.position.set(0, opticY + 0.011, barrelStart - barrelLen * 0.25);
    group.add(rear, front);
    opticAnchor = new THREE.Vector3(0, opticY + 0.02, 0.08);
  } else if (attachments.optic === 'red_dot') {
    const base = new THREE.Mesh(makeRoundedBox(0.036, 0.015, 0.056, 0.002), anodizedSteel);
    base.position.set(0, opticY + 0.007, 0.01);
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.028, 0.014), gunmetal);
    frameL.position.set(-0.015, opticY + 0.026, 0.01);
    const frameR = frameL.clone();
    frameR.position.x = 0.015;
    const frameT = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.005, 0.014), gunmetal);
    frameT.position.set(0, opticY + 0.04, 0.01);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.026, 0.024), coatedLens);
    lens.position.set(0, opticY + 0.026, 0.009);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.0022, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    dot.position.set(0, opticY + 0.026, 0.009);
    group.add(base, frameL, frameR, frameT, lens, dot);
    opticAnchor = new THREE.Vector3(0, opticY + 0.026, 0.01);
  } else if (attachments.optic === 'holo') {
    const hood = new THREE.Mesh(makeRoundedBox(0.048, 0.042, 0.072, 0.004), gunmetal);
    hood.position.set(0, opticY + 0.022, 0.0);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.028), coatedLens);
    glass.position.set(0, opticY + 0.028, 0.037);
    const dot = new THREE.Mesh(
      new THREE.RingGeometry(0.0032, 0.0048, 12),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide })
    );
    dot.position.set(0, opticY + 0.028, 0.038);
    group.add(hood, glass, dot);
    opticAnchor = new THREE.Vector3(0, opticY + 0.028, 0.02);
  } else if (attachments.optic === 'acog' || attachments.optic === 'sniper_var') {
    const isSnip = attachments.optic === 'sniper_var';
    const scopeLen = isSnip ? 0.27 : 0.15;
    const scopeRad = isSnip ? 0.025 : 0.021;
    const mount = new THREE.Mesh(makeRoundedBox(0.032, 0.026, 0.1, 0.002), anodizedSteel);
    mount.position.set(0, opticY + 0.012, 0.0);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(scopeRad, scopeRad * 0.9, scopeLen, 16),
      gunmetal
    );
    body.rotation.x = Math.PI / 2;
    body.position.set(0, opticY + 0.042, -0.01);
    const turretTop = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.018, 10), anodizedSteel);
    turretTop.position.set(0, opticY + 0.042 + scopeRad + 0.006, 0.0);
    const turretSide = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.016, 10), anodizedSteel);
    turretSide.rotation.z = Math.PI / 2;
    turretSide.position.set(scopeRad + 0.006, opticY + 0.042, 0.0);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(scopeRad * 0.88, 16), coatedLens);
    lens.position.set(0, opticY + 0.042, -0.01 - scopeLen * 0.5 - 0.002);
    lens.rotation.y = Math.PI;
    const bell = new THREE.Mesh(
      new THREE.CylinderGeometry(scopeRad * 1.24, scopeRad, 0.052, 16),
      gunmetal
    );
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, opticY + 0.042, -0.01 - scopeLen * 0.5 + 0.02);
    group.add(mount, body, turretTop, turretSide, lens, bell);
    opticAnchor = new THREE.Vector3(0, opticY + 0.042, 0.0);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.012, muzzleZ - 0.02);
  group.add(muzzlePoint);

  const ejectPoint = new THREE.Object3D();
  ejectPoint.position.set(recW * 0.5 + 0.022, 0.02, 0.0);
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

  const sleeveHex = faction === 'helio' ? 0x3b4856 : 0x39443c;
  const sleeveMat = textures.getFabricMaterial(sleeveHex, 0.88, 0.06);
  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0x1f262e,
    roughness: 0.55,
    metalness: 0.32,
  });
  const gloveMat = textures.getFabricMaterial(0x181c22, 0.82, 0.14);
  const knuckleMat = new THREE.MeshStandardMaterial({
    color: 0x2a313a,
    roughness: 0.38,
    metalness: 0.65,
  });
  const watchDialMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: new THREE.Color(0x0ea5b7),
    emissiveIntensity: 0.72,
    roughness: 0.2,
  });

  // Left arm reaching cleanly to handguard (anatomical tapered cylinder + cuff + GPS watch + gloved hand)
  const leftArmMesh = new THREE.Group();
  const lFore = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.34, 12), sleeveMat);
  lFore.rotation.x = Math.PI / 2;
  lFore.position.set(0, 0, 0.16);
  const lCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.048, 12), cuffMat);
  lCuff.rotation.x = Math.PI / 2;
  lCuff.position.set(0, 0, 0.004);
  const lWatchCase = new THREE.Mesh(makeRoundedBox(0.032, 0.012, 0.036, 0.002), cuffMat);
  lWatchCase.position.set(0.012, 0.034, 0.036);
  const lWatchFace = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.024), watchDialMat);
  lWatchFace.rotation.x = -Math.PI / 2;
  lWatchFace.position.set(0.012, 0.041, 0.036);
  const lHand = new THREE.Mesh(makeRoundedBox(0.058, 0.048, 0.082, 0.008), gloveMat);
  lHand.position.set(0, 0.004, -0.044);
  const lKnuckle = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.014, 0.022), knuckleMat);
  lKnuckle.position.set(0, 0.026, -0.046);
  leftArmMesh.add(lFore, lCuff, lWatchCase, lWatchFace, lHand, lKnuckle);
  leftArmMesh.position.set(-0.078, -0.078, -0.175);
  leftArmMesh.rotation.set(0.2, -0.34, 0.08);

  // Right arm holding grip
  const rightArmMesh = new THREE.Group();
  const rFore = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.044, 0.32, 12), sleeveMat);
  rFore.rotation.x = Math.PI / 2;
  rFore.position.set(0, 0, 0.16);
  const rCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.048, 12), cuffMat);
  rCuff.rotation.x = Math.PI / 2;
  rCuff.position.set(0, 0, 0.028);
  const rHand = new THREE.Mesh(makeRoundedBox(0.06, 0.052, 0.078, 0.008), gloveMat);
  rHand.position.set(0, 0, -0.008);
  rightArmMesh.add(rFore, rCuff, rHand);
  rightArmMesh.position.set(0.04, -0.09, 0.12);
  rightArmMesh.rotation.set(0.08, 0.1, 0);

  const weaponRig = buildWeaponMesh(weaponId, attachments, camoId, textures, true);

  // Multi-petal realistic muzzle flash cone + bright light flare
  const flashGeo = new THREE.ConeGeometry(0.058, 0.22, 8);
  flashGeo.rotateX(-Math.PI / 2);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd584,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.visible = false;
  muzzleFlash.position.copy(weaponRig.muzzlePoint.position);

  const muzzleLight = new THREE.PointLight(0xffb454, 0, 8, 2);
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
 * High-detail articulated anatomical operator avatar with ballistic fabric, rounded helmet,
 * comms headset, curved visor, MOLLE plate carrier, pouches, tapered limbs, and combat rifle pose.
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

  let armorHex = faction === 'helio' ? 0x627485 : 0x4c5c4e;
  let undersuitHex = faction === 'helio' ? 0x323d4a : 0x2f3831;
  let visorHex = faction === 'helio' ? 0x22d3ee : 0xef4444;
  let trimHex = faction === 'helio' ? 0x425061 : 0x736146;
  let accentHex = faction === 'helio' ? 0xf59e0b : 0xb91c1c;

  if (isInfected) {
    undersuitHex = 0x18121a;
    armorHex = infectedType === 'brute' ? 0x3b2626 : infectedType === 'crawler' ? 0x2a1f16 : 0x2c1f32;
    visorHex = infectedType === 'crawler' ? 0xf59e0b : infectedType === 'brute' ? 0xef4444 : 0xe879f9;
    trimHex = visorHex;
    accentHex = visorHex;
  }

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: armorHex,
    roughness: 0.42,
    metalness: 0.36,
    clearcoat: 0.16,
    clearcoatRoughness: 0.45,
  });
  const suitMat = textures.getFabricMaterial(undersuitHex, 0.9, 0.06);
  const gearMat = textures.getFabricMaterial(trimHex, 0.78, 0.18);
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.28,
    roughness: 0.38,
    metalness: 0.48,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: visorHex,
    emissive: new THREE.Color(visorHex),
    emissiveIntensity: isInfected ? 1.9 : 1.1,
    roughness: 0.08,
    metalness: 0.65,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e24,
    roughness: 0.76,
    metalness: 0.18,
  });

  // Ground contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.5, 20),
    textures.getContactShadowMaterial()
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  // Tapered anatomical legs with armored knee pads, drop holster & lug-sole combat boots
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.135, 0, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.074, 0.44, 12), suitMat);
    thigh.position.y = -0.22;
    const knee = new THREE.Mesh(makeRoundedBox(0.11, 0.125, 0.065, 0.012), armorMat);
    knee.position.set(0, -0.43, -0.075);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.058, 0.4, 12), suitMat);
    shin.position.y = -0.62;
    const shinGuard = new THREE.Mesh(makeRoundedBox(0.11, 0.26, 0.06, 0.01), armorMat);
    shinGuard.position.set(0, -0.62, -0.055);
    const boot = new THREE.Mesh(makeRoundedBox(0.145, 0.115, 0.265, 0.018), bootMat);
    boot.position.set(0, -0.84, -0.045);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.028, 0.275), bootMat);
    sole.position.set(0, -0.89, -0.045);
    leg.add(thigh, knee, shin, shinGuard, boot, sole);
    if (side === -1) {
      const holster = new THREE.Mesh(makeRoundedBox(0.06, 0.18, 0.11, 0.008), gearMat);
      holster.position.set(-0.095, -0.21, 0);
      leg.add(holster);
    }
    return leg;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  hips.add(leftLeg, rightLeg);

  // Pelvis + Tactical war belt with utility pouches
  const pelvis = new THREE.Mesh(makeRoundedBox(0.36, 0.14, 0.24, 0.02), suitMat);
  pelvis.position.y = 0.02;
  const belt = new THREE.Mesh(makeRoundedBox(0.41, 0.075, 0.265, 0.01), gearMat);
  belt.position.y = 0.07;
  hips.add(pelvis, belt);

  // Contoured Torso & MOLLE Plate Carrier
  const torso = new THREE.Group();
  torso.position.y = 0.09;
  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.165, 0.26, 12), suitMat);
  abdomen.scale.set(1.08, 1, 0.72);
  abdomen.position.y = 0.13;
  const chest = new THREE.Mesh(makeRoundedBox(0.43, 0.34, 0.26, 0.024), armorMat);
  chest.position.y = 0.36;
  chest.castShadow = true;

  // Front armored ceramic plate + 3 rifle mag pouches
  const plate = new THREE.Mesh(makeRoundedBox(0.31, 0.27, 0.06, 0.012), gearMat);
  plate.position.set(0, 0.35, -0.145);
  for (let m = -1; m <= 1; m++) {
    const pouch = new THREE.Mesh(makeRoundedBox(0.075, 0.125, 0.055, 0.008), armorMat);
    pouch.position.set(m * 0.092, 0.25, -0.18);
    torso.add(pouch);
  }
  const shoulderPatchL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.032, 0.18), accentMat);
  shoulderPatchL.position.set(-0.15, 0.538, 0);
  const shoulderPatchR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.032, 0.18), accentMat);
  shoulderPatchR.position.set(0.15, 0.538, 0);

  // Hydration/Radio assault backpack + straps + retaining band + dump pouch + whip antenna + static IR beacon
  const pack = new THREE.Mesh(makeRoundedBox(0.28, 0.32, 0.14, 0.02), gearMat);
  pack.position.set(0, 0.35, 0.175);
  const packCap = new THREE.Mesh(makeRoundedBox(0.24, 0.085, 0.16, 0.012), armorMat);
  packCap.position.set(0, 0.46, 0.185);
  const packStrapL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.33, 0.026), bootMat);
  packStrapL.position.set(-0.085, 0.34, 0.248);
  const packStrapR = packStrapL.clone();
  packStrapR.position.x = 0.085;
  const packBand = new THREE.Mesh(new THREE.BoxGeometry(0.285, 0.026, 0.028), accentMat);
  packBand.position.set(0, 0.27, 0.245);
  const dumpPouch = new THREE.Mesh(makeRoundedBox(0.18, 0.11, 0.09, 0.012), gearMat);
  dumpPouch.position.set(0, 0.08, 0.16);
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.038, 0.024), visorMat);
  beacon.position.set(0, 0.455, 0.268);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.009, 0.38, 8), bootMat);
  antenna.position.set(0.11, 0.65, 0.175);
  torso.add(abdomen, chest, plate, shoulderPatchL, shoulderPatchR, pack, packCap, packStrapL, packStrapR, packBand, dumpPouch, beacon, antenna);
  hips.add(torso);

  // Sculpted Head & Rounded Ballistic Helmet (high-cut FAST style + Peltor headset + curved visor + NVG shroud)
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.12, 12), suitMat);
  neck.position.y = 0.04;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 12), suitMat);
  skull.scale.set(0.95, 1.05, 1.05);
  skull.position.y = 0.16;
  const helmetShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.142, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    armorMat
  );
  helmetShell.scale.set(1.0, 1.02, 1.1);
  helmetShell.position.y = 0.175;
  helmetShell.castShadow = true;
  const helmetRim = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.012, 8, 20), gearMat);
  helmetRim.rotation.x = Math.PI / 2;
  helmetRim.scale.set(1.0, 1.1, 1);
  helmetRim.position.y = 0.18;

  // Curved panoramic tactical visor
  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.122, 0.118, 0.062, 16, 1, true, Math.PI * 0.68, Math.PI * 0.64),
    visorMat
  );
  visor.position.set(0, 0.162, -0.015);
  const nvgMount = new THREE.Mesh(makeRoundedBox(0.068, 0.056, 0.042, 0.006), bootMat);
  nvgMount.position.set(0, 0.255, -0.142);

  // Comms earcups & boom mic
  const earL = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 12), bootMat);
  earL.rotation.z = Math.PI / 2;
  earL.position.set(-0.138, 0.15, 0.01);
  const earR = earL.clone();
  earR.position.x = 0.138;
  head.add(neck, skull, helmetShell, helmetRim, visor, nvgMount, earL, earR);
  torso.add(head);

  // Tapered cylindrical articulated arms holding the rifle cleanly forward
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 0.44, -0.02);
  const lPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), armorMat);
  lPauldron.scale.set(0.95, 0.88, 1.1);
  if (isInfected) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.04, 0.46, 10), suitMat);
    arm.position.y = -0.22;
    leftArm.add(lPauldron, arm);
    leftArm.rotation.x = -1.25;
  } else {
    const lUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.26, 10), suitMat);
    lUpper.position.set(0, -0.12, -0.06);
    lUpper.rotation.x = 0.65;
    const lElbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), bootMat);
    lElbow.position.set(0.02, -0.2, -0.12);
    const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.038, 0.28, 10), gearMat);
    lForearm.position.set(0.14, -0.18, -0.22);
    lForearm.rotation.set(1.38, 0, -0.55);
    const lGlove = new THREE.Mesh(makeRoundedBox(0.085, 0.08, 0.1, 0.012), bootMat);
    lGlove.position.set(0.24, -0.15, -0.34);
    leftArm.add(lPauldron, lUpper, lElbow, lForearm, lGlove);
  }
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 0.44, -0.02);
  const rPauldron = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), armorMat);
  rPauldron.scale.set(0.95, 0.88, 1.1);
  if (isInfected) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.04, 0.46, 10), suitMat);
    arm.position.y = -0.22;
    rightArm.add(rPauldron, arm);
    rightArm.rotation.x = -1.25;
  } else {
    const rUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.26, 10), suitMat);
    rUpper.position.set(0, -0.12, -0.06);
    rUpper.rotation.x = 0.65;
    const rElbow = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), bootMat);
    rElbow.position.set(-0.01, -0.2, -0.11);
    const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.038, 0.25, 10), gearMat);
    rForearm.position.set(-0.04, -0.18, -0.18);
    rForearm.rotation.set(1.42, 0, 0.25);
    const rGlove = new THREE.Mesh(makeRoundedBox(0.085, 0.08, 0.1, 0.012), bootMat);
    rGlove.position.set(-0.07, -0.15, -0.26);
    rightArm.add(rPauldron, rUpper, rElbow, rForearm, rGlove);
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
  const metalMat = textures.getSurfaceMaterial('metal');

  if (kind === 'glass') {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), textures.getSurfaceMaterial('glass'));
    pane.position.y = h * 0.5;
    g.add(pane);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.1, d + 0.1), metalMat);
    frameTop.position.y = h;
    const frameBot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.12, d + 0.1), metalMat);
    frameBot.position.y = 0.06;
    g.add(frameTop, frameBot);
    // Vertical aluminum mullions
    const span = Math.max(w, d);
    const mullionCount = Math.max(2, Math.floor(span / 1.4));
    for (let i = 0; i <= mullionCount; i++) {
      const f = i / mullionCount - 0.5;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), metalMat);
      if (d > w) m.position.set(0, h * 0.5, f * d);
      else m.position.set(f * w, h * 0.5, 0);
      g.add(m);
    }
  } else if (kind === 'crate') {
    const body = new THREE.Mesh(makeRoundedBox(w, h, d, 0.02), textures.getSurfaceMaterial('wood'));
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    // Galvanized corner brackets + steel strap bands
    const bandTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.08, d + 0.03), metalMat);
    bandTop.position.y = h * 0.85;
    const bandBot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.08, d + 0.03), metalMat);
    bandBot.position.y = h * 0.15;
    g.add(bandTop, bandBot);
    // Ground AO contact skirt
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.45, d + 0.45), textures.getContactShadowMaterial());
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = 0.02;
    g.add(skirt);
  } else if (kind === 'barrier') {
    // True sloped concrete Jersey barrier profile using ExtrudeGeometry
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
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    ext.center();
    ext.rotateY(Math.PI / 2);
    const body = new THREE.Mesh(ext, textures.getSurfaceMaterial('concrete'));
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.94, h * 0.22, d * 0.48),
      textures.getSurfaceMaterial('caution')
    );
    stripe.position.y = h * 0.78;
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.5, d + 0.55), textures.getContactShadowMaterial());
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = 0.02;
    g.add(body, stripe, skirt);
  } else {
    // Pressurized industrial amber plasma conduit with steel flange collars & pressure cap
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.42, w * 0.46, h * 0.88, 16),
      textures.getSurfaceMaterial('conduit')
    );
    cyl.position.y = h * 0.48;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(w * 0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      metalMat
    );
    dome.position.y = h * 0.92;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.58, w * 0.62, 0.16, 16), metalMat);
    foot.position.y = 0.08;
    for (const ry of [0.32, 0.68]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(w * 0.45, 0.035, 8, 18), metalMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = h * ry;
      g.add(collar);
    }
    const skirt = new THREE.Mesh(new THREE.CircleGeometry(w * 0.85, 16), textures.getContactShadowMaterial());
    skirt.rotation.x = -Math.PI / 2;
    skirt.position.y = 0.02;
    g.add(cyl, dome, foot, skirt);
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
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.7,
  });

  // Heavy articulated tripod legs with ground footpads
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, 0.96, 10), metal);
    leg.position.set(Math.cos(ang) * 0.32, 0.42, Math.sin(ang) * 0.32);
    leg.rotation.z = Math.cos(ang) * 0.42;
    leg.rotation.x = -Math.sin(ang) * 0.42;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.04, 10), metal);
    pad.position.set(Math.cos(ang) * 0.5, 0.02, Math.sin(ang) * 0.5);
    root.add(leg, pad);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.24, 14), metal);
  hub.position.y = 0.86;
  root.add(hub);

  const head = new THREE.Group();
  head.position.y = 1.1;
  const housing = new THREE.Mesh(makeRoundedBox(0.38, 0.26, 0.52, 0.02), metal);
  const sensor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.05), accentMat);
  sensor.position.set(0, 0.06, -0.26);
  const barrel = new THREE.Group();
  for (const bx of [-0.075, 0.075]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.62, 10), metal);
    b.rotation.x = Math.PI / 2;
    b.position.set(bx, -0.02, -0.48);
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.26, 10), metal);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(bx, -0.02, -0.34);
    barrel.add(b, shroud);
  }

  const laserGeo = new THREE.CylinderGeometry(0.006, 0.006, 18, 6);
  laserGeo.rotateX(Math.PI / 2);
  laserGeo.translate(0, 0, -9);
  const laser = new THREE.Mesh(
    laserGeo,
    new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.42, depthWrite: false })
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
    color: 0x1b222c,
    roughness: 0.34,
    metalness: 0.82,
    clearcoat: 0.25,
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
    new THREE.CylinderGeometry(0.55, 0.68, 0.14, 16),
    new THREE.MeshStandardMaterial({ color: 0x252e3a, roughness: 0.42, metalness: 0.78 })
  );
  basePlate.position.y = 0.07;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.09, 3.8, 10),
    new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.36, metalness: 0.82 })
  );
  pole.position.y = 1.9;
  group.add(basePlate, pole);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.18, radius, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  group.add(ring);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.88, 8.5, 16, 1, true),
    beamMat
  );
  beam.position.y = 4.25;
  group.add(beam);

  const top = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), ringMat);
  top.position.y = 4.05;
  top.name = `FlagMarker_${label}`;
  group.add(top);

  return { group, ringMat, beamMat };
}
