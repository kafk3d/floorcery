import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const largestPicture = 16_000_000;

const letsLightThrough = (node: THREE.Object3D): boolean => {
  const { material } = node as THREE.Mesh;
  if (!material || Array.isArray(material)) return false;
  return !material.colorWrite || (material.transparent && material.opacity < 0.5);
};

const drawsWithoutGraphicsCard = (renderer: THREE.WebGLRenderer): boolean => {
  const gl = renderer.getContext(),
    details = gl.getExtension('WEBGL_debug_renderer_info'),
    name = String(gl.getParameter(details ? details.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
};

class SolidOcclusionPass extends GTAOPass {
  override render(...args: Parameters<GTAOPass['render']>): void {
    const [renderer] = args,
      hidden: THREE.Object3D[] = [],
      shadows = renderer.shadowMap.autoUpdate;
    this.scene.traverseVisible((node) => {
      if (letsLightThrough(node)) hidden.push(node);
    });
    for (const node of hidden) node.visible = false;
    renderer.shadowMap.autoUpdate = false;
    try {
      super.render(...args);
    } finally {
      renderer.shadowMap.autoUpdate = shadows;
      for (const node of hidden) node.visible = true;
    }
  }
}

export function ambientOcclusion(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
): () => boolean {
  if (drawsWithoutGraphicsCard(renderer)) return () => false;
  const size = new THREE.Vector2(),
    drawn = new THREE.Vector2();
  let composer: EffectComposer | null = null,
    ratio = 0;
  const build = (): EffectComposer => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }),
      built = new EffectComposer(renderer, target),
      occlusion = new SolidOcclusionPass(scene, camera);
    occlusion.updateGtaoMaterial({ radius: 0.45, thickness: 0.6, scale: 1.25, samples: 16 });
    occlusion.blendIntensity = 0.9;
    built.addPass(new RenderPass(scene, camera));
    built.addPass(occlusion);
    built.addPass(new OutputPass());
    return built;
  };
  return () => {
    renderer.getDrawingBufferSize(drawn);
    if (drawn.x * drawn.y > largestPicture) return false;
    composer ||= build();
    const pixelRatio = renderer.getPixelRatio(),
      { x, y } = renderer.getSize(new THREE.Vector2());
    if (pixelRatio !== ratio || x !== size.x || y !== size.y) {
      ratio = pixelRatio;
      size.set(x, y);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(x, y);
    }
    composer.render();
    return true;
  };
}
