import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { request } from 'node:http';
import { GatewayServer, GatewayServerOptions } from './server.js';
import { AuthService, MemoryDeviceRegistry } from './auth.js';
import { OfflineQueue } from './queue.js';
import { GatewayFrame } from '../../src/gateway/protocol.js';
import WebSocket from 'ws';

const SIGNING = 'server-signing-key';
const SECRET = 'super-secret-xyz';

function makeOptions(): GatewayServerOptions {
  const auth = new AuthService(SIGNING, new MemoryDeviceRegistry());
  auth.register('dev-1', SECRET);
  return { auth, queue: new OfflineQueue({ ttlMs: 60_000 }) };
}

function httpJson(port: number, path: string, body: unknown): Promise<{ status: number; data: unknown }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(payload)
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, data: raw ? JSON.parse(raw) : null }));
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function openJsonWs(port: number, name: string, token?: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}?name=${name}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {}
    });
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

function waitFor<T>(getFrame: () => T | undefined, timeoutMs = 2000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const f = getFrame();
      if (f !== undefined) {
        clearInterval(timer);
        resolve(f);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('timeout waiting for frame'));
      }
    }, 20);
  });
}

function collect(ws: WebSocket): GatewayFrame[] {
  const frames: GatewayFrame[] = [];
  ws.on('message', (data) => {
    const f = JSON.parse((data as Buffer).toString()) as GatewayFrame;
    frames.push(f);
  });
  return frames;
}

describe('GatewayServer', () => {
  let opts: GatewayServerOptions;
  let server: GatewayServer;
  let port: number;

  beforeAll(async () => {
    opts = makeOptions();
    server = new GatewayServer(opts);
    port = await server.listen();
  });

  afterAll(async () => {
    await server.close();
  });

  it('REST: register 后 bind 返回 device token，dial 返回 dial token', async () => {
    const reg = await httpJson(port, '/api/device/register', { deviceId: 'dev-1', secret: SECRET });
    expect(reg.status).toBe(200);
    expect(reg.data).toEqual({ ok: true });

    const bind = await httpJson(port, '/api/device/bind', { deviceId: 'dev-1', secret: SECRET });
    expect(bind.status).toBe(200);
    expect(typeof (bind.data as { deviceToken?: string }).deviceToken).toBe('string');

    const dial = await httpJson(port, '/api/device/dial', { deviceId: 'dev-1', secret: SECRET });
    expect(dial.status).toBe(200);
    expect(typeof (dial.data as { dialToken?: string }).dialToken).toBe('string');
  });

  it('REST: bind/dial 用错误 secret 返回 401', async () => {
    const bind = await httpJson(port, '/api/device/bind', { deviceId: 'dev-1', secret: 'wrong' });
    expect(bind.status).toBe(401);
    const dial = await httpJson(port, '/api/device/dial', { deviceId: 'dev-1', secret: 'wrong' });
    expect(dial.status).toBe(401);
  });

  it('WSS: 携带合法 dial token 可连上，非法被拒', async () => {
    const dial = await httpJson(port, '/api/device/dial', { deviceId: 'dev-1', secret: SECRET });
    const dialToken = (dial.data as { dialToken: string }).dialToken;
    const ok = await openJsonWs(port, 'desktop', dialToken);
    ok.close();
    await expect(openJsonWs(port, 'desktop', 'not-a-token')).rejects.toThrow();
  });

  it('全链路：小程序 chat.send → 桌面 chat.invoke（离线队列补投）→ 回传 chat.event', async () => {
    const dial = await httpJson(port, '/api/device/dial', { deviceId: 'dev-1', secret: SECRET });
    const dialToken = (dial.data as { dialToken: string }).dialToken;
    const bind = await httpJson(port, '/api/device/bind', { deviceId: 'dev-1', secret: SECRET });
    const deviceToken = (bind.data as { deviceToken: string }).deviceToken;

    const desktop = await openJsonWs(port, 'desktop', dialToken);
    desktop.close();
    await new Promise((r) => setTimeout(r, 120));

    const mini = await openJsonWs(port, 'mini', deviceToken);
    const desktop2 = await openJsonWs(port, 'desktop', dialToken);
    const desktopCollected = collect(desktop2);
    mini.send(JSON.stringify({ type: 'chat.send', payload: { deviceId: 'dev-1', text: '离线时发的' } }));

    const first = await waitFor<GatewayFrame>(() => desktopCollected.find((f) => f.type === 'chat.invoke'));
    expect((first as { payload: { text: string } }).payload.text).toBe('离线时发的');
    expect(first.type).toBe('chat.invoke');

    const reqId = (first as { payload: { requestId: string } }).payload.requestId;
    const miniCollected = collect(mini);
    desktop2.send(
      JSON.stringify({ type: 'chat.event', payload: { requestId: reqId, event: 'message', data: { delta: '收到' } } })
    );
    const arrived = await waitFor<GatewayFrame>(() => miniCollected.find((f) => f.type === 'chat.event'));
    expect((arrived as { payload: { event: string } }).payload.event).toBe('message');

    mini.close();
    desktop2.close();
  });

  it('WSS: 桌面拨回后在线消息实时转发（不入队）', async () => {
    const dial = await httpJson(port, '/api/device/dial', { deviceId: 'dev-1', secret: SECRET });
    const dialToken = (dial.data as { dialToken: string }).dialToken;
    const bind = await httpJson(port, '/api/device/bind', { deviceId: 'dev-1', secret: SECRET });
    const deviceToken = (bind.data as { deviceToken: string }).deviceToken;

    const mini = await openJsonWs(port, 'mini', deviceToken);
    const desktop = await openJsonWs(port, 'desktop', dialToken);
    const desktopCollected = collect(desktop);
    mini.send(JSON.stringify({ type: 'chat.send', payload: { deviceId: 'dev-1', text: '实时消息' } }));
    const invoke = await waitFor<GatewayFrame>(() => desktopCollected.find((f) => f.type === 'chat.invoke'));
    expect((invoke as { payload: { text: string } }).payload.text).toBe('实时消息');
    mini.close();
    desktop.close();
  });
});