import * as THREE from 'three';
import { serviceMounting } from './serviceTypes.js';

export function buildServicesFurniture(f) {
  const mounting = serviceMounting[f.type];
  if (!mounting) return null;
  const g = new THREE.Group(),
    w = f.w / 1000,
    d = f.d / 1000,
    h = (Number.isFinite(f.h) ? f.h : mounting.h) / 1000,
    e = (Number.isFinite(f.elev) ? f.elev : mounting.elev) / 1000;
  const plastic = new THREE.MeshStandardMaterial({ color: f.color || '#f4f3ef', roughness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2c2f2d', roughness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({
    color: '#c9ced1',
    roughness: 0.25,
    metalness: 0.8,
  });
  const glow = new THREE.MeshStandardMaterial({
    color: '#fff6dc',
    emissive: '#ffe9b0',
    emissiveIntensity: 0.6,
    roughness: 0.3,
  });
  const add = (a, b, c, x, y, z, material = plastic) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(a, 0.001), Math.max(b, 0.001), Math.max(c, 0.001)),
      material,
    );
    mesh.position.set(x, y + b / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const front = d / 2 - 0.001;
  if (mounting.ceiling) {
    add(w, h * 0.35, d, 0, e + h * 0.65, 0);
    add(w * 0.7, h * 0.65, d * 0.7, 0, e, 0, f.type === 'ceilinglight' ? glow : chrome);
  } else if (['waterpoint', 'drain'].includes(f.type)) {
    add(w, h, d, 0, e, 0, chrome);
    add(w * 0.5, h * 0.3, d * 0.5, 0, e + h * 0.7, 0, dark);
  } else {
    add(w, h, d, 0, e, 0);
    if (f.type === 'socket' || f.type === 'dataoutlet')
      for (const x of [-w * 0.18, w * 0.18])
        add(Math.min(0.008, w * 0.08), h * 0.18, 0.002, x, e + h * 0.41, front, dark);
    if (f.type === 'switch') add(w * 0.5, h * 0.55, 0.002, 0, e + h * 0.22, front, chrome);
    if (f.type === 'sconce') add(w * 0.8, h * 0.5, 0.002, 0, e + h * 0.25, front, glow);
  }
  return g;
}
