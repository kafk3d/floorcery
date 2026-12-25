import { leisureTypes } from './expandedTypes.ts';
import * as THREE from 'three';
import { heightDefaults } from '../../models/furnitureSpec.ts';
import { fitFurnitureModel } from './fitModel.ts';
import type { FurnitureModelInput, FurnitureModelResult } from './everydayFurniture.ts';

export function buildLeisureFurniture(f: FurnitureModelInput): FurnitureModelResult {
  if (!leisureTypes.includes(f.type)) return null;
  const g = new THREE.Group(),
    w = f.w / 1000,
    d = f.d / 1000,
    h = (f.h || heightDefaults[f.type]) / 1000;
  const material = (
    color: string,
    roughness: number = 0.55,
    metalness: number = 0,
  ): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const body = material(f.color || '#778371'),
    dark = material('#29312d'),
    ivory = material('#eee9dd'),
    metal = material('#a6b0a8', 0.3, 0.7),
    brass = material('#c6ab70', 0.38, 0.6),
    wood = material('#aa8662'),
    felt = material('#668366', 0.95);
  const mesh = (
    geometry: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const part = new THREE.Mesh(geometry, mat);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = true;
    g.add(part);
    return part;
  };
  const box = (
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    mat: THREE.Material = body,
  ): THREE.Mesh =>
    mesh(new THREE.BoxGeometry(a * w, b * h, c * d), mat, x * w, (y + b / 2) * h, z * d);
  const disc = (
    x: number,
    y: number,
    z: number,
    radius: number,
    depth: number,
    mat: THREE.Material = metal,
  ): THREE.Mesh =>
    mesh(new THREE.CylinderGeometry(radius, radius, depth, 32), mat, x * w, y * h, z * d);
  const rod = (
    a: [number, number, number],
    b: [number, number, number],
    radius: number = 0.012,
    mat: THREE.Material = metal,
  ): void => {
    const start = new THREE.Vector3(a[0] * w, a[1] * h, a[2] * d),
      end = new THREE.Vector3(b[0] * w, b[1] * h, b[2] * d),
      delta = end.clone().sub(start);
    const part = mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 10), mat, 0, 0, 0);
    part.position.copy(start.add(end).multiplyScalar(0.5));
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
  };
  const legs = (
    height: number,
    xs: number[] = [-0.42, 0.42],
    zs: number[] = [-0.36, 0.36],
  ): void => {
    for (const x of xs) for (const z of zs) box(x, 0, z, 0.035, height, 0.05, dark);
  };
  const tripod = (x: number, y: number, z: number): void => {
    rod([x, 0.05, z], [x, y, z]);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      rod([x, 0.2, z], [x + Math.cos(a) * 0.12, 0.008, z + Math.sin(a) * 0.13]);
    }
  };
  const keyboard = (y: number, z: number, depth: number, count: number = 36): void => {
    for (let i = 0; i < count; i++) {
      const x = -0.44 + ((i + 0.5) * 0.88) / count;
      box(x, y, z, 0.88 / count - 0.002, 0.018, depth, ivory);
      if (![2, 6].includes(i % 7) && i < count - 1)
        box(x + 0.44 / count, y + 0.018, z - depth * 0.2, 0.014, 0.018, depth * 0.6, dark);
    }
  };
  switch (f.type) {
    case 'grandpiano': {
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, d * 0.34);
      shape.lineTo(-w / 2, -d * 0.32);
      shape.bezierCurveTo(-w * 0.48, -d * 0.62, -w * 0.12, -d * 0.48, -w * 0.04, -d * 0.36);
      shape.bezierCurveTo(w * 0.17, -d * 0.16, -w * 0.03, -d * 0.06, w / 2, d * 0.06);
      shape.lineTo(w / 2, d * 0.34);
      shape.closePath();
      const shell = mesh(
        new THREE.ExtrudeGeometry(shape, {
          depth: h * 0.2,
          bevelEnabled: false,
          curveSegments: 28,
        }),
        body,
        0,
        h,
        0,
      );
      shell.rotation.x = Math.PI / 2;
      for (const [x, z] of [
        [-0.4, -0.28],
        [-0.4, 0.27],
        [0.4, 0.27],
      ]) {
        box(x, 0.02, z, 0.055, 0.78, 0.05, dark);
        disc(x, 0.025, z, 0.025, 0.025, brass);
      }
      box(0, 0.62, 0.4, 1, 0.07, 0.2, dark);
      keyboard(0.69, 0.41, 0.15, 44);
      box(0, 0.81, 0.3, 0.96, 0.03, 0.025, brass);
      box(0, 0.05, 0.2, 0.15, 0.025, 0.15, brass);
      break;
    }
    case 'digitalpiano':
      box(0, 0.88, -0.28, 1, 0.12, 0.44, dark);
      keyboard(1, -0.19, 0.23, 44);
      for (const x of [-0.45, 0.45]) box(x, 0, -0.3, 0.035, 0.88, 0.38, body);
      box(0, 0.12, -0.35, 0.9, 0.12, 0.05, body);
      box(0, 0.04, -0.15, 0.16, 0.025, 0.13, metal);
      box(0, 0.54, 0.34, 0.46, 0.07, 0.32, body);
      legs(0.54, [-0.18, 0.18], [0.24, 0.44]);
      break;
    case 'synthesizer':
      box(0, 0.9, -0.08, 1, 0.07, 0.8, body);
      keyboard(0.97, 0.08, 0.4, 28);
      box(0.2, 0.97, -0.28, 0.17, 0.01, 0.13, dark);
      for (const x of [-0.36, -0.25, -0.14]) disc(x, 0.99, -0.3, 0.014, 0.02, dark);
      for (const z of [-0.32, 0.3]) {
        rod([-0.37, 0.02, z], [0.37, 0.9, z], 0.02, dark);
        rod([0.37, 0.02, z], [-0.37, 0.9, z], 0.02, dark);
      }
      break;
    case 'drumkit':
    case 'electronicdrums': {
      const electronic = f.type === 'electronicdrums';
      if (electronic) {
        for (const x of [-0.35, 0.35]) {
          rod([x, 0.02, 0.25], [x, 0.62, -0.15], 0.025, dark);
          rod([x, 0.62, -0.15], [0, 0.62, -0.15], 0.025, dark);
        }
        box(0, 0.02, -0.1, 0.16, 0.18, 0.08, dark);
      } else {
        const kick = disc(0, 0.24, -0.28, w * 0.16, d * 0.28, body);
        kick.rotation.x = Math.PI / 2;
        const head = disc(0, 0.24, -0.425, w * 0.15, 0.012, ivory);
        head.rotation.x = Math.PI / 2;
        for (const x of [-0.14, 0.14]) rod([x, 0.16, -0.23], [x * 1.4, 0.01, -0.35]);
      }
      for (const [x, z, r, y] of [
        [-0.16, -0.12, 0.11, 0.58],
        [0.13, -0.12, 0.12, 0.62],
        [-0.27, 0.2, 0.13, 0.44],
        [0.28, 0.22, 0.15, 0.42],
      ]) {
        tripod(x, y, z);
        disc(x, y, z, w * r, h * (electronic ? 0.035 : 0.2), electronic ? dark : body);
        disc(x, y + (electronic ? 0.02 : 0.105), z, w * r * 0.96, 0.012, electronic ? body : ivory);
        if (!electronic)
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            rod(
              [x + Math.cos(a) * r, y - 0.08, z + (Math.sin(a) * r * w) / d],
              [x + Math.cos(a) * r, y + 0.09, z + (Math.sin(a) * r * w) / d],
              0.006,
            );
          }
      }
      for (const [x, z, y] of [
        [-0.35, -0.3, 0.92],
        [0.35, -0.32, 0.98],
        [-0.4, 0.03, 0.7],
      ]) {
        tripod(x, y, z);
        disc(x, y, z, w * 0.105, 0.012, electronic ? dark : brass);
        disc(x, y + 0.008, z, w * 0.025, 0.016, electronic ? body : brass);
      }
      tripod(0, 0.3, 0.4);
      disc(0, 0.32, 0.4, w * 0.085, 0.06, dark);
      break;
    }
    case 'electricguitar':
    case 'acousticguitar': {
      const acoustic = f.type === 'acousticguitar',
        shape = new THREE.Shape();
      shape.moveTo(0, h * 0.48);
      shape.bezierCurveTo(-w * 0.42, h * 0.56, -w * 0.18, h * 0.34, -w * 0.32, h * 0.28);
      shape.bezierCurveTo(-w * 0.62, h * 0.02, w * 0.62, h * 0.02, w * 0.32, h * 0.28);
      shape.bezierCurveTo(w * 0.18, h * 0.34, w * 0.42, h * 0.56, 0, h * 0.48);
      const thickness = d * (acoustic ? 0.28 : 0.12);
      mesh(
        new THREE.ExtrudeGeometry(shape, {
          depth: thickness,
          bevelEnabled: false,
          curveSegments: 24,
        }),
        body,
        0,
        0,
        -thickness / 2,
      );
      box(0, 0.4, 0.02, 0.1, 0.49, 0.07, wood);
      box(0, 0.89, 0.02, 0.16, 0.11, 0.08, body);
      const face = thickness / d / 2 + 0.01;
      if (acoustic) {
        const hole = disc(0, 0.34, face, w * 0.095, 0.008, dark);
        hole.rotation.x = Math.PI / 2;
      } else for (const y of [0.25, 0.34]) box(0, y, face, 0.28, 0.025, 0.02, ivory);
      box(0, 0.18, face, 0.32, 0.025, 0.02, dark);
      for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 0.014;
        rod([x, 0.2, face + 0.015], [x, 0.94, face + 0.015], 0.0008, metal);
      }
      for (let i = 0; i < 12; i++) box(0, 0.48 + i * 0.03, 0.065, 0.1, 0.002, 0.005, metal);
      for (const x of [-0.45, 0.45]) rod([0, 0.08, -0.08], [x, 0.008, 0.44], 0.015, dark);
      rod([0, 0.008, -0.48], [0, 0.63, -0.12], 0.015, dark);
      rod([-0.2, 0.14, 0.17], [0.2, 0.14, 0.17], 0.018, dark);
      break;
    }
    case 'guitaramplifier':
      legs(0.06);
      box(0, 0.06, 0, 1, 0.9, 1, dark);
      box(0, 0.13, 0.502, 0.89, 0.66, 0.012, body);
      for (const x of [-0.23, 0.23]) {
        const speaker = disc(x, 0.45, 0.514, w * 0.18, 0.008, dark);
        speaker.rotation.x = Math.PI / 2;
      }
      for (let i = 0; i < 17; i++) box(-0.43 + i * 0.054, 0.15, 0.525, 0.004, 0.6, 0.004, metal);
      for (let i = 0; i < 6; i++) {
        const knob = disc(-0.33 + i * 0.12, 0.87, 0.52, 0.014, 0.016, brass);
        knob.rotation.x = Math.PI / 2;
      }
      box(0, 0.97, 0, 0.28, 0.03, 0.09, metal);
      break;
    case 'djtable':
    case 'studiodesk': {
      const studio = f.type === 'studiodesk',
        level = studio ? 0.58 : 0.82;
      legs(level);
      box(0, level, 0, 1, 0.05, 1, body);
      if (studio) {
        box(0, level + 0.04, -0.2, 0.035, 0.13, 0.1, metal);
        box(0, 0.73, -0.25, 0.43, 0.25, 0.04, dark);
        box(0, 0.75, -0.226, 0.39, 0.2, 0.008, material('#91a9a0'));
        for (const x of [-0.35, 0.35]) {
          box(x, level + 0.05, -0.3, 0.16, 0.31, 0.3, dark);
          for (const [y, r] of [
            [0.73, 0.055],
            [0.86, 0.025],
          ]) {
            const speaker = disc(x, y, -0.143, w * r, 0.01, metal);
            speaker.rotation.x = Math.PI / 2;
          }
        }
        box(0, level + 0.05, 0.24, 0.4, 0.016, 0.18, ivory);
        for (let i = 0; i < 3; i++)
          box(0, level + 0.068, 0.19 + i * 0.05, 0.36, 0.003, 0.005, dark);
      } else {
        for (const x of [-0.28, 0.28]) {
          box(x, 0.87, 0, 0.34, 0.05, 0.78, dark);
          disc(x, 0.935, 0.03, w * 0.13, 0.015, metal);
          disc(x, 0.945, 0.03, w * 0.09, 0.012, dark);
          rod([x + 0.13, 0.95, -0.25], [x + 0.06, 0.95, 0.1], 0.008, brass);
        }
        box(0, 0.87, 0, 0.17, 0.07, 0.7, dark);
        for (const x of [-0.045, 0, 0.045]) {
          box(x, 0.943, 0.08, 0.005, 0.005, 0.3, metal);
          box(x, 0.95, 0.12, 0.025, 0.014, 0.04, ivory);
          for (const z of [-0.25, -0.12]) disc(x, 0.96, z, 0.012, 0.025, metal);
        }
      }
      break;
    }
    case 'musicstand':
      tripod(0, 0.78, 0);
      box(0, 0.67, -0.08, 1, 0.33, 0.04, dark).rotation.x = -0.25;
      box(0, 0.67, 0, 1, 0.025, 0.22, metal);
      box(0, 0.74, 0.02, 0.75, 0.2, 0.008, ivory).rotation.x = -0.25;
      break;
    case 'pooltable':
      legs(0.73, [-0.36, 0.36], [-0.32, 0.32]);
      box(0, 0.72, 0, 1, 0.19, 1, wood);
      box(0, 0.91, 0, 0.9, 0.035, 0.82, felt);
      for (const z of [-0.46, 0.46]) box(0, 0.91, z, 1, 0.09, 0.08, body);
      for (const x of [-0.47, 0.47]) box(x, 0.91, 0, 0.06, 0.09, 1, body);
      for (const x of [-0.445, 0, 0.445])
        for (const z of [-0.4, 0.4]) disc(x, 0.952, z, 0.045, 0.016, dark);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j <= i; j++)
          mesh(
            new THREE.SphereGeometry(0.028, 12, 8),
            j % 2 ? ivory : brass,
            (-0.22 + i * 0.023) * w,
            h * 0.945 + 0.028,
            (j - i / 2) * 0.06,
          );
      break;
    case 'tabletennis':
      legs(0.93, [-0.32, 0.32], [-0.36, 0.36]);
      box(0, 0.93, 0, 1, 0.045, 1, body);
      for (const z of [-0.485, 0, 0.485]) box(0, 0.977, z, 0.98, 0.003, 0.008, ivory);
      for (const x of [-0.49, 0.49]) box(x, 0.977, 0, 0.006, 0.003, 0.98, ivory);
      for (const z of [-0.5, 0.5]) rod([0, 0.97, z], [0, 1.17, z], 0.008, dark);
      for (let i = 0; i < 5; i++)
        rod([0, 0.99 + i * 0.04, -0.5], [0, 0.99 + i * 0.04, 0.5], 0.002, ivory);
      for (let i = 0; i < 30; i++)
        rod([0, 0.99, -0.5 + i / 29], [0, 1.15, -0.5 + i / 29], 0.0015, ivory);
      break;
    case 'foosball':
      legs(0.73, [-0.4, 0.4], [-0.25, 0.25]);
      box(0, 0.72, 0, 1, 0.13, 0.64, wood);
      box(0, 0.85, 0, 0.9, 0.02, 0.53, felt);
      for (const z of [-0.3, 0.3]) box(0, 0.85, z, 1, 0.15, 0.04, body);
      for (const x of [-0.48, 0.48]) box(x, 0.85, 0, 0.04, 0.15, 0.64, body);
      for (let i = 0; i < 8; i++) {
        const x = -0.37 + i * 0.105;
        rod([x, 0.94, -0.45], [x, 0.94, 0.45], 0.009);
        box(x, 0.922, i % 2 ? -0.46 : 0.46, 0.035, 0.035, 0.08, dark);
        for (const z of [-0.16, 0, 0.16]) box(x, 0.88, z, 0.035, 0.1, 0.035, i % 2 ? ivory : dark);
      }
      break;
    case 'arcade':
      box(0, 0, 0, 1, 0.48, 0.88, body);
      for (const x of [-0.47, 0.47]) box(x, 0.4, -0.13, 0.06, 0.6, 0.72, body);
      box(0, 0.85, -0.13, 1, 0.15, 0.72, dark);
      box(0, 0.88, 0.235, 0.82, 0.08, 0.015, ivory);
      box(0, 0.56, -0.03, 0.85, 0.29, 0.1, dark).rotation.x = -0.22;
      box(0, 0.58, 0.025, 0.72, 0.24, 0.012, material('#86a199')).rotation.x = -0.22;
      box(0, 0.47, 0.28, 1, 0.05, 0.44, dark);
      rod([-0.23, 0.52, 0.31], [-0.23, 0.59, 0.31], 0.012, metal);
      mesh(new THREE.SphereGeometry(0.028, 16, 12), body, -w * 0.23, h * 0.6, d * 0.31);
      for (const x of [0.12, 0.25, 0.36]) disc(x, 0.53, 0.31, 0.018, 0.012, brass);
      box(0.15, 0.19, 0.447, 0.18, 0.12, 0.012, dark);
      break;
  }
  g.userData.expandedType = f.type;
  return fitFurnitureModel(g, {
    w: f.w,
    d: f.d,
    h: f.h || heightDefaults[f.type],
    elev: f.elev || 0,
  });
}
