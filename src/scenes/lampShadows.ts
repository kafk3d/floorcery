import * as THREE from 'three';
import {
  castLamp,
  lampMap,
  lampRays,
  lampSlots,
  type LampBlocker,
} from '../architecture/core/lampReach.ts';

type Lamp = { x: number; y: number; z: number };
const uniforms = {
  lampReach: { value: reachTexture(1) },
  lampRows: { value: 1 },
};
let walls: readonly LampBlocker[] | null = null,
  leaves: readonly LampBlocker[] = [],
  stale = false,
  shaded = false,
  cast: (Lamp & { walls: readonly LampBlocker[]; map: Float32Array })[] = [];

function reachTexture(lamps: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    lampMap(lamps),
    lampRays,
    lamps * lampSlots,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export const lampAnchor = 'getPointLightInfo( pointLight, geometryPosition, directLight );',
  lampEnd =
    'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
const lampShade = `
    directLight.color *= lampClear( geometryPosition + geometryNormal * 0.03 - pointLight.position, float( UNROLLED_LOOP_INDEX ) );`;
const lampClear = `
uniform sampler2D lampReach;
uniform float lampRows;
float lampClear( const in vec3 viewRay, const in float lamp ) {
  vec3 ray = ( vec4( viewRay, 0.0 ) * viewMatrix ).xyz;
  float reach = max( length( ray.xz ), 0.0001 );
  float turn = atan( ray.z, ray.x ) / 6.283185307;
  float clear = 1.0;
  for ( int slot = 0; slot < ${lampSlots}; slot ++ ) {
    vec4 wall = texture2D( lampReach, vec2( turn, ( lamp * ${lampSlots}.0 + float( slot ) + 0.5 ) / lampRows ) );
    float past = smoothstep( wall.x + 0.01, wall.x + 0.04, reach );
    if ( past == 0.0 ) break;
    float enter = ray.y * wall.x / reach;
    float leave = ray.y * min( wall.y, reach ) / reach;
    float under = smoothstep( 0.0, 0.02, wall.z - min( enter, leave ) );
    float over = smoothstep( 0.0, 0.02, max( enter, leave ) - wall.w );
    clear *= 1.0 - past * max( under, over );
  }
  return clear;
}
`;

function litLamps(shade: string): string {
  const { lights_fragment_begin: lights } = THREE.ShaderChunk,
    start = lights.indexOf(lampAnchor) + lampAnchor.length,
    end = lights.indexOf(lampEnd, start) + lampEnd.length;
  return `${lights.slice(0, start)}
    if ( directLight.visible ) {${shade}
    if ( directLight.color != vec3( 0.0 ) ) {${lights.slice(start, end)}
    }}${lights.slice(end)}`;
}

THREE.MeshStandardMaterial.prototype.customProgramCacheKey = () => (shaded ? 'lamps' : '');
THREE.MeshStandardMaterial.prototype.onBeforeCompile = (shader) => {
  if (shaded) Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = `${shaded ? lampClear : ''}${shader.fragmentShader.replace(
    '#include <lights_fragment_begin>',
    litLamps(shaded ? lampShade : ''),
  )}`;
};

export function blockLamps(
  still: readonly LampBlocker[] | null,
  moving: readonly LampBlocker[],
): void {
  walls = still;
  leaves = moving;
  stale = true;
}

export function castLampShadows(this: THREE.Scene): void {
  if (shaded !== Boolean(walls)) {
    shaded = !shaded;
    this.traverse((node) => {
      for (const material of [(node as THREE.Mesh).material].flat())
        if (material instanceof THREE.MeshStandardMaterial) material.needsUpdate = true;
    });
  }
  if (!walls) return;
  const solid = walls,
    lamps: Lamp[] = [];
  this.traverseVisible((node) => {
    if (!(node as THREE.PointLight).isPointLight) return;
    const at = node.matrixWorld.elements;
    lamps.push({ x: at[12], y: at[13], z: at[14] });
  });
  const count = Math.max(1, lamps.length),
    rows = count * lampSlots,
    same = (a: Lamp | undefined, b: Lamp): boolean => a?.x === b.x && a.y === b.y && a.z === b.z;
  if (
    !stale &&
    uniforms.lampRows.value === rows &&
    lamps.every((lamp, index) => same(cast[index], lamp))
  )
    return;
  stale = false;
  if (uniforms.lampReach.value.image.height !== rows) {
    uniforms.lampReach.value.dispose();
    uniforms.lampReach.value = reachTexture(count);
  }
  const texture = uniforms.lampReach.value,
    data = texture.image.data as Float32Array;
  cast = lamps.map(
    (lamp) =>
      cast.find((item) => item.walls === solid && same(item, lamp)) || {
        ...lamp,
        walls: solid,
        map: castLamp(lamp, solid, lampMap()),
      },
  );
  cast.forEach(({ map, ...lamp }, index) => {
    const part = data.subarray(index * map.length, (index + 1) * map.length);
    part.set(map);
    castLamp(lamp, leaves, part);
  });
  uniforms.lampRows.value = rows;
  texture.needsUpdate = true;
}
