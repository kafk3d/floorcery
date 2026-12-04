import { reactive } from 'vue';
export const localAgentAvailable =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
export const agentConnection = reactive({
  status: 'disconnected',
  message: '',
  sessionId: '',
  lastAction: '',
});
let socket = null,
  api = null,
  pointers = new Set();
export function registerEditorApi(value) {
  api = value;
}
export function isManualInteraction() {
  return pointers.size > 0;
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (event) => pointers.add(event.pointerId), true);
  window.addEventListener('pointerup', (event) => pointers.delete(event.pointerId), true);
  window.addEventListener('pointercancel', (event) => pointers.delete(event.pointerId), true);
  window.addEventListener('blur', () => pointers.clear());
}
export function disconnectAgent() {
  socket?.close();
  socket = null;
  agentConnection.status = 'disconnected';
  agentConnection.message = '';
}
export async function connectAgent() {
  if (!localAgentAvailable) {
    agentConnection.message = 'ui.agent.hosted';
    return;
  }
  if (!api) {
    agentConnection.message = 'ui.editor.the.editor.is.still.starting';
    return;
  }
  disconnectAgent();
  agentConnection.status = 'connecting';
  try {
    const response = await fetch('/__floorcery/bridge', { cache: 'no-store' });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
      throw Error('ui.editor.start.floorcery.with.npm.run.dev.to.enable.local.agents');
    const config = await response.json();
    const channel = new WebSocket(`ws://127.0.0.1:${config.port}`);
    socket = channel;
    let sessionId = sessionStorage.getItem('floorcery:session');
    if (!sessionId) {
      sessionId = crypto.randomUUID();
      sessionStorage.setItem('floorcery:session', sessionId);
    }
    channel.onopen = () =>
      channel.send(
        JSON.stringify({ type: 'register', token: config.token, sessionId, name: document.title }),
      );
    channel.onmessage = async (event) => {
      if (socket !== channel) return;
      const message = JSON.parse(event.data);
      if (message.type === 'registered') {
        agentConnection.status = 'connected';
        agentConnection.sessionId = sessionId;
        return;
      }
      if (message.type !== 'request') return;
      try {
        if (!Object.hasOwn(api, message.method)) throw Error('Unknown editor method');
        const result = await api[message.method](message.args || {});
        if (channel.readyState === WebSocket.OPEN)
          channel.send(JSON.stringify({ id: message.id, result }));
        agentConnection.lastAction = message.method;
      } catch (error) {
        if (channel.readyState === WebSocket.OPEN)
          channel.send(
            JSON.stringify({
              id: message.id,
              error: {
                code: error.code || 'INVALID_REQUEST',
                message: error.message,
                details: error.details,
              },
            }),
          );
      }
    };
    channel.onclose = () => {
      if (socket === channel) {
        socket = null;
        agentConnection.status = 'disconnected';
      }
    };
    channel.onerror = () => {
      if (socket === channel) {
        agentConnection.status = 'disconnected';
        agentConnection.message =
          'ui.editor.could.not.reach.the.local.agent.bridge.restart.the.dev.server.and.connect.again';
      }
    };
  } catch (error) {
    agentConnection.status = 'disconnected';
    agentConnection.message = error.message.startsWith('ui.')
      ? error.message
      : 'ui.editor.could.not.reach.the.local.agent.bridge.restart.the.dev.server.and.connect.again';
  }
}
