import * as THREE from 'three';
import {
  serviceMounting,
  serviceSpec,
  socketCells,
  serviceFinish,
  isCeilingMounted,
  isWallMounted,
} from './serviceTypes.ts';
import type { ServiceCell, ServiceSpec, ServiceType } from './serviceTypes.ts';
import type { Furniture } from '../../types/project.ts';

type ServiceMaterials = ReturnType<typeof materials>;
type AddMesh = (mesh: THREE.Mesh, x: number, y: number, z: number) => THREE.Mesh;
type Extrude = (
  shape: THREE.Shape,
  depth: number,
  z: number,
  material: THREE.Material,
  bevel?: number,
  x?: number,
  y?: number,
) => THREE.Mesh;
type Disc = (
  r: number,
  z: number,
  material: THREE.Material,
  x?: number,
  y?: number,
  segments?: number,
) => THREE.Mesh;
type Cylinder = (
  r: number,
  length: number,
  z: number,
  material: THREE.Material,
  x?: number,
  y?: number,
  segments?: number,
  open?: boolean,
) => THREE.Mesh;

const mm = (value: number): number => value / 1000;
function roundedRect(
  w: number,
  h: number,
  r: number,
  x?: number,
  y?: number,
  path?: THREE.Shape,
): THREE.Shape;
function roundedRect(
  w: number,
  h: number,
  r: number,
  x: number,
  y: number,
  path: THREE.Path,
): THREE.Path;
function roundedRect(
  w: number,
  h: number,
  r: number,
  x = 0,
  y = 0,
  path: THREE.Path = new THREE.Shape(),
): THREE.Path {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2)),
    left = x - w / 2,
    bottom = y - h / 2;
  path.moveTo(left + radius, bottom);
  path.lineTo(left + w - radius, bottom);
  path.quadraticCurveTo(left + w, bottom, left + w, bottom + radius);
  path.lineTo(left + w, bottom + h - radius);
  path.quadraticCurveTo(left + w, bottom + h, left + w - radius, bottom + h);
  path.lineTo(left + radius, bottom + h);
  path.quadraticCurveTo(left, bottom + h, left, bottom + h - radius);
  path.lineTo(left, bottom + radius);
  path.quadraticCurveTo(left, bottom, left + radius, bottom);
  return path;
}
const circle = (r: number, x = 0, y = 0): THREE.Path =>
  new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true);
const rectHole = (w: number, h: number, x: number, y: number, r = 0.0004): THREE.Path =>
  roundedRect(w, h, r, x, y, new THREE.Path());

function materials(f: Furniture) {
  const finish = serviceFinish(f);
  const make = (
    color: THREE.ColorRepresentation,
    metalness: number,
    roughness: number,
    extra: THREE.MeshPhysicalMaterialParameters = {},
  ): THREE.MeshPhysicalMaterial =>
    new THREE.MeshPhysicalMaterial({
      color,
      metalness,
      roughness,
      clearcoat: metalness ? 0 : 0.35,
      clearcoatRoughness: 0.4,
      emissive: new THREE.Color(color).multiplyScalar(metalness ? 0.04 : 0.1),
      userData: { daylit: 1 },
      ...extra,
    });
  return {
    plate: make(finish.color, finish.metalness, finish.roughness),
    insert: finish.metalness
      ? make(finish.insert, Math.min(finish.metalness, 0.3), 0.5)
      : make(finish.insert, 0, finish.roughness),
    shade: make(new THREE.Color(finish.color).multiplyScalar(0.9), finish.metalness, 0.55),
    hole: new THREE.MeshStandardMaterial({ color: '#0d0e10', roughness: 0.9 }),
    contact: new THREE.MeshStandardMaterial({ color: '#d3ab52', metalness: 0.7, roughness: 0.3 }),
    chrome: new THREE.MeshStandardMaterial({
      color: '#d4d8db',
      metalness: 0.75,
      roughness: 0.2,
      emissive: '#2a2c2e',
      userData: { daylit: 1 },
    }),
    pvc: new THREE.MeshStandardMaterial({ color: '#9fa5aa', roughness: 0.55 }),
    cold: new THREE.MeshStandardMaterial({ color: '#2f7fd1', roughness: 0.35 }),
    hot: new THREE.MeshStandardMaterial({ color: '#d23b2b', roughness: 0.35 }),
    red: new THREE.MeshStandardMaterial({ color: '#d0352a', roughness: 0.4 }),
    glow: new THREE.MeshStandardMaterial({
      color: '#fff8ea',
      emissive: '#ffe7b8',
      emissiveIntensity: 1.1,
      roughness: 0.25,
      userData: { glow: true },
    }),
  };
}

