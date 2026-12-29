import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildViewmodelRig, buildWeaponMesh } from './MeshBuilders';
import { TextureFactory } from './TextureFactory';

function installHeadlessCanvasMock(): () => void {
  const prevDoc = (globalThis as { document?: unknown }).document;
  const noop = () => undefined;
  const fakeGrad = { addColorStop: noop };
  const makeCtx = (w: number, h: number) => ({
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillRect: noop,
    clearRect: noop,
    strokeRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    rotate: noop,
    setLineDash: noop,
    fillText: noop,
    createLinearGradient: () => fakeGrad,
    createRadialGradient: () => fakeGrad,
    createImageData: (cw: number, ch: number) => ({
      data: new Uint8ClampedArray((cw || w) * (ch || h) * 4),
    }),
    getImageData: (_x: number, _y: number, cw: number, ch: number) => ({
      data: new Uint8ClampedArray((cw || w) * (ch || h) * 4),
    }),
    putImageData: noop,
  });

  (globalThis as { document?: unknown }).document = {
    createElement: () => ({
      width: 256,
      height: 256,
      getContext: () => makeCtx(256, 256),
    }),
  };

  return () => {
    (globalThis as { document?: unknown }).document = prevDoc;
  };
}

function collectMeshNames(root: THREE.Object3D): Set<string> {
  const names = new Set<string>();
  root.traverse((obj) => {
    if (obj.name) names.add(obj.name);
  });
  return names;
}

function countMeshes(root: THREE.Object3D): number {
  let count = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) count++;
  });
  return count;
}

test('buildWeaponMesh excludes rifle-only hardware from pistols and batches draw calls aggressively', () => {
  const restore = installHeadlessCanvasMock();
  const tf = new TextureFactory();
  try {
    const rifle = buildWeaponMesh(
      'ar41_vexor',
      { optic: 'red_dot', muzzle: 'standard', barrel: 'standard', underbarrel: 'laser', magazine: 'standard' },
      'matte_carbon',
      tf
    );
    const pistol = buildWeaponMesh(
      'pistol_kestrel45',
      { optic: 'iron', muzzle: 'standard', barrel: 'standard', underbarrel: 'none', magazine: 'standard' },
      'matte_carbon',
      tf
    );

    const rifleNames = collectMeshNames(rifle.group);
    const pistolNames = collectMeshNames(pistol.group);

    for (const part of ['port', 'boltCarrier', 'portCover', 'deflector', 'fwdAssist', 'chHandle']) {
      assert.equal(rifleNames.has(part), true, `rifle should include ${part}`);
      assert.equal(pistolNames.has(part), false, `pistol must exclude ${part}`);
    }

    assert.ok(rifleNames.has('redDotReticle'));
    assert.ok(rifle.laserBeam !== null);
    assert.ok(rifle.laserDot !== null);

    // Draw-call batching sanity check (down from 89 / 43 baseline)
    assert.ok(countMeshes(rifle.group) < 30, `expected <30 rifle meshes, got ${countMeshes(rifle.group)}`);
    assert.ok(countMeshes(pistol.group) < 15, `expected <15 pistol meshes, got ${countMeshes(pistol.group)}`);
  } finally {
    tf.dispose();
    restore();
  }
});

test('buildWeaponMesh includes holo reticle and both objective/ocular lenses on magnified scopes', () => {
  const restore = installHeadlessCanvasMock();
  const tf = new TextureFactory();
  try {
    const holo = buildWeaponMesh(
      'smg7_whisper',
      { optic: 'holo', muzzle: 'suppressor', barrel: 'cqb', underbarrel: 'none', magazine: 'fast_pull' },
      'matte_carbon',
      tf
    );
    const sniper = buildWeaponMesh(
      'sr_monolith8',
      { optic: 'sniper_var', muzzle: 'muzzle_brake', barrel: 'extended', underbarrel: 'none', magazine: 'extended' },
      'matte_carbon',
      tf
    );

    const holoNames = collectMeshNames(holo.group);
    const sniperNames = collectMeshNames(sniper.group);

    assert.equal(holoNames.has('holoReticle'), true);
    assert.equal(sniperNames.has('scopeObjectiveLens'), true);
    assert.equal(sniperNames.has('scopeOcularLens'), true);
  } finally {
    tf.dispose();
    restore();
  }
});

