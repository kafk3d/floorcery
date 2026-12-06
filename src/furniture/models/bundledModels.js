import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import bundledAssets from '../../catalog/bundledAssets.json' with { type: 'json' };
import { catalog } from '../../services/catalogIndex.js';
import { rightsRecords } from '../../catalog/rights.js';
import { canUseAsset } from '../../catalog/contracts.js';
import { fitFurnitureModel } from './fitModel.js';
const loader = new GLTFLoader(),
  sources = new Map(),
  instanceMaterials = new WeakMap(),
  loading = new Set();
export function bundledVariant(f) {
  return catalog.find(
    (item) =>
      item.id === f.catalogItemId &&
      item.type === f.type &&
      item.representationId === f.representationId &&
      item.version === f.catalogVersion &&
      item.modelKey &&
      Object.hasOwn(bundledAssets, item.modelKey),
  );
}
export async function loadBundledFurniture(f) {
  const variant = bundledVariant(f);
  if (!variant || !canUseAsset(rightsRecords[variant.rightsId], 'hostedDisplay'))
    throw new Error('Bundled model is not approved for display.');
  const asset = bundledAssets[variant.modelKey];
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
  const original = await sources.get(variant.modelKey),
    clone = original.clone(true),
    materials = new Set();
  clone.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = node.receiveShadow = true;
    const materialList = Array.isArray(node.material) ? node.material : [node.material];
    const copies = materialList.map((material) => {
      const copy = material.clone();
      if (f.color && f.color !== variant.color)
        copy.color?.multiply(new copy.color.constructor(f.color));
      materials.add(copy);
      return copy;
    });
    node.material = Array.isArray(node.material) ? copies : copies[0];
  });
  const model = fitFurnitureModel(clone, {
    w: f.w,
    d: f.d,
    h: f.h || variant.h,
    elev: f.elev || 0,
  });
  instanceMaterials.set(model, materials);
  model.userData.bundledAsset = variant.modelKey;
  return model;
}
export function releaseBundledInstance(node) {
  const materials = instanceMaterials.get(node);
  if (!materials) return;
  for (const material of materials) material.dispose();
  instanceMaterials.delete(node);
}

export const bundledModelCacheStats = () => ({ entries: sources.size, pending: loading.size });
