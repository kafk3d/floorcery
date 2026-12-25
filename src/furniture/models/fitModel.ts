import * as THREE from 'three';

export type FitModelOptions = { w: number; d: number; h: number; elev?: number };

export function fitFurnitureModel(
  model: THREE.Object3D,
  { w, d, h, elev = 0 }: FitModelOptions,
): THREE.Group {
  if (![w, d, h].every((value) => Number.isFinite(value) && value > 0) || !Number.isFinite(elev))
    throw new Error('Model dimensions must be finite and positive.');
  const bounds = new THREE.Box3().setFromObject(model),
    size = bounds.getSize(new THREE.Vector3()),
    center = bounds.getCenter(new THREE.Vector3());
  if (
    bounds.isEmpty() ||
    ![size.x, size.y, size.z].every((value) => Number.isFinite(value) && value > 1e-6)
  )
    throw new Error('Model has no usable three-dimensional bounds.');
  const aligned = new THREE.Group();
  aligned.add(model);
  aligned.scale.set(w / 1000 / size.x, h / 1000 / size.y, d / 1000 / size.z);
  aligned.position.set(
    -center.x * aligned.scale.x,
    -bounds.min.y * aligned.scale.y,
    -center.z * aligned.scale.z,
  );
  const fitted = new THREE.Group();
  fitted.add(aligned);
  fitted.position.y = elev / 1000;
  return fitted;
}