test('buildViewmodelRig builds articulated right hand fingers, cuff tab, knuckle guard, and muzzleSmoke', () => {
  const restore = installHeadlessCanvasMock();
  const tf = new TextureFactory();
  try {
    const vm = buildViewmodelRig(
      'ar41_vexor',
      { optic: 'red_dot', muzzle: 'standard', barrel: 'standard', underbarrel: 'vertical', magazine: 'standard' },
      'matte_carbon',
      tf,
      'helio'
    );
    const names = collectMeshNames(vm.root);
    for (const part of [
      'rCuffTab',
      'rKnuckle',
      'rFinger_0',
      'rFinger_1',
      'rFinger_2',
      'rThumb',
      'rTriggerFinger',
      'muzzleSmoke',
    ]) {
      assert.equal(names.has(part), true, `viewmodel missing ${part}`);
    }
    assert.equal(vm.muzzleSmoke.visible, false);
  } finally {
    tf.dispose();
    restore();
  }
});

test('TextureFactory caches floor materials, canvas textures, and tracks every shared material in O(1)', () => {
  const restore = installHeadlessCanvasMock();
  const tf = new TextureFactory();
  try {
    const f1 = tf.getFloorMaterial('concrete', 7, 7);
    const f2 = tf.getFloorMaterial('concrete', 8, 8);
    const f3 = tf.getFloorMaterial('concrete', 21, 21);
    assert.equal(f1, f2);
    assert.notEqual(f1, f3);

    const sharedMats: THREE.Material[] = [
      f1,
      tf.getCamoFabricMaterial('multicam'),
      tf.getWeaponMetalMaterial('anodized'),
      tf.getGirderSteelMaterial(),
      tf.getSkyscraperFacadeMaterial(0),
      tf.getBarrelMaterial('red_haz'),
      tf.getChainLinkMaterial(),
      tf.getGroundDecalMaterial('bay'),
      tf.getWorkbenchMatMaterial(),
      tf.getArmoryPegboardMaterial(),
      tf.getMolleWebbingMaterial(),
      tf.getDirectionalShadowMaterial(),
      tf.getContainerPlacardMaterial('MRDN-01'),
      tf.getPolymerMaterial(),
      tf.getRubberMaterial(),
      tf.getBrassMaterial(),
      tf.getOpticLensMaterial('coated', true),
      tf.getOpticLensMaterial('ruby', false),
      tf.getReticleMaterial('red_dot'),
      tf.getReticleMaterial('holo'),
      tf.getWeaponLightLensMaterial(),
      tf.getWeaponLightConeMaterial(),
      tf.getLaserMaterials().dot,
      tf.getLaserMaterials().beam,
      tf.getCuffMaterial(),
      tf.getKnuckleMaterial(),
      tf.getWatchDialMaterial(),
      tf.getMuzzleSmokeMaterial(),
    ];

    for (const mat of sharedMats) {
      assert.equal(tf.isSharedMaterial(mat), true, `material ${mat.type} not tracked in sharedMaterialSet`);
    }

    const unshared = new THREE.MeshBasicMaterial();
    assert.equal(tf.isSharedMaterial(unshared), false);
    unshared.dispose();

    assert.equal(tf.getWatchDialTexture(), tf.getWatchDialTexture());
    assert.equal(tf.getMuzzleFlashTexture(), tf.getMuzzleFlashTexture());
    assert.equal(tf.getBulletHoleTexture(), tf.getBulletHoleTexture());
    assert.equal(tf.getSmokePuffTexture(), tf.getSmokePuffTexture());
    assert.equal(tf.getSoftParticleTexture(), tf.getSoftParticleTexture());
  } finally {
    tf.dispose();
    restore();
  }
});
