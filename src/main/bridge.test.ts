import { describe, it, expect, vi } from 'vitest';
import { EventBus } from './bus';
import { wireRemoteBridge, BridgePipelineHooks } from './bridge';

class FakeClient {
  statusHandlers: Array<(s: string) => void> = [];
  messageHandlers: Array<(f: any) => void> = [];
  connectHandlers: Array<() => void> = [];
  sent: any[] = [];
  send(f: any) {
    this.sent.push(f);
  }
  onStatusChange(h: (s: string) => void): () => void {
    this.statusHandlers.push(h);
    return () => {};
  }
  onMessage(h: (f: any) => void): () => void {
    this.messageHandlers.push(h);
    return () => {};
  }
  onConnect(h: () => void): () => void {
    this.connectHandlers.push(h);
    return () => {};
  }
}

function makeInvoker(chat?: BridgePipelineHooks['chat']): BridgePipelineHooks {
  return {
    chat:
      chat ??
      (async () => ({
        ok: true,
        messages: [],
        sessionId: 's'
      }))
  };
}

describe('wireRemoteBridge', () => {
  it('chat.invoke 触发 pipeline.chat 并把事件带 requestId 转发到网关', async () => {
    const bus = new EventBus();
    const client = new FakeClient();
    const invoker = makeInvoker(async (text, _sessionId, onEvent) => {
      onEvent?.({ event: 'message', requestId: '', data: { delta: text } });
      return { ok: true, messages: [], sessionId: 's' };
    });
    wireRemoteBridge(bus, client, invoker);

    client.messageHandlers[0]({ type: 'chat.invoke', payload: { requestId: 'req-1', text: 'hi from mini' } });
    await new Promise((r) => setTimeout(r, 10));

    const event = client.sent.find((f) => f.type === 'chat.event');
    expect(event).toBeTruthy();
    expect(event.payload.requestId).toBe('req-1');
    expect(event.payload.event).toBe('message');
    expect(event.payload.data.delta).toBe('hi from mini');
  });

  it('完成时发送 done 事件', async () => {
    const bus = new EventBus();
    const client = new FakeClient();
    const invoker = makeInvoker();
    wireRemoteBridge(bus, client, invoker);
    client.messageHandlers[0]({ type: 'chat.invoke', payload: { requestId: 'req-2', text: 'task' } });
    await new Promise((r) => setTimeout(r, 10));
    const done = client.sent.find((f) => f.type === 'chat.event' && f.payload.event === 'done');
    expect(done).toBeTruthy();
    expect(done.payload.requestId).toBe('req-2');
  });

  it('桥接线返回后解除所有订阅', async () => {
    const bus = new EventBus();
    const client = new FakeClient();
    const unsubscribe = wireRemoteBridge(bus, client, makeInvoker());
    unsubscribe();
    client.messageHandlers.forEach((h) => h({ type: 'chat.invoke', payload: { requestId: 'x', text: 'y' } }));
    expect(client.sent).toHaveLength(0);
  });

  it('上线推送 device.status', async () => {
    const bus = new EventBus();
    const client = new FakeClient();
    wireRemoteBridge(bus, client, makeInvoker());
    client.connectHandlers.forEach((h) => h());
    const status = client.sent.find((f) => f.type === 'device.status');
    expect(status).toBeTruthy();
    expect(status.payload.state).toBe('online');
  });
});
