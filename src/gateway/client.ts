import WebSocket from 'ws';
import { GatewayFrame } from './protocol';

export type GatewayClientStatus = 'offline' | 'connecting' | 'online';

export interface GatewayClientOptions {
  heartbeatMs?: number;
  heartbeatTimeoutMs?: number;
  reconnectBackoffBaseMs?: number;
  reconnectBackoffMaxMs?: number;
  getDialToken?: () => Promise<string>;
}

export class GatewayClient {
  private readonly options: GatewayClientOptions;
  private ws: WebSocket | null = null;
  private wsUrl = '';
  private deviceId = '';
  private closedByUser = false;
  private status: GatewayClientStatus = 'offline';
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backoff = 0;
  private lastPong = Date.now();
  private readonly statusHandlers = new Set<(s: GatewayClientStatus) => void>();
  private readonly messageHandlers = new Set<(f: GatewayFrame) => void>();
  private readonly connectHandlers = new Set<() => void>();

  constructor(options: GatewayClientOptions = {}) {
    this.options = options;
  }

  connect(wsUrl: string, deviceId: string): Promise<void> {
    this.closedByUser = false;
    this.wsUrl = wsUrl;
    this.deviceId = deviceId;
    return this.open(wsUrl, deviceId);
  }

  private async open(wsUrl: string, deviceId: string): Promise<void> {
    void deviceId;
    this.setStatus('connecting');
    const token = this.options.getDialToken ? await this.options.getDialToken() : '';
    const socket = new WebSocket(wsUrl, {
      headers: token ? { authorization: 'Bearer ' + token } : {}
    });
    this.ws = socket;
    await new Promise<void>((resolve, reject) => {
      socket.on('open', () => {
        this.backoff = 0;
        this.lastPong = Date.now();
        this.startHeartbeat();
        this.setStatus('online');
        this.connectHandlers.forEach((h) => h());
        resolve();
      });
      socket.on('message', (data) => this.onSocketMessage(data));
      socket.on('close', () => {
        this.clearHeartbeat();
        if (!this.closedByUser) {
          this.scheduleReconnect();
        }
      });
      socket.on('error', () => {});
      void reject;
    });
  }

  private onSocketMessage(data: WebSocket.RawData): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data.toString());
    } catch {
      return;
    }
    const obj = parsed as { type?: unknown };
    if (typeof obj.type === 'string') {
      this.lastPong = Date.now();
      this.messageHandlers.forEach((h) => h(parsed as GatewayFrame));
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnect();
    this.setStatus('connecting');
    const base = this.options.reconnectBackoffBaseMs ?? 1000;
    const max = this.options.reconnectBackoffMaxMs ?? 30000;
    const wait = this.backoff === 0 ? base : Math.min(this.backoff * 2, max);
    this.backoff = wait;
    this.reconnectTimer = setTimeout(() => {
      this.open(this.wsUrl, this.deviceId);
    }, wait);
  }

  private startHeartbeat(): void {
    this.clearHeartbeat();
    const heartbeatMs = this.options.heartbeatMs ?? 15000;
    this.heartbeatTimer = setInterval(() => {
      if (!this.ws) {
        return;
      }
      if (Date.now() - this.lastPong > (this.options.heartbeatTimeoutMs ?? 30000)) {
        this.ws.close();
      } else if (this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, heartbeatMs);
  }

  send(frame: GatewayFrame): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(frame));
    }
  }

  disconnect(): void {
    this.closedByUser = true;
    this.clearHeartbeat();
    this.clearReconnect();
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('offline');
  }

  getStatus(): GatewayClientStatus {
    return this.status;
  }

  onStatusChange(handler: (s: GatewayClientStatus) => void): () => void {
    this.statusHandlers.add(handler);
    return () => {
      this.statusHandlers.delete(handler);
    };
  }

  onMessage(handler: (f: GatewayFrame) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  onConnect(handler: () => void): () => void {
    this.connectHandlers.add(handler);
    return () => {
      this.connectHandlers.delete(handler);
    };
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private setStatus(s: GatewayClientStatus): void {
    this.status = s;
    this.statusHandlers.forEach((h) => h(s));
  }
}
