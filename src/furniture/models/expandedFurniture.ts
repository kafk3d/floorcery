import { buildEverydayFurniture } from './everydayFurniture.ts';
import { buildLeisureFurniture } from './leisureFurniture.ts';
import { buildServicesFurniture } from './servicesFurniture.ts';
import { buildStairFurniture } from './stairFurniture.ts';
import * as THREE from 'three';
import { expandedTypes } from './expandedTypes.ts';
import { fitFurnitureModel } from './fitModel.ts';
import type { Furniture } from '../../types/project.ts';
import type { FurnitureModelResult } from './everydayFurniture.ts';
export { expandedTypes } from './expandedTypes.ts';
export function buildExpandedFurniture(f: Furniture): FurnitureModelResult {
  if (!expandedTypes.includes(f.type)) return null;
  const everyday = buildEverydayFurniture(f);
  if (everyday) return everyday;
  const leisure = buildLeisureFurniture(f);
  if (leisure) return leisure;
  const service = buildServicesFurniture(f);
  if (service) return service;
  const stair = buildStairFurniture(f);
  if (stair) return stair;
  const g = new THREE.Group(),
    w = f.w / 1000,
    d = f.d / 1000,
    h = (f.h || 800) / 1000,
    e = (f.elev || 0) / 1000;
  const body = new THREE.MeshStandardMaterial({ color: f.color || '#e4e6df', roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: '#29312d', roughness: 0.55 });
  const metal = new THREE.MeshStandardMaterial({
    color: '#b8c0bb',
    roughness: 0.32,
    metalness: 0.7,
  });
  const top = new THREE.MeshStandardMaterial({ color: f.topColor || '#e8e4da', roughness: 0.4 });
  const add = (
    a: number,
    b: number,
    c: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material = body,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(a, 0.002), Math.max(b, 0.002), Math.max(c, 0.002)),
      material,
    );
    mesh.position.set(x, y + b / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const handle = (x: number, y: number, length: number = 0.12): THREE.Mesh =>
    add(length, 0.012, 0.02, x, y, d / 2 + 0.012, metal);
  const feet = (height: number = 0.12): void => {
    for (const x of [-w * 0.4, w * 0.4])
      for (const z of [-d * 0.36, d * 0.36]) add(0.035, height, 0.035, x, e, z, dark);
  };
  const port = (radius: number, x: number, y: number, z: number): void => {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.012, 28), dark);
    disc.rotation.x = Math.PI / 2;
    disc.position.set(x, y, z);
    g.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.012, 8, 32), metal);
    ring.position.copy(disc.position);
    ring.position.z += 0.008;
    g.add(ring);
  };
  switch (f.type) {
    case 'freezer':
      add(w, h - 0.03, d, 0, e + 0.03, 0);
      add(w - 0.03, h - 0.09, 0.018, 0, e + 0.06, d / 2 + 0.01, top);
      handle(-w * 0.32, e + h * 0.68, 0.035);
      for (let i = 1; i < 4; i++)
        add(w * 0.82, 0.004, 0.006, 0, e + (h * i) / 4, d / 2 + 0.024, metal);
      break;
    case 'chestfreezer':
      add(w, h - 0.05, d, 0, e, 0);
      add(w + 0.012, 0.05, d + 0.012, 0, e + h - 0.05, 0, top);
      add(w * 0.3, 0.025, 0.02, 0, e + h - 0.06, d / 2 + 0.015, dark);
      for (let i = 0; i < 5; i++)
        add(0.045, 0.004, 0.008, -w * 0.35, e + 0.08 + i * 0.02, d / 2 + 0.006, metal);
      break;
    case 'microwave':
    case 'oven':
      add(w, h, d, 0, e, 0);
      add(w * 0.72, h * 0.68, 0.008, -w * 0.08, e + h * 0.12, d / 2 + 0.006, dark);
      add(w * 0.63, h * 0.5, 0.005, -w * 0.08, e + h * 0.18, d / 2 + 0.012, metal);
      handle(-w * 0.08, e + h * 0.83, w * 0.62);
      add(w * 0.13, 0.035, 0.01, w * 0.4, e + h * 0.74, d / 2 + 0.01, dark);
      if (f.type === 'oven')
        for (const x of [-w * 0.3, w * 0.3]) port(0.018, x, e + h * 0.93, d / 2 + 0.012);
      break;
    case 'cooktop':
      add(w, h, d, 0, e, 0, dark);
      for (const x of [-w * 0.25, w * 0.25])
        for (const z of [-d * 0.24, d * 0.24]) {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(Math.min(w * 0.15, d * 0.17), 0.003, 6, 36),
            metal,
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(x, e + h + 0.002, z);
          g.add(ring);
        }
      break;
    case 'extractor':
      add(w, 0.07, d, 0, e, 0, metal);
      add(w * 0.32, h - 0.07, d * 0.45, 0, e + 0.07, -d * 0.2, metal);
      add(w * 0.8, 0.012, d * 0.7, 0, e - 0.012, 0, dark);
      break;
    case 'laundrytower':
      for (let i = 0; i < 2; i++) {
        const bottom = e + (i * h) / 2;
        add(w, h / 2 - 0.012, d, 0, bottom, 0);
        add(w * 0.88, 0.06, 0.012, 0, bottom + h * 0.42, d / 2 + 0.008, top);
        port(Math.min(w, d) * 0.25, 0, bottom + h * 0.22, d / 2 + 0.015);
        add(w * 0.2, 0.018, 0.01, w * 0.22, bottom + h * 0.44, d / 2 + 0.017, dark);
      }
      break;
    case 'basecabinet':
    case 'uppercabinet':
    case 'tallcabinet': {
      const plinth = f.type === 'uppercabinet' ? 0 : 0.1;
      add(w - 0.02, h - plinth, d - 0.02, 0, e + plinth, 0);
      if (plinth) add(w - 0.04, plinth, d - 0.08, 0, e, 0, dark);
      if (f.type === 'basecabinet') add(w + 0.02, 0.035, d + 0.025, 0, e + h - 0.035, 0, top);
      if (f.drawers) {
        for (let i = 1; i < 4; i++) {
          add(w - 0.02, 0.004, 0.018, 0, e + plinth + ((h - plinth) * i) / 4, d / 2);
          handle(0, e + plinth + ((h - plinth) * (i - 0.45)) / 4, w * 0.45);
        }
      } else {
        const count = w > 0.65 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const x = -w / 2 + (w * (i + 0.5)) / count;
          add(w / count - 0.008, h - plinth - 0.05, 0.02, x, e + plinth + 0.015, d / 2);
          handle(
            x,
            e + (f.type === 'uppercabinet' ? 0.05 : h - 0.12),
            Math.min((w / count) * 0.4, 0.2),
          );
        }
      }
      break;
    }
    case 'ottoman':
      feet(0.08);
      add(w, h - 0.08, d, 0, e + 0.08, 0);
      add(w + 0.012, 0.04, d + 0.012, 0, e + h - 0.04, 0, top);
      break;
    case 'console':
      feet(h - 0.07);
      add(w, 0.07, d, 0, e + h - 0.07, 0, top);
      add(w * 0.9, 0.025, d * 0.8, 0, e + 0.18, 0);
      break;
    case 'shelfunit':
      for (const x of [-w * 0.48, w * 0.48])
        for (const z of [-d * 0.44, d * 0.44]) add(0.025, h, 0.025, x, e, z, dark);
      for (let i = 0; i < 5; i++) add(w, 0.025, d, 0, e + ((h - 0.025) * i) / 4, 0, top);
      break;
    case 'showertray':
      add(w, h, d, 0, e, 0);
      add(w * 0.93, 0.005, d * 0.91, 0, e + h, 0, top);
      add(w * 0.22, 0.006, 0.035, 0, e + h + 0.005, -d * 0.35, metal);
      break;
    case 'bathscreen': {
      const glass = new THREE.MeshPhysicalMaterial({
        color: f.color || '#c5dbd4',
        roughness: 0.08,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      add(w, h, d, 0, e, 0, glass);
      for (const x of [-w / 2, w / 2]) add(0.02, h, 0.03, x, e, 0, metal);
      break;
    }
  }
  g.userData.expandedType = f.type;
  return fitFurnitureModel(g, { w: f.w, d: f.d, h: f.h || 800, elev: f.elev || 0 });
}
