import { reactive } from 'vue';
import type { createEditorApi } from '../editor/editorApi.ts';

type AgentApi = Omit<
  ReturnType<typeof createEditorApi>,
  'review_proposal' | 'withdraw_proposal' | 'close_proposals'
>;
type BridgeApi = Record<string, (args: never) => unknown>;
type BridgeMessage = {
  type: string;
  id: string | number;
  method: string;
  args?: Record<string, unknown>;
};
type AgentConnection = {
  status: 'disconnected' | 'connecting' | 'connected';
  message: string;
  sessionId: string;
  lastAction: string;
};
type BridgeError = Error & { code?: string; details?: unknown };

export const localAgentAvailable: boolean =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
export const agentConnection = reactive<AgentConnection>({
  status: 'disconnected',
  message: '',
  sessionId: '',
  lastAction: '',
});
let socket: WebSocket | null = null,
  api: BridgeApi | null = null,
  pointers = new Set<number>();
export function registerEditorApi(value: AgentApi): void {
  api = value;
}
export function isManualInteraction(): boolean {
  return pointers.size > 0;
}
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (event) => pointers.add(event.pointerId), true);
  window.addEventListener('pointerup', (event) => pointers.delete(event.pointerId), true);
  window.addEventListener('pointercancel', (event) => pointers.delete(event.pointerId), true);
  window.addEventListener('blur', () => pointers.clear());
}
export function disconnectAgent(): void {
  socket?.close();
  socket = null;
  agentConnection.status = 'disconnected';
  agentConnection.message = '';
}
export async function connectAgent(): Promise<void> {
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
    const config = (await response.json()) as { port: number; token: string };
    const channel = new WebSocket(`ws://127.0.0.1:${config.port}`);
    socket = channel;
    let sessionId: string | null = sessionStorage.getItem('floorcery:session');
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
      const message = JSON.parse(event.data) as BridgeMessage;
      if (message.type === 'registered') {
        agentConnection.status = 'connected';
        agentConnection.sessionId = sessionId as string;
        return;
      }
      if (message.type !== 'request') return;
      try {
        if (!Object.hasOwn(api as BridgeApi, message.method)) throw Error('Unknown editor method');
        const result = await (api as BridgeApi)[message.method]((message.args || {}) as never);
        if (channel.readyState === WebSocket.OPEN)
          channel.send(JSON.stringify({ id: message.id, result }));
        agentConnection.lastAction = message.method;
      } catch (error) {
        if (channel.readyState === WebSocket.OPEN)
          channel.send(
            JSON.stringify({
              id: message.id,
              error: {
                code: (error as BridgeError).code || 'INVALID_REQUEST',
                message: (error as BridgeError).message,
                details: (error as BridgeError).details,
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
    agentConnection.message = (error as BridgeError).message.startsWith('ui.')
      ? (error as BridgeError).message
      : 'ui.editor.could.not.reach.the.local.agent.bridge.restart.the.dev.server.and.connect.again';
  }
}
