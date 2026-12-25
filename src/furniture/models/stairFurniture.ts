import * as THREE from 'three';
import type { Furniture, Polygon } from '../../types/project.ts';
import {
  isStair,
  stairGeometry,
  type StairContext,
  type StairFlight,
  type StairGeometry,
  type StairRect,
  type StairSpec,
  type StairWedge,
} from './stairSpec.ts';

type StairMaterials = {
  tread: THREE.MeshStandardMaterial;
  riser: THREE.MeshStandardMaterial;
  stringer: THREE.MeshStandardMaterial;
  rail: THREE.MeshStandardMaterial;
};

const mm = (value: number): number => value / 1000;
const treadThickness = 0.04;
const nosing = 0.025;
const stringerThickness = 0.04;
const stringerDepth = 0.3;
const skirt = 0.05;
const railHeight = 0.9;
const landingThickness = 0.06;

function materialsFor(f: Pick<Furniture, 'color'>): StairMaterials {
  const body = new THREE.Color(f.color || '#d8bea2');
  return {
    tread: new THREE.MeshStandardMaterial({ color: body, roughness: 0.62 }),
    riser: new THREE.MeshStandardMaterial({ color: '#f1ece3', roughness: 0.8 }),
    stringer: new THREE.MeshStandardMaterial({
      color: body.clone().multiplyScalar(0.82),
      roughness: 0.7,
    }),
    rail: new THREE.MeshStandardMaterial({ color: '#2f3237', roughness: 0.45, metalness: 0.35 }),
  };
}

function stringerGeometry(
  length: number,
  bottom: (u: number) => number,
  top: (u: number) => number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, bottom(0));
  shape.lineTo(length, bottom(length));
  shape.lineTo(length, top(length));
  shape.lineTo(0, top(0));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: stringerThickness,
    bevelEnabled: false,
  });
  geometry.translate(0, 0, -stringerThickness / 2);
  return geometry;
}

function buildFlight(
  flight: StairFlight,
  spec: StairSpec,
  riser: number,
  materials: StairMaterials,
): THREE.Group {
  const group = new THREE.Group(),
    going = mm(spec.going),
    width = mm(flight.width),
    base = flight.base * riser,
    inner = width - stringerThickness * 2,
    length = flight.count * going;
  group.position.set(mm(flight.origin.x), 0, mm(flight.origin.y));
  group.rotation.y = Math.atan2(-flight.dir.y, flight.dir.x);
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    part: string,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.part = part;
    group.add(mesh);
    return mesh;
  };
  for (let i = 1; i <= flight.count; i++) {
    const top = base + i * riser,
      front = (i - 1) * going;
    add(
      new THREE.BoxGeometry(going + nosing, treadThickness, inner),
      materials.tread,
      front + going / 2 - nosing / 2,
      top - treadThickness / 2,
      0,
      'tread',
    );
    if (!spec.openRisers)
      add(
        new THREE.BoxGeometry(0.018, riser - treadThickness, inner),
        materials.riser,
        front + 0.009,
        top - treadThickness - (riser - treadThickness) / 2,
        0,
        'riser',
      );
  }
  const slope = riser / going,
    top = (u: number): number => base + riser + u * slope + skirt,
    bottom = (u: number): number => Math.max(0, top(u) - stringerDepth);
  const geometry = stringerGeometry(length, bottom, top);
  for (const side of [-1, 1])
    add(geometry, materials.stringer, 0, 0, side * (width / 2 - stringerThickness / 2), 'stringer');
  if (spec.handrail !== 'none') {
    const sides = spec.handrail === 'both' ? [-1, 1] : [spec.handrail === 'left' ? -1 : 1];
    const rail = (u: number): number => base + riser + u * slope + railHeight;
    const reach = Math.hypot(length, rail(length) - rail(0));
    for (const side of sides) {
      const z = side * (width / 2 - stringerThickness / 2);
      const bar = add(
        new THREE.CylinderGeometry(0.02, 0.02, reach, 10),
        materials.rail,
        length / 2,
        (rail(0) + rail(length)) / 2,
        z,
        'rail',
      );
      bar.rotation.z = Math.atan2(rail(length) - rail(0), length) - Math.PI / 2;
      const posts = new Set<number>([0, flight.count]);
      for (let i = 2; i < flight.count; i += 2) posts.add(i);
      for (const index of posts) {
        const u = index * going,
          low = top(u),
          high = rail(u);
        add(
          new THREE.BoxGeometry(0.04, high - low, 0.04),
          materials.rail,
          u,
          (low + high) / 2,
          z,
          'rail',
        );
      }
    }
  }
  return group;
}

