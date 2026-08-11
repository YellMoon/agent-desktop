import { createServer, Server as HttpServer, IncomingMessage, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { AuthService, DeviceClaims } from './auth.js';
import { OfflineQueue } from './queue.js';
import { parseGatewayFrame, GatewayFrame, ParseResult } from '../../src/gateway/protocol.js';

export interface GatewayServerOptions {
  auth: AuthService;
  queue: OfflineQueue;
  logger?: Pick<Console, 'warn' | 'error'>;
}

type SessionKind = 'desktop' | 'mini';

interface Session {
  kind: SessionKind;
  deviceId: string;
  ws: WebSocket;
}

function randomRequestId(): string {
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `req_${time}_${rand.padEnd(6, '0')}`;
}

function dataToText(data: unknown): string {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString();
  if (Array.isArray(data)) {
    return Buffer.concat(data.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(String(part))))).toString();
  }
  return String(data);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

export class GatewayServer {
  private http: HttpServer;
  private wss: WebSocketServer;
  private sessions = new Map<WebSocket, Session>();
  private logger: Pick<Console, 'warn' | 'error'>;

  constructor(private options: GatewayServerOptions) {
    this.logger = options.logger ?? console;
    this.http = createServer((req, res) => {
      void this.handleHttp(req, res);
    });
    this.wss = new WebSocketServer({ noServer: true });
    this.http.on('upgrade', (req, socket, head) => {
      void this.handleUpgrade(req, socket, head);
    });
  }

  listen(): Promise<number> {
    return new Promise((resolve) => {
      this.http.listen(0, '127.0.0.1', () => {
        const addr = this.http.address() as AddressInfo;
        resolve(addr.port);
      });
    });
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      for (const session of this.sessions.values()) session.ws.terminate();
      this.sessions.clear();
      let pending = 2;
      const done = (): void => {
        pending--;
        if (pending === 0) resolve();
      };
      this.wss.close(done);
      this.http.close(done);
    });
  }

  private async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    socket.on('error', () => {});
    const claims = await this.authenticate(req.headers.authorization);
    if (claims === null) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.handleWs(ws, req.url ?? '', claims);
    });
  }

  private handleWs(ws: WebSocket, url: string, claims: DeviceClaims): void {
    const session: Session = { kind: this.sessionKind(url), deviceId: claims.deviceId, ws };
    this.sessions.set(ws, session);
    ws.on('message', (data) => this.onFrame(ws, claims, session.kind, data));
    ws.on('close', () => this.sessions.delete(ws));
    ws.on('error', () => this.sessions.delete(ws));
    if (session.kind === 'desktop') this.flushQueue(ws, claims.deviceId);
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'POST') {
      this.writeJson(res, 405, { error: 'method not allowed' });
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readBody(req));
    } catch {
      this.writeJson(res, 400, { error: 'invalid JSON' });
      return;
    }
    const body = parsed as { deviceId?: unknown; secret?: unknown };
    const deviceId = typeof body?.deviceId === 'string' ? body.deviceId : '';
    const secret = typeof body?.secret === 'string' ? body.secret : '';
    await this.routeHttp(res, req.url ?? '', deviceId, secret);
  }

  private async routeHttp(res: ServerResponse, pathname: string, deviceId: string, secret: string): Promise<void> {
    const auth = this.options.auth;
    if (pathname === '/api/device/register') {
      auth.register(deviceId, secret);
      this.writeJson(res, 200, { ok: true });
      return;
    }
    if (pathname === '/api/device/bind') {
      if (!auth.verify(deviceId, secret)) {
        this.writeJson(res, 401, { error: 'unauthorized' });
        return;
      }
      this.writeJson(res, 200, { ok: true, deviceToken: await auth.issueToken(deviceId, 'device') });
      return;
    }
    if (pathname === '/api/device/dial') {
      if (!auth.verify(deviceId, secret)) {
        this.writeJson(res, 401, { error: 'unauthorized' });
        return;
      }
      this.writeJson(res, 200, { ok: true, dialToken: await auth.issueToken(deviceId, 'dial') });
      return;
    }
    this.writeJson(res, 404, { error: 'not found' });
  }

  private async authenticate(authorization: string | undefined): Promise<DeviceClaims | null> {
    if (!authorization) return null;
    const match = /^Bearer\s+(\S+)$/.exec(authorization);
    if (match === null) return null;
    return await this.options.auth.verifyToken(match[1]);
  }

  private sessionKind(url: string): SessionKind {
    try {
      return new URL(url, 'http://gateway.local').searchParams.get('name') === 'mini' ? 'mini' : 'desktop';
    } catch {
      return 'desktop';
    }
  }

  private onFrame(ws: WebSocket, claims: DeviceClaims, kind: SessionKind, data: unknown): void {
    const frame = this.parseFrame(data, kind);
    if (frame === null) return;
    if (frame.type === 'ping') {
      this.send(ws, { type: 'pong' });
      return;
    }
    if (kind === 'desktop') {
      if (frame.type === 'chat.event' || frame.type === 'device.status') this.relayToMini(claims.deviceId, frame);
      return;
    }
    if (frame.type === 'chat.send') {
      const { deviceId, sessionId, text } = frame.payload;
      const desktop = this.desktopFor(deviceId);
      const invoke: GatewayFrame = {
        type: 'chat.invoke',
        payload: { requestId: randomRequestId(), ...(sessionId !== undefined ? { sessionId } : {}), text }
      };
      if (desktop !== undefined) this.send(desktop.ws, invoke);
      else this.options.queue.enqueue({ deviceId, ...(sessionId !== undefined ? { sessionId } : {}), text });
    }
  }

  private parseFrame(data: unknown, kind: SessionKind): GatewayFrame | null {
    let raw: unknown;
    try {
      raw = JSON.parse(dataToText(data));
    } catch {
      this.logger.warn(`gateway: dropping non-JSON message from ${kind}`);
      return null;
    }
    const parsed: ParseResult<GatewayFrame> = parseGatewayFrame(raw);
    if (!parsed.ok) {
      this.logger.warn(`gateway: dropping invalid ${kind} frame: ${parsed.error}`);
      return null;
    }
    return parsed.value;
  }

  private desktopFor(deviceId: string): Session | undefined {
    for (const session of this.sessions.values()) {
      if (session.kind === 'desktop' && session.deviceId === deviceId) return session;
    }
    return undefined;
  }

  private relayToMini(deviceId: string, frame: GatewayFrame): void {
    for (const session of this.sessions.values()) {
      if (session.kind === 'mini' && session.deviceId === deviceId) this.send(session.ws, frame);
    }
  }

  private flushQueue(ws: WebSocket, deviceId: string): void {
    for (const entry of this.options.queue.dequeueAll(deviceId)) {
      this.send(ws, {
        type: 'chat.invoke',
        payload: { requestId: randomRequestId(), ...(entry.sessionId !== undefined ? { sessionId: entry.sessionId } : {}), text: entry.text }
      });
    }
  }

  private send(ws: WebSocket, frame: GatewayFrame): void {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
  }

  private writeJson(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  }
}