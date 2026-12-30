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

test('disposeObjectTree cleans up nested bench and weapon hierarchies without disposing shared materials', () => {
  const benchGroup = new THREE.Group();
  const subGroup = new THREE.Group();
  const sharedMat = markSharedMaterial(new THREE.MeshStandardMaterial({ color: 0x222222 }));
  const uniqueMatA = new THREE.MeshStandardMaterial({ color: 0xc8a454 });
  const uniqueMatB = new THREE.MeshBasicMaterial({ color: 0xfff1d6 });

  const disposedNames: string[] = [];
  sharedMat.addEventListener('dispose', () => disposedNames.push('sharedMat'));
  uniqueMatA.addEventListener('dispose', () => disposedNames.push('uniqueMatA'));
  uniqueMatB.addEventListener('dispose', () => disposedNames.push('uniqueMatB'));

  const g1 = new THREE.BoxGeometry(1, 0.1, 1);
  const g2 = new THREE.CylinderGeometry(0.1, 0.1, 0.2, 6);
  const g3 = new THREE.PlaneGeometry(1, 1);
  g1.addEventListener('dispose', () => disposedNames.push('g1'));
  g2.addEventListener('dispose', () => disposedNames.push('g2'));
  g3.addEventListener('dispose', () => disposedNames.push('g3'));

  benchGroup.add(new THREE.Mesh(g1, sharedMat));
  subGroup.add(new THREE.Mesh(g2, uniqueMatA), new THREE.Mesh(g3, uniqueMatB));
  benchGroup.add(subGroup);

  const stats = disposeObjectTree(benchGroup);
  assert.equal(stats.geometriesDisposed, 3);
  assert.equal(stats.materialsDisposed, 2);
  assert.equal(disposedNames.includes('sharedMat'), false);
  assert.equal(disposedNames.includes('uniqueMatA'), true);
  assert.equal(disposedNames.includes('uniqueMatB'), true);
  assert.equal(disposedNames.includes('g1'), true);
  assert.equal(disposedNames.includes('g2'), true);
  assert.equal(disposedNames.includes('g3'), true);
});

