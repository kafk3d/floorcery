import * as THREE from 'three';
import { everydayTypes } from './expandedTypes.ts';
import { heightDefaults } from '../../models/furnitureSpec.ts';
import { fitFurnitureModel } from './fitModel.ts';
import type { Furniture } from '../../types/project.ts';
export type FurnitureModelInput = Pick<Furniture, 'type' | 'w' | 'd' | 'h' | 'color' | 'elev'>;
export type FurnitureModelResult = THREE.Group | null;

export function buildEverydayFurniture(f: FurnitureModelInput): FurnitureModelResult {
  if (!everydayTypes.includes(f.type)) return null;
  const g = new THREE.Group(),
    w = f.w / 1000,
    d = f.d / 1000,
    h = (f.h || heightDefaults[f.type]) / 1000;
  const material = (
    color: string,
    roughness: number = 0.65,
    metalness: number = 0,
  ): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const body = material(f.color || '#89977e'),
    dark = material('#303b34'),
    metal = material('#a6b0a7', 0.32, 0.65),
    wood = material('#af9270'),
    fabric = material('#e0d9c6', 0.95),
    soil = material('#5d5140'),
    green = material('#758963', 0.9);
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
  const rod = (
    a: [number, number, number],
    b: [number, number, number],
    radius: number = 0.014,
    mat: THREE.Material = metal,
  ): THREE.Mesh => {
    const start = new THREE.Vector3(a[0] * w, a[1] * h, a[2] * d),
      end = new THREE.Vector3(b[0] * w, b[1] * h, b[2] * d),
      delta = end.clone().sub(start);
    const part = mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 12), mat, 0, 0, 0);
    part.position.copy(start.add(end).multiplyScalar(0.5));
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return part;
  };
  const ellipsoid = (
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    mat: THREE.Material = body,
  ): THREE.Mesh => {
    const part = mesh(new THREE.SphereGeometry(1, 24, 16), mat, x * w, y * h, z * d);
    part.scale.set(a * w, b * h, c * d);
    return part;
  };
  const cylinder = (
    x: number,
    y: number,
    z: number,
    r: number,
    depth: number,
    mat: THREE.Material = body,
    top: number = r,
  ): THREE.Mesh => mesh(new THREE.CylinderGeometry(top, r, depth, 32), mat, x * w, y * h, z * d);
  const legs = (
    height: number,
    xs: number[] = [-0.42, 0.42],
    zs: number[] = [-0.4, 0.4],
    mat: THREE.Material = dark,
  ): void => {
    for (const x of xs) for (const z of zs) box(x, 0, z, 0.035, height, 0.04, mat);
  };
  const panel = (points: [number, number, number][], mat: THREE.Material = fabric): THREE.Mesh => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        points.flatMap(([x, y, z]) => [x * w, y * h, z * d]),
        3,
      ),
    );
    geometry.computeVertexNormals();
    const cloth = mat.clone();
    cloth.side = THREE.DoubleSide;
    return mesh(geometry, cloth, 0, 0, 0);
  };
  const handle = (x: number, y: number, z: number, width: number = 0.28): THREE.Mesh =>
    box(x, y, z, width, 0.012, 0.025, metal);
  const drawers = (count: number, bottom: number = 0.05, top: number = 0.95): void => {
    for (let i = 0; i < count; i++) {
      const level = bottom + (i * (top - bottom)) / count;
      box(0, level, 0.48, 0.91, (top - bottom) / count - 0.015, 0.035);
      handle(0, level + ((top - bottom) / count) * 0.65, 0.506);
    }
  };
  switch (f.type) {
    case 'patiodiningset':
      box(0, 0.78, 0, 0.64, 0.045, 0.45, wood);
      legs(0.78, [-0.27, 0.27], [-0.17, 0.17]);
      for (let i = 0; i < 7; i++) box(-0.27 + i * 0.09, 0.825, 0, 0.075, 0.012, 0.43, body);
      for (const x of [-0.2, 0.2])
        for (const z of [-0.38, 0.38]) {
          box(x, 0.47, z, 0.23, 0.045, 0.22, wood);
          box(x, 0.515, z + Math.sign(z) * 0.09, 0.23, 0.485, 0.025, body);
          for (const dx of [-0.09, 0.09])
            for (const dz of [-0.085, 0.085]) box(x + dx, 0, z + dz, 0.018, 0.47, 0.018, dark);
        }
      break;
    case 'sunlounger':
      legs(0.31, [-0.42, 0.42], [-0.02, 0.36]);
      for (const x of [-0.45, 0.45]) {
        rod([x, 0.31, 0.48], [x, 0.31, -0.07], 0.025, wood);
        rod([x, 0.31, -0.07], [x, 0.98, -0.48], 0.025, wood);
      }
      for (let i = 0; i < 8; i++) box(0, 0.31, -0.04 + i * 0.07, 0.9, 0.045, 0.055, body);
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        rod(
          [-0.44, 0.36 + t * 0.59, -0.09 - t * 0.36],
          [0.44, 0.36 + t * 0.59, -0.09 - t * 0.36],
          0.035,
          body,
        );
      }
      ellipsoid(0, 0.86, -0.37, 0.34, 0.075, 0.065, fabric);
      break;
    case 'parasol':
      cylinder(0, 0.025, 0, Math.min(w, d) * 0.13, h * 0.05, dark);
      rod([0, 0.04, 0], [0, 0.99, 0], 0.025, wood);
      (
        mesh(
          new THREE.ConeGeometry(Math.min(w, d) * 0.5, h * 0.19, 8, 1, true),
          body,
          0,
          h * 0.905,
          0,
        ).material as THREE.Material
      ).side = THREE.DoubleSide;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        rod([0, 0.995, 0], [Math.cos(a) * 0.5, 0.81, Math.sin(a) * 0.5], 0.008, wood);
      }
      break;
    case 'barbecue':
      legs(0.55, [-0.25, 0.25], [-0.34, 0.34]);
      box(0, 0.15, 0, 0.58, 0.04, 0.75, metal);
      box(0, 0.54, 0, 0.62, 0.23, 0.93, dark);
      const lid = cylinder(0, 0.77, 0, d * 0.46, w * 0.58, body);
      lid.rotation.z = Math.PI / 2;
      for (const x of [-0.41, 0.41]) box(x, 0.66, 0, 0.18, 0.035, 0.78, metal);
      handle(0, 0.87, 0.47, 0.32);
      for (const x of [-0.19, 0, 0.19]) ellipsoid(x, 0.62, 0.48, 0.025, 0.025, 0.035, metal);
      box(0, 0.97, 0, 0.09, 0.03, 0.08, dark);
      break;
    case 'largeplanter':
      cylinder(0, 0.24, 0, w * 0.32, h * 0.48, body, w * 0.44);
      cylinder(0, 0.48, 0, w * 0.445, h * 0.05, body);
      cylinder(0, 0.508, 0, w * 0.39, h * 0.008, soil);
      for (let i = 0; i < 9; i++) {
        const a = (i * Math.PI * 2) / 9,
          x = Math.cos(a) * 0.27,
          z = Math.sin(a) * 0.27,
          y = 0.72 + (i % 3) * 0.075;
        rod([0, 0.5, 0], [x, y, z], 0.008, green);
        const leaf = ellipsoid(x, y + 0.055, z, 0.1, 0.16, 0.055, green);
        leaf.rotation.z = -Math.cos(a) * 0.65;
        leaf.rotation.y = -a;
      }
      break;
    case 'ivytrellis': {
      const columns = Math.max(2, Math.round(w / 0.15)),
        rows = Math.max(2, Math.round(h / 0.15)),
        leaves = Math.max(160, Math.min(3200, Math.round(w * h * 1000))),
        tint = [-0.07, 0, 0.06].map((light) =>
          material(`#${body.color.clone().offsetHSL(0, 0, light).getHexString()}`, 0.85),
        ),
        points: [number, number, number][][] = [[], [], []];
      for (let i = 0; i <= columns; i++) box(-0.5 + i / columns, 0, -0.3, 0.012 / w, 1, 0.12, wood);
      for (let i = 0; i <= rows; i++) box(0, i / rows, -0.38, 1, 0.012 / h, 0.12, wood);
      for (let i = 0; i < leaves; i++) {
        const x = ((i * 0.754878) % 1) - 0.5,
          y = (i * 0.569841) % 1,
          turn = i * 2.39996,
          size = 0.032 + ((i * 7) % 5) * 0.005,
          depth = -0.2 + ((i * 0.381966) % 1) * 0.5,
          at = (along: number, across: number, lift: number): [number, number, number] => [
            Math.max(
              -0.5,
              Math.min(0.5, x + (Math.cos(turn) * along - Math.sin(turn) * across) / w),
            ),
            Math.max(0, Math.min(1, y + (Math.sin(turn) * along + Math.cos(turn) * across) / h)),
            Math.min(0.5, depth + lift),
          ],
          stem = at(-size, 0, 0),
          tip = at(size, 0, 0.12);
        points[i % 3]!.push(
          stem,
          at(0, -size * 0.75, 0.2),
          tip,
          stem,
          tip,
          at(0, size * 0.75, 0.2),
        );
      }
      points.forEach((leaf, i) => panel(leaf, tint[i]));
      break;
    }
    case 'hammock':
      for (const x of [-0.32, 0.32]) rod([x, 0.025, -0.48], [x, 0.025, 0.48], 0.035, dark);
      rod([-0.34, 0.06, 0], [0.34, 0.06, 0], 0.04, dark);
      for (const sign of [-1, 1]) {
        rod([sign * 0.28, 0.06, 0], [sign * 0.49, 0.98, 0], 0.04, wood);
        rod([sign * 0.49, 0.98, 0], [sign * 0.32, 0.68, -0.35], 0.008, fabric);
        rod([sign * 0.49, 0.98, 0], [sign * 0.32, 0.68, 0.35], 0.008, fabric);
        rod([sign * 0.32, 0.68, -0.35], [sign * 0.32, 0.68, 0.35], 0.025, wood);
      }
      for (let i = 0; i < 16; i++) {
        const x1 = -0.32 + i * 0.04,
          x2 = x1 + 0.04,
          y1 = 0.31 + 0.37 * (x1 / 0.32) ** 2,
          y2 = 0.31 + 0.37 * (x2 / 0.32) ** 2;
        panel(
          [
            [x1, y1, -0.35],
            [x2, y2, -0.35],
            [x1, y1, 0.35],
            [x2, y2, -0.35],
            [x2, y2, 0.35],
            [x1, y1, 0.35],
          ],
          i % 3 ? fabric : body,
        );
      }
      break;
    case 'outdoorsofa':
      legs(0.18);
      box(0, 0.18, 0, 1, 0.12, 1, wood);
      box(0, 0.3, -0.44, 1, 0.7, 0.12, wood);
      for (const x of [-0.46, 0.46]) box(x, 0.3, 0, 0.08, 0.43, 1, wood);
      for (const x of [-0.21, 0.21]) {
        box(x, 0.3, 0.06, 0.4, 0.2, 0.82, fabric);
        box(x, 0.5, -0.32, 0.4, 0.43, 0.18, body);
      }
      break;
    case 'bunkbed':
    case 'toddlerbed': {
      const bunk = f.type === 'bunkbed',
        levels = bunk ? [0.16, 0.69] : [0.26];
      legs(1, [-0.47, 0.47], [-0.48, 0.48], wood);
      for (const y of levels) {
        box(0, y, 0, 0.96, 0.05, 0.98, wood);
        box(0, y + 0.05, 0, 0.88, bunk ? 0.07 : 0.18, 0.93, fabric);
        box(0, y + (bunk ? 0.12 : 0.23), -0.34, 0.65, 0.04, 0.19, body);
      }
      for (const z of [-0.48, 0.48]) {
        box(0, bunk ? 0.83 : 0.52, z, 1, bunk ? 0.16 : 0.45, 0.04, wood);
        if (bunk) box(0, 0.42, z, 1, 0.035, 0.04, wood);
      }
      if (bunk) {
        for (const x of [-0.47, 0.47]) box(x, 0.86, -0.08, 0.035, 0.11, 0.76, wood);
        for (const z of [0.18, 0.42]) rod([0.49, 0.02, z], [0.49, 0.84, z], 0.02, wood);
        for (let i = 0; i < 5; i++)
          rod([0.49, 0.08 + i * 0.16, 0.18], [0.49, 0.08 + i * 0.16, 0.42], 0.02, wood);
      } else for (const x of [-0.47, 0.47]) box(x, 0.53, -0.12, 0.04, 0.26, 0.42, wood);
      break;
    }
    case 'changingtable':
      box(0, 0, 0, 1, 0.88, 1, wood);
      drawers(3, 0.05, 0.86);
      box(0, 0.88, 0, 0.82, 0.07, 0.83, fabric);
      for (const x of [-0.47, 0.47]) box(x, 0.88, 0, 0.06, 0.12, 1, body);
      box(0, 0.88, -0.47, 1, 0.12, 0.06, body);
      break;
    case 'highchair':
      for (const x of [-1, 1])
        for (const z of [-1, 1])
          rod([x * 0.47, 0.015, z * 0.47], [x * 0.27, 0.65, z * 0.24], 0.025, wood);
      box(0, 0.62, -0.08, 0.63, 0.06, 0.55);
      box(0, 0.68, -0.32, 0.63, 0.32, 0.06);
      box(0, 0.75, 0.23, 0.95, 0.045, 0.44, fabric);
      rod([0, 0.65, 0.12], [0, 0.76, 0.12], 0.02, body);
      box(0, 0.34, 0.25, 0.67, 0.025, 0.2, wood);
      break;
    case 'toystorage':
      for (const x of [-0.48, -0.16, 0.16, 0.48]) box(x, 0, 0, 0.04, 1, 1, wood);
      for (const y of [0, 0.48, 0.96]) box(0, y, 0, 1, 0.04, 1, wood);
      box(0, 0, -0.48, 1, 1, 0.04, wood);
      for (const x of [-0.32, 0, 0.32])
        for (const y of [0.06, 0.54]) {
          box(x, y, 0.04, 0.26, 0.35, 0.84, x ? body : fabric);
          box(x, y + 0.24, 0.466, 0.09, 0.035, 0.008, dark);
        }
      break;
    case 'playtent':
      box(0, 0, 0, 0.95, 0.02, 0.95, body);
      for (const x of [-0.47, 0.47])
        for (const z of [-0.47, 0.47]) rod([x, 0.01, z], [-x * 0.12, 1, -z * 0.12], 0.017, wood);
      for (const [a, b] of [
        [
          [-0.47, 0.02, -0.47],
          [0.47, 0.02, -0.47],
        ],
        [
          [-0.47, 0.02, 0.47],
          [-0.47, 0.02, -0.47],
        ],
        [
          [0.47, 0.02, -0.47],
          [0.47, 0.02, 0.47],
        ],
      ] as [[number, number, number], [number, number, number]][])
        panel([a, b, [0, 0.92, 0]]);
      panel(
        [
          [-0.47, 0.02, 0.47],
          [-0.21, 0.02, 0.47],
          [0, 0.92, 0],
        ],
        body,
      );
      panel(
        [
          [0.21, 0.02, 0.47],
          [0.47, 0.02, 0.47],
          [0, 0.92, 0],
        ],
        body,
      );
      break;
    case 'exercisebike':
      for (const z of [-0.4, 0.4]) rod([-0.47, 0.02, z], [0.47, 0.02, z], 0.03, dark);
      rod([0, 0.08, 0.4], [0, 0.36, 0.14], 0.04, body);
      rod([0, 0.36, 0.14], [0, 0.08, -0.4], 0.05, body);
      rod([0, 0.36, 0.14], [0, 0.7, 0.23], 0.025, metal);
      ellipsoid(0, 0.72, 0.22, 0.25, 0.04, 0.13, dark);
      const flywheel = cylinder(0, 0.26, -0.22, d * 0.23, w * 0.19, dark);
      flywheel.rotation.z = Math.PI / 2;
      rod([0, 0.1, -0.4], [0, 0.86, -0.35], 0.027, metal);
      rod([-0.38, 0.88, -0.26], [-0.38, 0.99, -0.43], 0.025, dark);
      rod([0.38, 0.88, -0.26], [0.38, 0.99, -0.43], 0.025, dark);
      rod([-0.38, 0.88, -0.26], [0.38, 0.88, -0.26], 0.025, dark);
      box(0, 0.9, -0.37, 0.28, 0.035, 0.12, dark).rotation.x = 0.3;
      rod([-0.4, 0.24, 0.12], [0.4, 0.4, 0.12], 0.012, metal);
      for (const x of [-0.37, 0.37]) box(x, x < 0 ? 0.23 : 0.39, 0.12, 0.23, 0.025, 0.12, dark);
      break;
    case 'rowingmachine':
      for (const z of [-0.38, 0.44]) rod([-0.47, 0.02, z], [0.47, 0.02, z], 0.027, dark);
      rod([0, 0.03, 0.44], [0, 0.25, 0.44], 0.025, metal);
      box(0, 0.23, 0.1, 0.11, 0.07, 0.76, metal);
      const fan = cylinder(0, 0.47, -0.34, w * 0.38, w * 0.38, body);
      fan.rotation.z = Math.PI / 2;
      rod([0, 0.03, -0.38], [0, 0.47, -0.34], 0.04, dark);
      for (const x of [-0.21, 0.21]) {
        const hub = cylinder(x, 0.47, -0.34, w * 0.29, 0.008, dark);
        hub.rotation.z = Math.PI / 2;
        box(x * 1.65, 0.16, -0.08, 0.27, 0.05, 0.1, dark).rotation.x = -0.4;
      }
      box(0, 0.3, 0.16, 0.66, 0.09, 0.13, dark);
      rod([0, 0.52, -0.3], [0, 0.47, -0.06], 0.006, dark);
      rod([-0.43, 0.47, -0.06], [0.43, 0.47, -0.06], 0.017, dark);
      rod([0, 0.5, -0.34], [0, 0.9, -0.26], 0.018, metal);
      box(0, 0.9, -0.26, 0.3, 0.1, 0.035, dark);
      break;
    case 'powerrack':
      for (const x of [-0.4, 0.4]) {
        box(x, 0, 0, 0.07, 0.035, 1, dark);
        for (const z of [-0.4, 0.33]) {
          box(x, 0.035, z, 0.045, 0.965, 0.045, body);
          for (let i = 0; i < 10; i++) box(x, 0.2 + i * 0.06, z + 0.025, 0.014, 0.012, 0.004, dark);
        }
        box(x, 0.4, 0, 0.04, 0.035, 0.8, metal);
        box(x, 0.96, 0, 0.045, 0.04, 0.8, body);
      }
      rod([-0.4, 0.94, 0.34], [0.4, 0.94, 0.34], 0.017, dark);
      box(0, 0.96, -0.4, 0.84, 0.04, 0.045, body);
      rod([-0.49, 0.64, 0.3], [0.49, 0.64, 0.3], 0.014, metal);
      for (const x of [-0.45, 0.45]) {
        const plate = cylinder(x, 0.64, 0.3, 0.19, 0.065, dark);
        plate.rotation.z = Math.PI / 2;
      }
      break;
    case 'weightbench':
      for (const z of [-0.37, 0.37]) {
        rod([-0.47, 0.04, z], [0.47, 0.04, z], 0.025, dark);
        rod([0, 0.04, z], [0, 0.72, z], 0.035, metal);
      }
      box(0, 0.65, 0, 0.1, 0.12, 0.9, dark);
      box(0, 0.78, -0.15, 0.58, 0.22, 0.68, body);
      box(0, 0.78, 0.36, 0.58, 0.22, 0.27, body);
      break;
    case 'dumbbellrack':
      for (const x of [-0.45, 0.45]) {
        rod([x, 0.02, -0.47], [x, 0.02, 0.47], 0.025, dark);
        rod([x, 0.02, 0.36], [x, 0.9, -0.32], 0.03, metal);
      }
      for (const [y, z] of [
        [0.3, 0.2],
        [0.75, -0.2],
      ]) {
        box(0, y, z, 1, 0.04, 0.4, body);
        for (let i = 0; i < 4; i++) {
          const x = -0.36 + i * 0.24;
          rod([x - 0.08, y + 0.13, z], [x + 0.08, y + 0.13, z], 0.015, metal);
          for (const dx of [-0.075, 0.075]) {
            const weight = cylinder(x + dx, y + 0.13, z, 0.075 + i * 0.005, 0.05, dark);
            weight.rotation.z = Math.PI / 2;
          }
        }
      }
      break;
    case 'yogamat':
      box(0, 0, 0, 1, 1, 1, body);
      for (let i = 0; i < 24; i++) box(0, 0.94, -0.46 + i * 0.04, 0.94, 0.06, 0.003, fabric);
      break;
    case 'dogbed': {
      ellipsoid(0, 0.28, 0, 0.48, 0.28, 0.48, body);
      const rim = mesh(new THREE.TorusGeometry(1, 0.19, 16, 48), body, 0, h * 0.62, 0);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(w * 0.4, d * 0.4, (h * 0.32) / 0.19);
      ellipsoid(0, 0.44, 0, 0.34, 0.14, 0.34, fabric);
      break;
    }
    case 'dogcrate':
      box(0, 0, 0, 1, 0.07, 1, dark);
      for (const x of [-0.48, 0.48]) {
        for (const y of [0.08, 0.5, 0.98]) rod([x, y, -0.48], [x, y, 0.48], 0.007, metal);
        for (let i = 0; i < 12; i++)
          rod([x, 0.07, -0.48 + i * 0.087], [x, 0.98, -0.48 + i * 0.087], 0.005, metal);
      }
      for (const z of [-0.48, 0.48]) {
        for (const y of [0.08, 0.5, 0.98]) rod([-0.48, y, z], [0.48, y, z], 0.007, metal);
        for (let i = 0; i < 9; i++)
          rod([-0.48 + i * 0.12, 0.07, z], [-0.48 + i * 0.12, 0.98, z], 0.005, metal);
      }
      for (let i = 0; i < 9; i++)
        rod([-0.48 + i * 0.12, 0.98, -0.48], [-0.48 + i * 0.12, 0.98, 0.48], 0.005, metal);
      handle(0.28, 0.5, 0.49, 0.2);
      break;
    case 'cattree':
      box(0, 0, 0, 1, 0.045, 1, body);
      box(-0.15, 0.045, -0.12, 0.6, 0.32, 0.65, fabric);
      const opening = cylinder(-0.15, 0.21, 0.21, w * 0.17, 0.005, dark);
      opening.rotation.x = Math.PI / 2;
      for (const [x, z, top] of [
        [0.28, 0.28, 0.62],
        [-0.23, -0.22, 0.98],
      ]) {
        cylinder(x, top / 2, z, w * 0.075, h * top, wood);
        for (let i = 0; i < 14; i++) cylinder(x, (top * (i + 1)) / 15, z, w * 0.078, 0.008, fabric);
        cylinder(x, top, z, w * 0.23, h * 0.04, body);
      }
      box(-0.2, 0.55, -0.18, 0.6, 0.04, 0.57, body);
      rod([0.23, 0.97, -0.22], [0.23, 0.78, -0.22], 0.003, fabric);
      ellipsoid(0.23, 0.77, -0.22, 0.06, 0.026, 0.06, body);
      break;
    case 'aquarium': {
      box(0, 0, 0, 1, 0.55, 1, body);
      for (const x of [-0.245, 0.245]) {
        box(x, 0.03, 0.49, 0.47, 0.49, 0.025, wood);
        handle(x < 0 ? -0.06 : 0.06, 0.31, 0.508, 0.025);
      }
      const glass = new THREE.MeshPhysicalMaterial({
        color: '#c4e0d8',
        transparent: true,
        opacity: 0.18,
        roughness: 0.08,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      box(0, 0.57, 0, 0.97, 0.4, 0.97, glass);
      box(0, 0.57, 0, 0.93, 0.035, 0.93, soil);
      for (const x of [-0.48, 0.48])
        for (const z of [-0.48, 0.48]) box(x, 0.55, z, 0.025, 0.45, 0.025, dark);
      for (const y of [0.55, 0.97]) box(0, y, 0, 1, 0.03, 1, dark);
      for (const x of [-0.3, -0.22, 0.32])
        for (let i = 0; i < 3; i++)
          rod([x, 0.61, -0.18], [x + (i - 1) * 0.07, 0.74 + i * 0.04, -0.18], 0.012, green);
      for (const [x, y, z] of [
        [-0.08, 0.76, 0.17],
        [0.2, 0.85, 0],
      ]) {
        ellipsoid(x, y, z, 0.075, 0.025, 0.035, material('#c6a066'));
        panel(
          [
            [x - 0.06, y, z],
            [x - 0.13, y + 0.025, z],
            [x - 0.13, y - 0.025, z],
          ],
          body,
        );
      }
      break;
    }
    case 'standingdesk':
      for (const x of [-0.37, 0.37]) {
        box(x, 0, 0, 0.08, 0.04, 0.9, dark);
        box(x, 0.04, 0, 0.055, 0.53, 0.1, metal);
        box(x, 0.5, 0, 0.045, 0.46, 0.08, dark);
      }
      box(0, 0.78, 0, 0.77, 0.055, 0.08, dark);
      box(0, 0.96, 0, 1, 0.04, 1, wood);
      box(0.32, 0.925, 0.46, 0.14, 0.025, 0.1, dark);
      for (const x of [0.29, 0.33, 0.37]) box(x, 0.93, 0.515, 0.017, 0.009, 0.003, fabric);
      break;
    case 'filingcabinet':
      box(0, 0, 0, 1, 1, 1, body);
      drawers(4, 0.04, 0.98);
      for (let i = 0; i < 4; i++) box(0, 0.1 + i * 0.235, 0.504, 0.32, 0.04, 0.006, fabric);
      break;
    case 'printercabinet':
      box(0, 0.04, 0, 1, 0.62, 1, wood);
      legs(0.04);
      drawers(2, 0.08, 0.63);
      box(0, 0.66, 0, 0.86, 0.23, 0.8, body);
      box(0, 0.89, -0.07, 0.86, 0.07, 0.66, dark);
      box(0, 0.967, -0.05, 0.63, 0.013, 0.44, fabric);
      box(0, 0.72, 0.405, 0.66, 0.035, 0.025, dark);
      box(0, 0.71, 0.46, 0.54, 0.008, 0.18, fabric);
      box(0.28, 0.9, 0.32, 0.14, 0.02, 0.1, dark);
      break;
    case 'ironingboard': {
      for (const z of [-0.29, 0.29]) {
        rod([-0.32, 0.02, z], [0.28, 0.93, z], 0.018, metal);
        rod([0.32, 0.02, z], [-0.28, 0.93, z], 0.018, metal);
      }
      for (const x of [-0.32, 0.32]) rod([x, 0.02, -0.48], [x, 0.02, 0.48], 0.02, dark);
      box(-0.13, 0.94, 0, 0.72, 0.06, 0.94, fabric);
      ellipsoid(0.23, 0.97, 0, 0.27, 0.03, 0.47, fabric);
      box(-0.4, 0.94, 0, 0.14, 0.035, 0.75, metal);
      break;
    }
    case 'dryingrack':
      for (const z of [-0.43, 0.43]) {
        rod([-0.24, 0.02, z], [0.24, 0.8, z], 0.014, metal);
        rod([0.24, 0.02, z], [-0.24, 0.8, z], 0.014, metal);
      }
      for (const x of [-0.24, 0.24]) rod([x, 0.8, -0.49], [x, 0.8, 0.49], 0.012, body);
      for (let i = 0; i < 8; i++) {
        const z = -0.47 + i * 0.134;
        rod([-0.24, 0.8, z], [0.24, 0.8, z], 0.004, metal);
        for (const sign of [-1, 1]) rod([sign * 0.24, 0.8, z], [sign * 0.49, 1, z], 0.004, metal);
      }
      for (const x of [-0.49, 0.49]) rod([x, 1, -0.49], [x, 1, 0.49], 0.012, body);
      break;
    case 'clothesrack':
      for (const x of [-0.46, 0.46]) {
        rod([x, 0.015, -0.48], [x, 0.015, 0.48], 0.022, dark);
        rod([x, 0.015, 0], [x, 0.99, 0], 0.022, metal);
      }
      rod([-0.46, 0.99, 0], [0.46, 0.99, 0], 0.022, metal);
      box(0, 0.12, 0, 0.94, 0.025, 0.84, wood);
      for (const x of [-0.3, -0.1, 0.1, 0.3]) {
        rod([x, 0.99, 0], [x, 0.94, 0], 0.004, metal);
        rod([x, 0.94, 0], [x, 0.85, -0.37], 0.007, wood);
        rod([x, 0.85, -0.37], [x, 0.85, 0.37], 0.007, wood);
        rod([x, 0.85, 0.37], [x, 0.94, 0], 0.007, wood);
      }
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
