import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type { Furniture } from '../../types/project.ts';
import { getModel } from './modelStore.ts';

type ModelCacheEntry = { scene: THREE.Object3D; height: number };

const loader = new GLTFLoader();
const MAX_CACHED_MODELS = 8;
const pending = new Map<string, Promise<ModelCacheEntry>>();
const cache = new Map<string, ModelCacheEntry>();

export function parseGLB(blob: Blob): Promise<THREE.Object3D> {
  return new Promise<THREE.Object3D>(async (resolve, reject) => {
    try {
      const buffer = await blob.arrayBuffer();
      loader.parse(buffer, '', (gltf) => resolve(gltf.scene), reject);
    } catch (error) {
      reject(error);
    }
  });
}

async function sourceFor(id: string | undefined): Promise<ModelCacheEntry> {
  if (!id) throw new Error('Furniture is missing its model ID');
  if (cache.has(id)) {
    const entry = cache.get(id)!;
    cache.delete(id);
    cache.set(id, entry);
    return entry;
  }
  if (pending.has(id)) return pending.get(id)!;
  const promise = (async () => {
    const asset = await getModel(id);
    if (!asset?.blob)
      throw new Error('GLB model not found: ' + id + '，Import it again through the model manager');
    const scene = await parseGLB(asset.blob);
    const bounds = new THREE.Box3().setFromObject(scene);
    if (
      bounds.isEmpty() ||
      !Number.isFinite(bounds.min.x) ||
      bounds.getSize(new THREE.Vector3()).lengthSq() <= 1e-12
    ) {
      throw new Error('GLB The model has no valid geometry');
    }
    const entry = { scene, height: asset.height };
    cache.set(id, entry);
    while (cache.size > MAX_CACHED_MODELS) cache.delete(cache.keys().next().value as string);
    return entry;
  })();
  pending.set(id, promise);
  try {
    return await promise;
  } finally {
    pending.delete(id);
  }
}

export function invalidateModelCache(id?: string): void {
  if (id) cache.delete(id);
  else cache.clear();
}
export const modelCacheStats = (): { entries: number; pending: number; limit: number } => ({
  entries: cache.size,
  pending: pending.size,
  limit: MAX_CACHED_MODELS,
});

export async function loadCustomFurniture(
  f: Pick<Furniture, 'type' | 'modelAssetId' | 'w' | 'd' | 'h' | 'modelHeight'>,
): Promise<THREE.Object3D> {
  const entry = await sourceFor(f.modelAssetId);
  const model = SkeletonUtils.clone(entry.scene);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  if (
    !Number.isFinite(size.x) ||
    !Number.isFinite(size.y) ||
    !Number.isFinite(size.z) ||
    Math.max(size.x, size.y, size.z) <= 0
  )
    throw new Error('The model has no valid geometry');
  const width = Number(f.w) || 1000;
  const depth = Number(f.d) || Number(f.h) || 1000;
  const scaleX = width / 1000 / Math.max(0.001, size.x);
  const scaleZ = depth / 1000 / Math.max(0.001, size.z);
  const uniform = Math.min(scaleX, scaleZ);
  const desiredHeight = (Number(f.modelHeight) || Number(entry.height) || 1000) / 1000;
  const scaleY = desiredHeight / Math.max(0.001, size.y);
  model.scale.set(uniform, scaleY, uniform);
  model.position.set(-center.x * uniform, -box.min.y * scaleY, -center.z * uniform);
  model.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return model;
}
