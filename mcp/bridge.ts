import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';

export type BridgeConfig = { port: number; token: string; pid: number };
export type Bridge = { config: BridgeConfig; close: () => Promise<void> };
export type BridgeOptions = { port?: number; persist?: boolean };
export type EditorSession = { id: string; name: string; socket: WebSocket; connectedAt: string };
export type RpcResult = { error: unknown } | { result: unknown };
type PendingRequest = {
  resolve: (value: RpcResult) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
  socket: WebSocket;
};
type RpcRequestBody = { sessionId: unknown; method: unknown; args: unknown };
type ClientMessage = {
  type: unknown;
  token: unknown;
  sessionId: unknown;
  name: unknown;
  id: unknown;
  error: unknown;
  result: unknown;
};

export const projectRoot: string = fileURLToPath(new URL('../', import.meta.url));
export const configPath: string = resolve(
  projectRoot,
  process.env.FLOORCERY_BRIDGE_CONFIG || '.floorcery/bridge.json',
);
const methods: ReadonlySet<unknown> = new Set([
  'get_project',
  'search_catalog',
  'search_flooring',
  'get_catalog_item',
  'get_estimate',
  'apply_batch',
  'get_project_schema',
  'set_floor_plan',
  'replace_project',
  'diagnostics',
  'get_insights',
  'propose_batch',
  'get_work_plan',
  'get_room_facts',
  'find_notes',
  'compare_bids',
  'get_systems',
  'check_replacement_fit',
  'undo_agent_batch',
  'capture_view',
  'prepare_render',
  'set_view',
  'list_plans',
  'create_plan',
  'open_plan',
  'rename_plan',
  'duplicate_plan',
  'delete_plan',
]);
const localHosts: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);
export function isLocalHost(value: string | undefined): boolean {
  try {
    return localHosts.has(new URL(`http://${value}`).hostname);
  } catch {
    return false;
  }
}
export function isLocalOrigin(value: string | undefined): boolean {
  try {
    const url = new URL(value as string);
    return ['http:', 'https:'].includes(url.protocol) && localHosts.has(url.hostname);
  } catch {
    return false;
  }
}
const equal = (a: unknown, b: string): boolean =>
  typeof a === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function createBridge({
  port = Number(process.env.FLOORCERY_BRIDGE_PORT || 8750),
  persist = true,
}: BridgeOptions = {}): Promise<Bridge> {
  const token = randomBytes(32).toString('hex'),
    sessions = new Map<unknown, EditorSession>(),
    pending = new Map<unknown, PendingRequest>();
  const send = (res: ServerResponse, status: number, value: unknown): void => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  };
  const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
    if (!isLocalHost(req.headers.host)) return send(res, 403, { error: 'Local connections only' });
    if (req.headers.origin && !isLocalOrigin(req.headers.origin))
      return send(res, 403, { error: 'Local origins only' });
    if (!equal(req.headers.authorization, `Bearer ${token}`))
      return send(res, 401, { error: 'Unauthorized' });
    if (req.method === 'GET' && req.url === '/sessions')
      return send(res, 200, {
        sessions: [...sessions.values()].map(({ id, name, connectedAt }) => ({
          id,
          name,
          connectedAt,
        })),
      });
    if (req.method !== 'POST' || req.url !== '/rpc') return send(res, 404, { error: 'Not found' });
    try {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (Buffer.byteLength(raw) > 5_016_384) {
          send(res, 413, { error: 'Request too large' });
          return;
        }
      }
      const { sessionId, method, args } = JSON.parse(raw) as RpcRequestBody;
      if (!methods.has(method)) return send(res, 400, { error: 'Unknown editor method' });
      const session = sessions.get(sessionId);
      if (!session || session.socket.readyState !== WebSocket.OPEN)
        return send(res, 409, {
          error:
            'Editor session disconnected. Enable agents in the open editor and list sessions again.',
        });
      if (pending.size >= 100) return send(res, 429, { error: 'Too many pending requests' });
      const id = randomUUID();
      const result = await new Promise<RpcResult>((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(Error('Editor timed out. For a batch retry, keep the same requestId.'));
        }, 30000);
        pending.set(id, { resolve, reject, timer, socket: session.socket });
        session.socket.send(JSON.stringify({ type: 'request', id, method, args }));
      });
      send(res, 200, result);
    } catch (error) {
      send(res, 400, { error: (error as Error).message });
    }
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });
  server.on('upgrade', (req, socket, head) => {
    if (!isLocalHost(req.headers.host) || !isLocalOrigin(req.headers.origin)) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws, req));
  });
  sockets.on('connection', (socket: WebSocket) => {
    let sessionId: string | null = null;
    const timer = setTimeout(() => socket.close(1008, 'Authentication required'), 5000);
    socket.on('message', (raw) => {
      try {
        const message = JSON.parse(raw.toString()) as ClientMessage;
        if (!sessionId) {
          if (
            message.type !== 'register' ||
            !equal(message.token, token) ||
            typeof message.sessionId !== 'string' ||
            !/^[a-zA-Z0-9-]{1,120}$/.test(message.sessionId)
          ) {
            socket.close(1008, 'Unauthorized');
            return;
          }
          clearTimeout(timer);
          sessionId = message.sessionId;
          const previous = sessions.get(sessionId);
          previous?.socket.close(1000, 'Session reconnected');
          sessions.set(sessionId, {
            id: sessionId,
            name: String(message.name || 'Floorcery').slice(0, 200),
            socket,
            connectedAt: new Date().toISOString(),
          });
          socket.send(JSON.stringify({ type: 'registered', sessionId }));
          return;
        }
        const request = pending.get(message.id);
        if (!request || request.socket !== socket) return;
        clearTimeout(request.timer);
        pending.delete(message.id);
        request.resolve(message.error ? { error: message.error } : { result: message.result });
      } catch {
        socket.close(1008, 'Invalid message');
      }
    });
    socket.on('error', () => socket.close());
    socket.on('close', () => {
      clearTimeout(timer);
      if (sessions.get(sessionId)?.socket === socket) sessions.delete(sessionId);
      for (const [id, request] of pending)
        if (request.socket === socket) {
          clearTimeout(request.timer);
          pending.delete(id);
          request.reject(
            Error('Editor disconnected. Retry a batch with the same requestId after reconnecting.'),
          );
        }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const config: BridgeConfig = {
    port: (server.address() as AddressInfo).port,
    token,
    pid: process.pid,
  };
  if (persist) {
    await mkdir(dirname(configPath), { recursive: true, mode: 0o700 });
    await writeFile(configPath, JSON.stringify(config), { mode: 0o600 });
  }
  return {
    config,
    async close(): Promise<void> {
      for (const socket of sockets.clients) socket.terminate();
      await new Promise<Error | undefined>((resolve) => server.close(resolve));
      if (persist) {
        try {
          const current = JSON.parse(await readFile(configPath, 'utf8')) as { token?: unknown };
          if (current.token === token) await unlink(configPath);
        } catch {}
      }
    },
  };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const bridge = await createBridge();
  console.error(`Floorcery agent bridge listening on 127.0.0.1:${bridge.config.port}`);
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, async () => {
      await bridge.close();
      process.exit(0);
    });
}
