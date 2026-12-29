import * as THREE from 'three';

export type SharedMaterialPredicate = (mat: THREE.Material) => boolean;

/**
 * Recursively disposes geometries and non-shared materials inside an Object3D tree.
 * Shared/cached materials (and textures owned by TextureFactory) are skipped so
 * map reloads and match restarts free per-instance GPU buffers without corrupting caches.
 */
export function disposeObjectTree(
  root: THREE.Object3D | null | undefined,
  isSharedMaterial: SharedMaterialPredicate = (m) => Boolean(m.userData?.shared),
  disposeOwnTextures = false
): { geometriesDisposed: number; materialsDisposed: number } {
  let geometriesDisposed = 0;
  let materialsDisposed = 0;
  if (!root) return { geometriesDisposed, materialsDisposed };

  const seenGeoms = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    const anyObj = obj as THREE.Mesh & THREE.LineSegments & THREE.Points;
    if (anyObj.geometry && anyObj.geometry instanceof THREE.BufferGeometry && !seenGeoms.has(anyObj.geometry)) {
      seenGeoms.add(anyObj.geometry);
      anyObj.geometry.dispose();
      geometriesDisposed++;
    }

    const rawMat = anyObj.material;
    if (!rawMat) return;
    const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat) || isSharedMaterial(mat)) continue;
      seenMats.add(mat);

      if (disposeOwnTextures) {
        const std = mat as THREE.MeshStandardMaterial;
        const maps: Array<THREE.Texture | null | undefined> = [
          std.map,
          std.normalMap,
          std.roughnessMap,
          std.metalnessMap,
          std.bumpMap,
          std.emissiveMap,
          std.aoMap,
          std.alphaMap,
        ];
        for (const tex of maps) {
          if (tex && !tex.userData?.shared) {
            tex.dispose();
          }
        }
      }

      mat.dispose();
      materialsDisposed++;
    }
  });

  return { geometriesDisposed, materialsDisposed };
}

/**
 * Marks a Three.js material as owned by a shared cache so group disposal skips it.
 */
export function markSharedMaterial<T extends THREE.Material>(mat: T): T {
  mat.userData = { ...(mat.userData ?? {}), shared: true };
  return mat;
}
