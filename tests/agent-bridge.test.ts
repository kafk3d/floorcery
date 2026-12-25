import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { WebSocket } from 'ws';
import { createBridge } from '../mcp/bridge.ts';

test('bridge requires credentials, rejects foreign origins and routes requests only to the chosen session', async () => {
  const bridge = await createBridge({ port: 0, persist: false });
  const base = `http://127.0.0.1:${bridge.config.port}`,
    headers = { Authorization: `Bearer ${bridge.config.token}` };
  const clients: WebSocket[] = [];
  try {
    assert.equal((await fetch(`${base}/sessions`)).status, 401);
    assert.equal(
      (await fetch(`${base}/sessions`, { headers: { ...headers, Origin: 'https://evil.example' } }))
        .status,
      403,
    );
    const rebinding = await new Promise<number | undefined>((resolve, reject) => {
      const request = http.get(
        `${base}/sessions`,
        { headers: { ...headers, Host: 'evil.example' } },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      );
      request.on('error', reject);
    });
    assert.equal(rebinding, 403);
    for (const id of ['one', 'two']) {
      const ws = new WebSocket(base.replace('http:', 'ws:'), { origin: 'http://localhost:5173' });
      clients.push(ws);
      await once(ws, 'open');
      ws.send(
        JSON.stringify({ type: 'register', token: bridge.config.token, sessionId: id, name: id }),
      );
      await once(ws, 'message');
      ws.on('message', (raw) => {
        const message = JSON.parse(raw as unknown as string);
        ws.send(
          JSON.stringify({ id: message.id, result: { session: id, method: message.method } }),
        );
      });
    }
    const list: { sessions: { id: string }[] } = await (
      await fetch(`${base}/sessions`, { headers })
    ).json();
    assert.deepEqual(
      list.sessions.map((s) => s.id),
      ['one', 'two'],
    );
    const response = await (
      await fetch(`${base}/rpc`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ sessionId: 'two', method: 'get_project', args: {} }),
      })
    ).json();
    assert.equal(response.result.session, 'two');
    assert.equal(
      (
        await fetch(`${base}/rpc`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ sessionId: 'missing', method: 'get_project' }),
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await fetch(`${base}/rpc`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ sessionId: 'one', method: 'eval' }),
        })
      ).status,
      400,
    );
    for (const method of ['get_insights', 'propose_batch'])
      assert.equal(
        (
          await fetch(`${base}/rpc`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ sessionId: 'one', method, args: {} }),
          })
        ).status,
        200,
      );
    assert.equal(
      (
        await fetch(`${base}/rpc`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ sessionId: 'one', method: 'review_proposal', args: {} }),
        })
      ).status,
      400,
    );
  } finally {
    for (const socket of clients) socket.terminate();
    await bridge.close();
  }
});