function buildLanding(
  landing: StairRect,
  spec: StairSpec,
  riser: number,
  materials: StairMaterials,
): THREE.Group {
  const group = new THREE.Group(),
    height = landing.level * riser,
    w = mm(landing.x1 - landing.x0),
    d = mm(landing.y1 - landing.y0),
    cx = mm((landing.x0 + landing.x1) / 2),
    cz = mm((landing.y0 + landing.y1) / 2);
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    part: string,
  ): void => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.part = part;
    group.add(mesh);
  };
  if (spec.openRisers) {
    add(
      new THREE.BoxGeometry(w, landingThickness, d),
      materials.tread,
      cx,
      height - landingThickness / 2,
      cz,
      'landing',
    );
    const post = 0.07,
      support = height - landingThickness;
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        add(
          new THREE.BoxGeometry(post, support, post),
          materials.stringer,
          cx + sx * (w / 2 - post / 2),
          support / 2,
          cz + sz * (d / 2 - post / 2),
          'support',
        );
  } else {
    add(
      new THREE.BoxGeometry(w, height - landingThickness, d),
      materials.riser,
      cx,
      (height - landingThickness) / 2,
      cz,
      'support',
    );
    add(
      new THREE.BoxGeometry(w + nosing, landingThickness, d + nosing),
      materials.tread,
      cx,
      height - landingThickness / 2,
      cz,
      'landing',
    );
  }
  return group;
}

function wedgeShape(poly: Polygon): THREE.Shape {
  const shape = new THREE.Shape();
  poly.forEach(([x, y], i) => shape[i ? 'lineTo' : 'moveTo'](mm(x), -mm(y)));
  shape.closePath();
  return shape;
}
function slab(
  poly: Polygon,
  bottom: number,
  top: number,
  material: THREE.Material,
  part: string,
): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(wedgeShape(poly), {
    depth: Math.max(0.001, top - bottom),
    bevelEnabled: false,
  });
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = bottom;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.part = part;
  return mesh;
}
function buildWinders(
  geometry: StairGeometry,
  spec: StairSpec,
  riser: number,
  materials: StairMaterials,
): THREE.Group {
  const group = new THREE.Group();
  for (const wedge of geometry.wedges) {
    const top = wedge.level * riser;
    group.add(slab(wedge.poly, top - treadThickness, top, materials.tread, 'winder'));
    if (!spec.openRisers)
      group.add(slab(wedge.poly, 0, top - treadThickness, materials.riser, 'support'));
  }
  return group;
}
function buildSpiral(
  geometry: StairGeometry,
  spec: StairSpec,
  riser: number,
  materials: StairMaterials,
): THREE.Group {
  const group = new THREE.Group(),
    radius = mm(geometry.w / 2),
    side = spec.turn === 'left' ? -1 : 1,
    total = mm(spec.rise);
  for (const wedge of geometry.wedges) {
    const top = wedge.level * riser;
    group.add(slab(wedge.poly, top - treadThickness, top, materials.tread, 'tread'));
  }
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, total + railHeight, 20),
    materials.rail,
  );
  pole.position.y = (total + railHeight) / 2;
  pole.castShadow = true;
  pole.userData.part = 'pole';
  group.add(pole);
  if (spec.handrail === 'none') return group;
  const angle = geometry.sweep! / Math.max(1, geometry.wedges.length),
    start = Math.PI / 2,
    rail = radius - 0.04,
    points: THREE.Vector3[] = [];
  for (let i = 0; i <= geometry.wedges.length; i++) {
    const a = start + i * angle;
    points.push(
      new THREE.Vector3(
        side * rail * Math.cos(a),
        Math.max(1, i) * riser + railHeight,
        rail * Math.sin(a),
      ),
    );
  }
  const handrail = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 6, 0.02, 8),
    materials.rail,
  );
  handrail.userData.part = 'rail';
  group.add(handrail);
  geometry.wedges.forEach((wedge: StairWedge, i: number) => {
    const a = start + (i + 0.5) * angle,
      low = wedge.level * riser,
      post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, railHeight, 6),
        materials.rail,
      );
    post.position.set(side * rail * Math.cos(a), low + railHeight / 2, rail * Math.sin(a));
    post.userData.part = 'rail';
    group.add(post);
  });
  return group;
}
export function buildStairFurniture(f: Furniture, context: StairContext = {}): THREE.Group | null {
  if (!isStair(f)) return null;
  const geometry = stairGeometry(f, context),
    { spec } = geometry,
    riser = mm(spec.rise) / spec.steps,
    materials = materialsFor(f),
    group = new THREE.Group();
  if (f.type === 'stair-spiral') group.add(buildSpiral(geometry, spec, riser, materials));
  for (const flight of geometry.flights) group.add(buildFlight(flight, spec, riser, materials));
  if (geometry.landing) group.add(buildLanding(geometry.landing, spec, riser, materials));
  if (f.type !== 'stair-spiral' && geometry.wedges?.length)
    group.add(buildWinders(geometry, spec, riser, materials));
  group.userData.expandedType = f.type;
  group.userData.stair = { steps: spec.steps, rise: spec.rise, riser: spec.riser };
  return group;
}
