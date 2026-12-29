import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { disposeObjectTree, markSharedMaterial } from './Disposal';

test('disposeObjectTree disposes unique geometries/materials while preserving shared materials', () => {
  const group = new THREE.Group();

  const sharedMat = markSharedMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff }));
  const uniqueMat = new THREE.MeshStandardMaterial({ color: 0xffaa00 });

  let sharedDisposed = false;
  let uniqueDisposed = false;
  let geomADisposed = false;
  let geomBDisposed = false;

  sharedMat.addEventListener('dispose', () => {
    sharedDisposed = true;
  });
  uniqueMat.addEventListener('dispose', () => {
    uniqueDisposed = true;
  });

  const geomA = new THREE.BoxGeometry(1, 1, 1);
  const geomB = new THREE.SphereGeometry(0.5, 8, 8);
  geomA.addEventListener('dispose', () => {
    geomADisposed = true;
  });
  geomB.addEventListener('dispose', () => {
    geomBDisposed = true;
  });

  const mesh1 = new THREE.Mesh(geomA, sharedMat);
  const mesh2 = new THREE.Mesh(geomB, uniqueMat);
  const mesh3 = new THREE.Mesh(geomA, sharedMat); // intentionally shares geomA & sharedMat

  group.add(mesh1, mesh2, mesh3);

  const stats = disposeObjectTree(group);
  assert.equal(stats.geometriesDisposed, 2);
  assert.equal(stats.materialsDisposed, 1);
  assert.equal(geomADisposed, true);
  assert.equal(geomBDisposed, true);
  assert.equal(uniqueDisposed, true);
  assert.equal(sharedDisposed, false);
});
