import { describe, it, expect } from 'vitest';
import { WebSocketServer } from 'ws';
import { GatewayClient } from '../gateway/client';
import { EventBus } from './bus';
import { wireRemoteBridge } from './bridge';

describe('远程闭环（root client + scripted peer gateway）', () => {
  it('chat.invoke → bridge → pipeline → chat.event（带一致 requestId）', async () => {
    const server = new WebSocketServer({ port: 0 });
    const port: number = await new Promise((resolve) =>
      server.on('listening', () => resolve((server.address() as { port: number }).port))
    );

    const bus = new EventBus();
    const seenEvents: unknown[] = [];
    const invoker = {
      chat: async (text: string, _sessionId: string | undefined, onEvent?: (e: unknown) => void) => {
        onEvent?.({ event: 'message', requestId: '', data: { delta: `reply:${text}` } });
        return { ok: true, messages: [], sessionId: 's' };
      }
    };

    const client = new GatewayClient({ getDialToken: async () => 'tok' });
    wireRemoteBridge(bus, client, invoker as never);

    server.on('connection', (ws) => {
      ws.on('message', (data) => {
        const f = JSON.parse(data.toString());
        if (f.type === 'chat.event') seenEvents.push(f);
      });
      ws.send(JSON.stringify({ type: 'chat.invoke', payload: { requestId: 'loop-1', text: 'remote hello' } }));
    });

    await client.connect(`ws://127.0.0.1:${port}`, 'dev-1');
    await new Promise((r) => setTimeout(r, 250));

    const ev = seenEvents.find((e: any) => (e as { payload: { event: string } }).payload.event === 'message') as any;
    expect(ev).toBeTruthy();
    expect(ev.payload.requestId).toBe('loop-1');
    expect(ev.payload.data.delta).toBe('reply:remote hello');

    client.disconnect();
    server.close();
  });
});
