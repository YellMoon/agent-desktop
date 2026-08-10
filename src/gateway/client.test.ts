import { describe, it, expect, afterEach } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { GatewayClient } from './client';

let server: WebSocketServer | null = null;

afterEach(() => {
  server?.close();
  server = null;
});

async function startServer(): Promise<{
  server: WebSocketServer;
  port: number;
  headers: Record<string, string | undefined>;
  connections: WebSocket[];
}> {
  const s = new WebSocketServer({ port: 0 });
  const headers: Record<string, string | undefined> = {};
  const connections: WebSocket[] = [];
  s.on('connection', (ws, req) => {
    headers.authorization = req.headers.authorization;
    connections.push(ws);
  });
  return new Promise((resolve) => {
    s.on('listening', () => {
      const port = (s.address() as { port: number }).port;
      server = s;
      resolve({ server: s, port, headers, connections });
    });
  });
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('GatewayClient', () => {
  it('连线时携带 Bearer token 并进入 online', async () => {
    const { server: s, port, headers, connections } = await startServer();
    const client = new GatewayClient({ getDialToken: () => Promise.resolve('tok-1') });
    const statuses: string[] = [];
    client.onStatusChange((st) => statuses.push(st));
    await client.connect(`ws://localhost:${port}`, 'dev-1');
    await sleep(50);
    expect(headers.authorization).toBe('Bearer tok-1');
    expect(statuses).toContain('online');
    client.disconnect();
    s.close();
    connections.forEach((ws) => ws.terminate());
  });

  it('收到 chat.invoke 触发 onMessage', async () => {
    const { server: s, port, connections } = await startServer();
    const client = new GatewayClient();
    await client.connect(`ws://localhost:${port}`, 'dev-2');
    await sleep(50);
    s.clients.forEach((ws) => ws.send(JSON.stringify({ type: 'chat.invoke', payload: { requestId: 'r1', text: 'ping desktop' } })));
    const messages: unknown[] = [];
    client.onMessage((f) => messages.push(f));
    await sleep(100);
    expect(messages.length).toBe(1);
    expect((messages[0] as { type: string }).type).toBe('chat.invoke');
    expect(((messages[0] as { payload: { requestId: string } }).payload.requestId)).toBe('r1');
    client.disconnect();
    s.close();
    connections.forEach((ws) => ws.terminate());
  });

  it('send 把帧序列化成 JSON 发出', async () => {
    const { server: s, port, connections } = await startServer();
    const client = new GatewayClient();
    await client.connect(`ws://localhost:${port}`, 'dev-3');
    const received: unknown[] = [];
    connections.forEach((ws) => ws.on('message', (data) => received.push(JSON.parse(String(data)))));
    client.send({ type: 'ping' });
    await sleep(100);
    expect(received.some((f) => (f as { type: string }).type === 'ping')).toBe(true);
    client.disconnect();
    s.close();
    connections.forEach((ws) => ws.terminate());
  });

  it('服务端断开后进入离线并重连（退避后 online）', async () => {
    const { server: s, port, connections } = await startServer();
    const client = new GatewayClient({ reconnectBackoffBaseMs: 30, reconnectBackoffMaxMs: 60 });
    const statuses: string[] = [];
    client.onStatusChange((st) => statuses.push(st));
    await client.connect(`ws://localhost:${port}`, 'dev-4');
    await sleep(50);
    expect(statuses.at(-1)).toBe('online');
    s.clients.forEach((ws) => ws.close());
    await sleep(100);
    expect(statuses).toContain('connecting');
    s.clients.forEach((ws) => ws.terminate());
    await new Promise<void>((resolve) => s.close(() => resolve()));
    const s2 = new WebSocketServer({ port });
    server = s2;
    await sleep(400);
    expect(statuses.at(-1)).toBe('online');
    client.disconnect();
    s2.close();
    connections.forEach((ws) => ws.terminate());
  });

  it('心跳：超时未回 pong 判定离线', async () => {
    const { server: s, port, connections } = await startServer();
    const client = new GatewayClient({ heartbeatMs: 40, heartbeatTimeoutMs: 60, reconnectBackoffBaseMs: 30 });
    const statuses: string[] = [];
    const pings: string[] = [];
    client.onStatusChange((st) => statuses.push(st));
    await client.connect(`ws://localhost:${port}`, 'dev-5');
    connections.forEach((ws) =>
      ws.on('message', (data) => {
        const frame = JSON.parse(String(data)) as { type: string };
        if (frame.type === 'ping') pings.push(frame.type);
      })
    );
    await sleep(150);
    expect(pings.length).toBeGreaterThanOrEqual(1);
    expect(statuses).toContain('connecting');
    client.disconnect();
    s.close();
    connections.forEach((ws) => ws.terminate());
  });

  it('onConnect 在连接建立后触发', async () => {
    const { server: s, port, connections } = await startServer();
    const client = new GatewayClient();
    const connects: number[] = [];
    client.onConnect(() => connects.push(1));
    await client.connect(`ws://localhost:${port}`, 'dev-6');
    await sleep(50);
    expect(connects.length).toBeGreaterThanOrEqual(1);
    client.disconnect();
    s.close();
    connections.forEach((ws) => ws.terminate());
  });
});
