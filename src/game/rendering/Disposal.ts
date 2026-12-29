import * as THREE from 'three';

export type SharedMaterialPredicate = (mat: THREE.Material) => boolean;

export interface DisposalResult {
  geometriesDisposed: number;
  materialsDisposed: number;
  texturesDisposed: number;
}

/**
 * Recursively disposes geometries, non-shared materials, instanced buffers,
 * skeleton bone textures, and (optionally) owned textures inside an Object3D tree.
 */
export function disposeObjectTree(
  root: THREE.Object3D | null | undefined,
  isSharedMaterial: SharedMaterialPredicate = (m) => Boolean(m.userData?.shared),
  disposeOwnTextures = false
): DisposalResult {
  let geometriesDisposed = 0;
  let materialsDisposed = 0;
  let texturesDisposed = 0;
  if (!root) return { geometriesDisposed, materialsDisposed, texturesDisposed };

  const seenGeoms = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  const seenSkeletons = new Set<THREE.Skeleton>();

  root.traverse((obj) => {
    const anyObj = obj as THREE.Mesh & THREE.LineSegments & THREE.Points;

    if (
      anyObj.geometry &&
      anyObj.geometry instanceof THREE.BufferGeometry &&
      !isSharedGeometry(anyObj.geometry) &&
      typeof anyObj.geometry.dispose === 'function' &&
      !seenGeoms.has(anyObj.geometry)
    ) {
      seenGeoms.add(anyObj.geometry);
      anyObj.geometry.dispose();
      geometriesDisposed++;
    }

    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      const inst = obj as THREE.InstancedMesh;
      if (typeof inst.dispose === 'function') {
        inst.dispose();
      }
    }

    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const skinned = obj as THREE.SkinnedMesh;
      if (skinned.skeleton && !seenSkeletons.has(skinned.skeleton)) {
        seenSkeletons.add(skinned.skeleton);
        skinned.skeleton.dispose();
      }
    }

    const rawMat = anyObj.material;
    if (!rawMat) return;
    const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat) || isSharedMaterial(mat)) continue;
      seenMats.add(mat);

      if (disposeOwnTextures) {
        const phys = mat as THREE.MeshPhysicalMaterial;
        const phong = mat as THREE.MeshPhongMaterial;
        const maps: Array<THREE.Texture | null | undefined> = [
          phys.map,
          phys.normalMap,
          phys.roughnessMap,
          phys.metalnessMap,
          phys.bumpMap,
          phys.emissiveMap,
          phys.aoMap,
          phys.alphaMap,
          phys.envMap,
          phys.lightMap,
          phys.displacementMap,
          phong.specularMap,
          phys.specularColorMap,
          phys.specularIntensityMap,
          phys.clearcoatMap,
          phys.clearcoatRoughnessMap,
          phys.clearcoatNormalMap,
          phys.sheenColorMap,
          phys.transmissionMap,
          phys.iridescenceMap,
          phys.thicknessMap,
        ];
        for (const tex of maps) {
          if (tex && !tex.userData?.shared && !seenTex.has(tex)) {
            seenTex.add(tex);
            tex.dispose();
            texturesDisposed++;
          }
        }
      }

      mat.dispose();
      materialsDisposed++;
    }
  });

  return { geometriesDisposed, materialsDisposed, texturesDisposed };
}

/**
 * Marks a Three.js material as owned by a shared cache so group disposal skips it.
 */
export function markSharedMaterial<T extends THREE.Material>(mat: T): T {
  mat.userData = { ...(mat.userData ?? {}), shared: true };
  return mat;
}

/**
 * Marks a Three.js BufferGeometry as shared so group disposal skips it.
 */
export function markSharedGeometry<T extends THREE.BufferGeometry>(geom: T): T {
  geom.userData = { ...(geom.userData ?? {}), shared: true };
  return geom;
}

/**
 * Returns true if a BufferGeometry has been marked as shared.
 */
export function isSharedGeometry(geom: THREE.BufferGeometry | null | undefined): boolean {
  return Boolean(geom?.userData?.shared);
}

/**
 * Marks a Three.js Texture as shared so owned-texture disposal skips it.
 */
export function markSharedTexture<T extends THREE.Texture>(tex: T): T {
  tex.userData = { ...(tex.userData ?? {}), shared: true };
  return tex;
}
