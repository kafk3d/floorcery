import type * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import bundledAssets from '../../catalog/bundledAssets.json' with { type: 'json' };
import { catalog } from '../../services/catalogIndex.ts';
import { rightsRecords } from '../../catalog/rights.ts';
import { canUseAsset } from '../../catalog/contracts.ts';
import type { Furniture } from '../../types/project.ts';
import type { CatalogItem } from '../../types/catalog.ts';
import { fitFurnitureModel } from './fitModel.ts';
type BundledAsset = { file: string };
type BundledCatalogItem = CatalogItem & { modelKey: string };
const loader = new GLTFLoader(),
  sources = new Map<string, Promise<THREE.Group>>(),
  instanceMaterials = new WeakMap<THREE.Object3D, Set<THREE.Material>>(),
  loading = new Set<string>();
export function bundledVariant(
  f: Pick<Furniture, 'catalogItemId' | 'type' | 'representationId' | 'catalogVersion'>,
): BundledCatalogItem | undefined {
  return catalog.find(
    (item) =>
      item.id === f.catalogItemId &&
      item.type === f.type &&
      item.representationId === f.representationId &&
      item.version === f.catalogVersion &&
      item.modelKey &&
      Object.hasOwn(bundledAssets, item.modelKey),
  ) as BundledCatalogItem | undefined;
}
export async function loadBundledFurniture(
  f: Pick<
    Furniture,
    | 'catalogItemId'
    | 'type'
    | 'representationId'
    | 'catalogVersion'
    | 'color'
    | 'w'
    | 'd'
    | 'h'
    | 'elev'
  >,
): Promise<THREE.Object3D> {
  const variant = bundledVariant(f);
  if (
    !variant ||
    !canUseAsset((rightsRecords as Record<string, unknown>)[variant.rightsId], 'hostedDisplay')
  )
    throw new Error('Bundled model is not approved for display.');
  const asset = (bundledAssets as Record<string, BundledAsset>)[variant.modelKey];
  if (!sources.has(variant.modelKey)) {
    loading.add(variant.modelKey);
    const request = loader
      .loadAsync(`${import.meta.env?.BASE_URL || '/'}${asset.file}`)
      .then((result) => result.scene)
      .catch((error) => {
        sources.delete(variant.modelKey);
        throw error;
      })
      .finally(() => loading.delete(variant.modelKey));
    sources.set(variant.modelKey, request);
  }
  const original = await sources.get(variant.modelKey)!,
    clone = original.clone(true),
    materials = new Set<THREE.Material>();
  clone.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    node.castShadow = node.receiveShadow = true;
    const materialList = Array.isArray((node as THREE.Mesh).material)
      ? ((node as THREE.Mesh).material as THREE.Material[])
      : [(node as THREE.Mesh).material as THREE.Material];
    const copies = materialList.map((material) => {
      const copy = material.clone() as THREE.MeshStandardMaterial;
      if (f.color && f.color !== variant.color)
        copy.color?.multiply(
          new (copy.color.constructor as new (color: string) => THREE.Color)(f.color),
        );
      materials.add(copy);
      return copy;
    });
    (node as THREE.Mesh).material = Array.isArray((node as THREE.Mesh).material)
      ? copies
      : copies[0];
  });
  const model = fitFurnitureModel(clone, {
    w: f.w,
    d: f.d,
    h: (f.h || variant.h) as number,
    elev: f.elev || 0,
  });
  instanceMaterials.set(model, materials);
  model.userData.bundledAsset = variant.modelKey;
  return model;
}
export function releaseBundledInstance(node: THREE.Object3D): void {
  const materials = instanceMaterials.get(node);
  if (!materials) return;
  for (const material of materials) material.dispose();
  instanceMaterials.delete(node);
}

export const bundledModelCacheStats = () => ({ entries: sources.size, pending: loading.size });