function wallModel(
  f: Furniture,
  add: AddMesh,
  m: ServiceMaterials,
  frame: { service?: ServiceSpec },
): void {
  const spec = serviceSpec(f),
    w = mm(f.w),
    h = mm(f.h || serviceMounting[f.type as ServiceType].h);
  const extrude: Extrude = (shape, depth, z, material, bevel = 0.0008, x = 0, y = 0) => {
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.0002, depth - bevel * 2),
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 12,
    });
    return add(new THREE.Mesh(geometry, material), x, y, z + bevel);
  };
  const disc: Disc = (r, z, material, x = 0, y = 0, segments = 40) =>
    add(new THREE.Mesh(new THREE.CircleGeometry(r, segments), material), x, y, z);
  const cylinder: Cylinder = (
    r,
    length,
    z,
    material,
    x = 0,
    y = 0,
    segments = 32,
    open = false,
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, length, segments, 1, open),
      material,
    );
    mesh.rotation.x = Math.PI / 2;
    if (open) {
      mesh.material = material.clone();
      mesh.material.side = THREE.DoubleSide;
    }
    return add(mesh, x, y, z + length / 2);
  };
  const box = (
    bw: number,
    bh: number,
    bd: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
  ): THREE.Mesh =>
    add(new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), material), x, y, z + bd / 2);
  const bevelInset = 0.0008;
  const framePlate = (depth: number, holes: THREE.Path[] = [], radius = 0.006): THREE.Mesh => {
    const shape = roundedRect(w - bevelInset * 2, h - bevelInset * 2, radius);
    shape.holes.push(...holes);
    add(new THREE.Mesh(new THREE.BoxGeometry(w - 0.003, h - 0.003, 0.0008), m.hole), 0, 0, 0.0004);
    return extrude(shape, depth, 0.0008, m.plate, bevelInset);
  };
  const usbPorts = (x: number, y: number, z: number): void => {
    for (const [dx, pw, ph] of [
      [-0.0072, 0.011, 0.0042],
      [0.0082, 0.0084, 0.0026],
    ]) {
      box(pw + 0.0014, ph + 0.0014, 0.0005, x + dx, y, z, m.chrome);
      box(pw, ph, 0.0007, x + dx, y, z + 0.0001, m.hole);
    }
  };
  const gangX = (index: number, count: number, width: number): number =>
    -width / 2 + (width * (index + 0.5)) / count;
  frame.service = spec;
  const cells: ServiceCell[] = f.type === 'socket' ? socketCells(spec, w, h) : [];
  if (f.type === 'socket' && spec.standard === 'eu') {
    framePlate(
      0.0045,
      cells.map(({ x, y }) => rectHole(0.0555, 0.0555, x, y, 0.005)),
    );
    for (const [i, { x, y }] of cells.entries()) {
      const usb = spec.usb && i === spec.gangs - 1,
        offset = usb ? -0.0045 : 0,
        cy = y + offset,
        r = usb ? 0.0182 : 0.0195;
      const insert = roundedRect(0.053, 0.053, 0.0045, 0, y);
      insert.holes.push(circle(r, 0, cy));
      extrude(insert, 0.0102, 0.0008, m.insert, 0.0007, x);
      cylinder(r + 0.0001, 0.0085, 0.0018, m.insert, x, cy, 48, true);
      disc(r + 0.0001, 0.0019, m.insert, x, cy);
      for (const dx of [-0.0095, 0.0095]) disc(0.0025, 0.0021, m.hole, x + dx, cy, 24);
      for (const dy of [-r + 0.0023, r - 0.0023])
        box(0.007, 0.0026, 0.0075, x, cy + dy, 0.002, m.chrome);
      if (usb) usbPorts(x, y + 0.0205, 0.0112);
    }
  } else if (f.type === 'socket' && spec.standard === 'uk') {
    const holes: THREE.Path[] = [];
    for (const { x, y, width } of cells) {
      const centre = x - width * 0.12;
      holes.push(
        rectHole(0.0042, 0.0085, centre, y + 0.012),
        rectHole(0.0075, 0.0045, centre - 0.0112, y - 0.0105),
        rectHole(0.0075, 0.0045, centre + 0.0112, y - 0.0105),
      );
    }
    const plate = framePlate(0.0095, holes, 0.004);
    plate.userData.flat = true;
    for (const { x, y, width } of cells) {
      box(0.0105, 0.019, 0.0045, x + width * 0.3, y + 0.014, 0.0096, m.insert).rotation.x = 0.08;
      box(0.004, 0.003, 0.0006, x + width * 0.3, y + 0.019, 0.0141, m.red);
    }
    const last = cells.at(-1)!;
    if (spec.usb) usbPorts(last.x + last.width * 0.28, last.y - 0.028, 0.0102);
  } else if (f.type === 'socket') {
    framePlate(0.0055, [], 0.003);
    for (const { x, y: centre } of cells) {
      for (const y of [centre + 0.0195, centre - 0.0195]) {
        const face = roundedRect(0.034, 0.029, 0.011, 0, 0);
        face.holes.push(
          rectHole(0.0022, 0.0082, -0.00635, 0.003),
          rectHole(0.0022, 0.0066, 0.00635, 0.003),
          circle(0.0026, 0, -0.0072),
        );
        disc(0.0158, 0.0058, m.hole, x, y);
        extrude(face, 0.0045, 0.0058, m.insert, 0.0006, x, y);
      }
    }
    if (spec.usb) usbPorts(0, cells.at(-1)!.y - 0.046, 0.0062);
  } else if (f.type === 'switch') {
    const knob = (x: number, y: number, z: number, r: number): void => {
      cylinder(r, 0.012, z, m.insert, x, y, 48);
      cylinder(r * 0.86, 0.0015, z + 0.012, m.plate, x, y, 48);
      box(0.0018, r * 0.7, 0.001, x, y + r * 0.4, z + 0.0135, m.hole);
    };
    if (spec.standard === 'eu') {
      framePlate(0.0045, [rectHole(0.0555, 0.0555, 0, 0, 0.005)]);
      extrude(roundedRect(0.053, 0.053, 0.0045), 0.0075, 0.0008, m.insert, 0.0006);
      if (spec.switchKind === 'dimmer') knob(0, 0, 0.0083, 0.0155);
      else
        for (let i = 0; i < spec.gangs; i++) {
          const rw = 0.051 / spec.gangs - 0.0012;
          const rocker = extrude(
            roundedRect(rw, 0.051, 0.0035),
            0.0042,
            0.0078,
            m.plate,
            0.0007,
            gangX(i, spec.gangs, 0.051),
          );
          rocker.rotation.x = 0.045;
          if (spec.switchKind === 'twoWay')
            box(rw * 0.3, 0.0012, 0.0004, gangX(i, spec.gangs, 0.051), -0.018, 0.0124, m.insert);
        }
    } else if (spec.standard === 'uk') {
      framePlate(0.0085, [], 0.004);
      if (spec.switchKind === 'dimmer') knob(0, 0, 0.0086, 0.014);
      else
        for (let i = 0; i < spec.gangs; i++) {
          const x = (i - (spec.gangs - 1) / 2) * 0.022;
          box(0.0135, 0.026, 0.002, x, 0, 0.0086, m.insert);
          box(0.0105, 0.022, 0.0045, x, 0, 0.0088, m.plate).rotation.x = 0.1;
        }
    } else {
      framePlate(0.0055, [], 0.003);
      for (let i = 0; i < spec.gangs; i++) {
        const x = gangX(i, spec.gangs, w);
        box(0.035, 0.069, 0.002, x, 0, 0.0058, m.insert);
        if (spec.switchKind === 'dimmer') {
          box(0.033, 0.067, 0.003, x, 0, 0.0076, m.plate);
          box(0.003, 0.03, 0.001, x + 0.012, 0, 0.0106, m.hole);
        } else box(0.033, 0.067, 0.0045, x, 0, 0.0076, m.plate).rotation.x = 0.05;
      }
    }
  } else if (f.type === 'dataoutlet') {
    framePlate(0.0045, [rectHole(0.0555, 0.0555, 0, 0, 0.005)]);
    const jacks: [string, number][] =
      spec.outletKind === 'data'
        ? [-0.012, 0.012].map((x) => ['data', x])
        : spec.outletKind === 'tv'
          ? [
              ['tv', -0.012],
              ['tv', 0.012],
            ]
          : [
              ['tv', -0.012],
              ['data', 0.012],
            ];
    const insert = roundedRect(0.053, 0.053, 0.0045);
    for (const [kind, x] of jacks)
      if (kind === 'data') {
        const hole = new THREE.Path();
        hole.moveTo(x - 0.0059, -0.0105);
        hole.lineTo(x - 0.0059, -0.0005);
        hole.lineTo(x + 0.0059, -0.0005);
        hole.lineTo(x + 0.0059, -0.0105);
        hole.lineTo(x + 0.003, -0.0105);
        hole.lineTo(x + 0.003, -0.0125);
        hole.lineTo(x - 0.003, -0.0125);
        hole.lineTo(x - 0.003, -0.0105);
        hole.lineTo(x - 0.0059, -0.0105);
        insert.holes.push(hole);
      }
    extrude(insert, 0.0098, 0.0008, m.insert, 0.0006);
    for (const [kind, x] of jacks) {
      if (kind === 'data') {
        box(0.013, 0.014, 0.0008, x, -0.0065, 0.0026, m.hole);
        for (let p = 0; p < 8; p++)
          box(0.0005, 0.0035, 0.0006, x - 0.0044 + p * 0.00126, -0.0025, 0.0034, m.contact);
      } else {
        const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.0064, 0.0064, 0.003, 6), m.chrome);
        nut.rotation.x = Math.PI / 2;
        add(nut, x, -0.004, 0.0119);
        cylinder(0.0048, 0.0105, 0.0134, m.chrome, x, -0.004, 32);
        disc(0.0024, 0.024, m.hole, x, -0.004, 24);
        disc(0.0006, 0.02405, m.contact, x, -0.004, 12);
      }
    }
  } else if (f.type === 'sconce') {
    const depth = Math.min(mm(f.d || 120), 0.14),
      r = Math.min(w / 2 - 0.003, depth * 0.95),
      plate = Math.min(0.055, h / 2);
    cylinder(plate, 0.012, 0, m.plate, 0, 0, 48);
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, h * 0.92, 48, 1, true, -Math.PI / 2, Math.PI),
      m.glow,
    );
    shade.material.side = THREE.DoubleSide;
    add(shade, 0, 0, 0.012);
    for (const direction of [1, -1]) {
      const wash = lightWash(r * 2.4, h * 3.2 * direction);
      wash.userData.wash = wash.userData.skipEdge = true;
      add(wash, 0, direction * h * 0.46, 0.0012).castShadow = false;
    }
    for (const y of [h * 0.46, -h * 0.46]) {
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(
          r + 0.002,
          r + 0.002,
          0.006,
          48,
          1,
          false,
          -Math.PI / 2,
          Math.PI,
        ),
        m.plate,
      );
      add(rim, 0, y, 0.012);
    }
  } else if (f.type === 'waterpoint') {
    const depth = mm(f.d || 60),
      tint = spec.water === 'hot' ? m.hot : m.cold,
      rose = Math.min(h / 2, 0.026);
    cylinder(rose, 0.005, 0, m.plate, 0, 0, 48);
    cylinder(0.0075, depth * 0.35, 0.005, m.plate, 0, 0, 32);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0085, 0.0022, 12, 32), tint);
    add(ring, 0, 0, 0.009);
    const valve = depth * 0.3;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 32, 16), m.plate);
    body.scale.z = valve / 0.023;
    add(body, 0, 0, 0.005 + depth * 0.35 + valve / 2);
    const outlet = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 24), m.plate);
    add(outlet, 0, -0.016, 0.005 + depth * 0.35 + valve / 2);
    cylinder(0.0075, 0.004, 0.005 + depth * 0.35 + valve, m.plate, 0, 0, 24);
    const handleZ = 0.009 + depth * 0.35 + valve;
    cylinder(0.0125, Math.max(0.006, depth - handleZ - 0.003), handleZ, m.plate, 0, 0, 24);
    cylinder(0.009, 0.003, depth - 0.003, tint, 0, 0, 24);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      box(
        0.0018,
        0.0018,
        Math.max(0.005, depth - handleZ - 0.004),
        Math.cos(a) * 0.0125,
        Math.sin(a) * 0.0125,
        handleZ,
        m.plate,
      );
    }
  } else if (f.type === 'drain') {
    const depth = mm(f.d || 60),
      r = mm(spec.diameter) / 2,
      rose = Math.min(w / 2, h / 2);
    cylinder(rose, 0.004, 0, m.chrome, 0, 0, 48);
    cylinder(r, depth - 0.004, 0.004, m.pvc, 0, 0, 40, true);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0018, 10, 40), m.pvc);
    add(lip, 0, 0, depth);
    disc(r * 0.98, depth - 0.018, m.hole, 0, 0, 40);
  } else if (f.type === 'extractorfan') {
    fanFace(f, add, m, w, h, cylinder, disc, extrude);
  }
}
function lightWash(width: number, reach: number): THREE.Mesh {
  const segments = 24,
    positions: number[] = [0, 0, 0],
    colors: number[] = [1, 0.93, 0.78, 0.55],
    index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI;
    positions.push((Math.cos(a) * width) / 2, Math.sin(a) * reach, 0);
    colors.push(1, 0.93, 0.78, 0);
    if (i) index.push(0, i, i + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(index);
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
}
function fanFace(
  f: Furniture,
  add: AddMesh,
  m: ServiceMaterials,
  w: number,
  h: number,
  cylinder: Cylinder,
  disc: Disc,
  extrude: Extrude,
): void {
  const size = Math.min(w, h),
    grille = size * 0.38;
  const plate = roundedRect(size - 0.0016, size - 0.0016, size * 0.1);
  plate.holes.push(circle(grille));
  extrude(plate, 0.012, 0, m.plate, 0.0012);
  disc(grille, 0.001, m.hole, 0, 0, 64);
  for (let i = 1; i <= 4; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry((grille * i) / 4.6, 0.0022, 8, 64),
      m.plate,
    );
    add(ring, 0, 0, 0.009);
  }
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(grille * 2, 0.003, 0.003), m.plate);
    spoke.rotation.z = (i * Math.PI) / 4;
    add(spoke, 0, 0, 0.008);
  }
  cylinder(grille * 0.28, 0.011, 0.001, m.plate, 0, 0, 40);
}
function ceilingModel(
  f: Furniture,
  g: THREE.Group,
  m: ServiceMaterials,
  e: number,
  h: number,
  w: number,
): void {
  const spec = serviceSpec(f),
    top = e + h;
  const at = (mesh: THREE.Mesh, y: number, x = 0, z = 0): THREE.Mesh => {
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  if (f.type === 'extractorfan') {
    const face = new THREE.Group();
    face.rotation.x = Math.PI / 2;
    face.position.y = top;
    g.add(face);
    const add = (mesh: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => {
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      face.add(mesh);
      return mesh;
    };
    wallModel({ ...f, type: 'extractorfan', w: f.w, h: f.d }, add, m, g.userData);
    return;
  }
  if (spec.lightKind === 'downlight') {
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(w / 2, w / 2 - 0.001, Math.min(h, 0.006), 48),
      m.plate,
    );
    at(ring, top - Math.min(h, 0.006) / 2);
    const reflector = new THREE.Mesh(
      new THREE.CylinderGeometry(w * 0.36, w * 0.3, 0.004, 48, 1, true),
      m.chrome,
    );
    reflector.material = m.chrome.clone();
    reflector.material.side = THREE.DoubleSide;
    at(reflector, top - 0.0065);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(w * 0.3, 40), m.glow);
    lens.rotation.x = Math.PI / 2;
    at(lens, top - 0.0082);
    const bottom = new THREE.Mesh(new THREE.RingGeometry(w * 0.36, w / 2 - 0.001, 48), m.plate);
    bottom.rotation.x = Math.PI / 2;
    at(bottom, top - Math.min(h, 0.006) - 0.0002);
    return;
  }
  if (spec.lightKind === 'pendant') {
    const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.052, 0.022, 48), m.plate);
    at(canopy, top - 0.011);
    const shadeHeight = Math.min(h * 0.45, w * 0.55),
      cable = Math.max(0.01, h - 0.022 - shadeHeight);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, cable, 10), m.hole);
    at(cord, top - 0.022 - cable / 2);
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      profile.push(
        new THREE.Vector2(
          0.018 + (w / 2 - 0.018) * Math.sin((t * Math.PI) / 2),
          shadeHeight * (1 - (1 - Math.cos((t * Math.PI) / 2)) * 1),
        ),
      );
    }
    const shade = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), m.plate);
    shade.material = m.plate.clone();
    shade.material.side = THREE.DoubleSide;
    at(shade, e);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 24), m.plate);
    at(collar, e + shadeHeight - 0.005);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(Math.min(0.04, w * 0.14), 24, 16), m.glow);
    at(bulb, e + shadeHeight * 0.35);
    return;
  }
  const base = Math.min(0.022, h * 0.3);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, base, 64), m.plate);
  at(plate, top - base / 2);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(w / 2 - 0.006, 64, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    m.glow,
  );
  dome.rotation.x = Math.PI;
  dome.scale.y = (h - base) / (w / 2 - 0.006);
  at(dome, top - base);
}
function floorDrain(
  f: Furniture,
  g: THREE.Group,
  m: ServiceMaterials,
  e: number,
  w: number,
  d: number,
): void {
  const at = (mesh: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => {
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const frame = roundedRect(w, d, 0.004);
  frame.holes.push(roundedRect(w - 0.012, d - 0.012, 0.002, 0, 0, new THREE.Path()));
  const geometry = new THREE.ExtrudeGeometry(frame, { depth: 0.003, bevelEnabled: false });
  const rim = new THREE.Mesh(geometry, m.chrome);
  rim.rotation.x = -Math.PI / 2;
  at(rim, 0, e, 0);
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.012, d - 0.012), m.hole);
  pit.rotation.x = -Math.PI / 2;
  at(pit, 0, e + 0.0006, 0);
  const bars = Math.max(4, Math.round((w - 0.012) / 0.009));
  for (let i = 0; i < bars; i++) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry((w - 0.016) / bars - 0.0035, 0.0024, d - 0.016),
      m.chrome,
    );
    at(bar, -w / 2 + 0.008 + ((w - 0.016) * (i + 0.5)) / bars, e + 0.0012, 0);
  }
}
export function buildServicesFurniture(f: Furniture): THREE.Group | null {
  const mounting = serviceMounting[f.type as ServiceType];
  if (!mounting) return null;
  const g = new THREE.Group(),
    w = Math.max(mm(f.w), 0.01),
    d = Math.max(mm(f.d), 0.01),
    h = Math.max((Number.isFinite(f.h) ? (f.h as number) : mounting.h) / 1000, 0.005),
    e = (Number.isFinite(f.elev) ? (f.elev as number) : mounting.elev) / 1000;
  const m = materials(f);
  g.userData.service = serviceSpec(f);
  g.userData.serviceType = f.type;
  if (isCeilingMounted(f)) ceilingModel(f, g, m, e, h, w);
  else if (f.type === 'drain' && !isWallMounted(f)) floorDrain(f, g, m, e, w, d);
  else {
    const face = new THREE.Group();
    face.position.set(0, e + h / 2, -d / 2);
    g.add(face);
    const add = (mesh: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => {
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      face.add(mesh);
      return mesh;
    };
    wallModel(f, add, m, g.userData);
  }
  return g;
}
