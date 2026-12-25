import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import assets from '../src/catalog/bundledAssets.json' with { type: 'json' };

const root = new URL('../', import.meta.url);
const origin = 'http://floorcery-assets.test';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const { pathname } = url;
    if (pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>',
      });
    if (/^\/three\/(build|examples\/jsm)\/[\w/.-]+\.js$/.test(pathname))
      return route.fulfill({
        contentType: 'text/javascript',
        path: fileURLToPath(new URL(`node_modules${pathname}`, root)),
      });
    if (Object.values(assets).some((asset) => `/${asset.file}` === pathname))
      return route.fulfill({ path: fileURLToPath(new URL(`public${pathname}`, root)) });
    return route.abort();
  });
  await page.goto(origin);
  const images = await page.evaluate(
    async (models) => {
      const THREE = await import('three');
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      const loader = new GLTFLoader();
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight('#fff8eb', '#8d8a82', 2));
      const key = new THREE.DirectionalLight('#fff7e9', 1.65);
      key.position.set(-3, 5, -4);
      scene.add(key);
      const fill = new THREE.DirectionalLight('#e5ecff', 0.45);
      fill.position.set(3, 2, 4);
      scene.add(fill);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      const output: Record<string, { plan: string; previews: string }> = {};
      const previewCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
      function image() {
        const url = renderer.domElement.toDataURL('image/webp', 0.88);
        if (!url.startsWith('data:image/webp;')) throw new Error('WebP rendering is unavailable.');
        return url.split(',')[1];
      }
      for (const [id, file] of models) {
        const { scene: model } = await loader.loadAsync(`/${file}`);
        const bounds = new THREE.Box3().setFromObject(model);
        const { x, y, z } = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const longest = Math.max(x, z);
        renderer.setSize(
          Math.max(1, Math.round((384 * x) / longest)),
          Math.max(1, Math.round((384 * z) / longest)),
        );
        const camera = new THREE.OrthographicCamera(-x / 2, x / 2, z / 2, -z / 2, 0.01, y + 20);
        camera.position.set(center.x, bounds.max.y + 5, center.z);
        camera.up.set(0, 0, -1);
        camera.lookAt(center);
        scene.add(model);
        renderer.render(scene, camera);
        const plan = image();
        previewCamera.position.copy(center).addScaledVector(new THREE.Vector3(0.82, 0.68, 1), 5);
        previewCamera.lookAt(center);
        previewCamera.updateMatrixWorld();
        const projected = new THREE.Box3();
        for (const px of [bounds.min.x, bounds.max.x])
          for (const py of [bounds.min.y, bounds.max.y])
            for (const pz of [bounds.min.z, bounds.max.z])
              projected.expandByPoint(
                new THREE.Vector3(px, py, pz).applyMatrix4(previewCamera.matrixWorldInverse),
              );
        const size = projected.getSize(new THREE.Vector3());
        const middle = projected.getCenter(new THREE.Vector3());
        const half = Math.max(size.x, size.y) * 0.545;
        previewCamera.left = middle.x - half;
        previewCamera.right = middle.x + half;
        previewCamera.bottom = middle.y - half;
        previewCamera.top = middle.y + half;
        previewCamera.updateProjectionMatrix();
        renderer.setSize(256, 256);
        renderer.render(scene, previewCamera);
        output[id] = { plan, previews: image() };
        scene.remove(model);
      }
      renderer.dispose();
      return output;
    },
    Object.entries(assets)
      .filter(([, asset]) => asset.licenseId === 'CC0-1.0')
      .map(([id, asset]) => [id, asset.file] as [string, string]),
  );
  for (const angle of ['plan', 'previews'] as const) {
    const directory = new URL(`public/catalog/${angle}/`, root);
    await mkdir(directory, { recursive: true });
    for (const [id, views] of Object.entries(images))
      await writeFile(new URL(`${id}.webp`, directory), Buffer.from(views[angle], 'base64'));
  }
  console.log(
    `Rendered overhead and angled images for ${Object.keys(images).length} furniture models.`,
  );
} finally {
  await browser.close();
}
