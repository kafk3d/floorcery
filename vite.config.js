import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { floorceryAgents } from './mcp/vitePlugin.mjs';

export default defineConfig({
  plugins: [vue(), tailwindcss(), floorceryAgents()],
  publicDir: 'public',
  optimizeDeps: {
    include: [
      'vue',
      '@lucide/vue',
      '@floating-ui/vue',
      'zod',
      'three',
      'three/addons/controls/OrbitControls.js',
      'three/addons/controls/TransformControls.js',
      'three/addons/controls/PointerLockControls.js',
      'three/addons/geometries/RoundedBoxGeometry.js',
      'three/addons/environments/RoomEnvironment.js',
      'three/addons/renderers/CSS2DRenderer.js',
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/utils/SkeletonUtils.js',
    ],
  },
  build: { target: 'esnext', rollupOptions: { input: ['index.html', 'agents/index.html'] } },
});
