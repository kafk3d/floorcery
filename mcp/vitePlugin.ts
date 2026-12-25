import type { Plugin, ViteDevServer } from 'vite';
import { createBridge, isLocalHost, isLocalOrigin } from './bridge.ts';
export function floorceryAgents(): Plugin {
  return {
    name: 'floorcery-agents',
    async configureServer(server: ViteDevServer): Promise<void> {
      const bridge = await createBridge({ port: Number(process.env.FLOORCERY_BRIDGE_PORT || 0) });
      server.httpServer?.once('close', () => {
        void bridge.close();
      });
      server.middlewares.use('/__floorcery/bridge', (req, res) => {
        if (
          req.method !== 'GET' ||
          !isLocalHost(req.headers.host) ||
          (req.headers.origin && !isLocalOrigin(req.headers.origin)) ||
          req.headers['sec-fetch-site'] === 'cross-site'
        ) {
          res.writeHead(403);
          res.end();
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'Cross-Origin-Resource-Policy': 'same-origin',
        });
        res.end(JSON.stringify(bridge.config));
      });
    },
  };
}
