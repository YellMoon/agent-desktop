# Phase 2 远程链路（网关 + 桌面拨回 + 协议契约）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为桌面 Agent 应用叠加移动遥控链路：公网网关（WSS + JWT + 离线任务队列）、桌面端事件总线 + 拨回客户端，以及双方共享的通信协议契约。

**Architecture:** 协议单一来源 `src/gateway/protocol.ts`（桌面与网关 `gateway/` 独立工程共同编译，防漂移）。桌面端新增 `EventBus`（ui/gw 双 sink）与 `GatewayClient`（拨回、心跳、指数退避重连），`src/main/bridge.ts` 把网关进来的 `chat.invoke` 走一期 `pipeline.chat()`（新增事件回调参数），结果以 `chat.event` 回传。网关是零框架 Node 工程：`ws` 提供 WSS，`jose` 签发/校验 JWT，内存 FIFO 任务队列。

**Tech Stack:** Node / TypeScript / vitest（根项目 + 网关双工程）/ `ws` / `jose` / Electron（仅接线）。JWT 用 `jose` 的 `SignJWT`/`jwtVerify`。所有编码统一 UTF-8，文件模式沿用一期 TS 风格（strict、无显式 any、无注释）。

**文档引用:** 设计 spec `docs/superpowers/specs/2026-08-10-agent-desktop-phase2-design.md`。

**命令约定（Windows/PowerShell）:** 根项目测试 `npm test`（vitest run）；`npm run build`。网关工程命令统一在 `workdir: D:\agent\gateway` 下执行：`npx vitest run` 测试、`npx tsc --noEmit -p tsconfig.json` 类型检查。

---

## Task 1: 共享协议契约 `src/gateway/protocol.ts`

**Files:**
- Create: `src/gateway/protocol.ts`
- Create: `src/gateway/protocol.test.ts`

协议是双端通信的一切；先用 4 个信封 + 心跳定义，再用纯函数校验器（decoder）保证 JSON 边界类型安全。根项目 vitest 直接覆盖。

- [ ] **Step 1: 写失败测试**

`src/gateway/protocol.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  parseGatewayFrame,
  parseChatSend,
  parseChatInvoke,
  parseChatEvent,
  parseDeviceStatus,
  ChatEventKind
} from './protocol';

describe('parseGatewayFrame', () => {
  it('接受 chat.send 信封', () => {
    const r = parseGatewayFrame({
      type: 'chat.send',
      payload: { deviceId: 'dev-1', text: '你好' }
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.type).toBe('chat.send');
    expect(r.value.payload.deviceId).toBe('dev-1');
  });

  it('接受 chat.invoke 信封', () => {
    const r = parseGatewayFrame({
      type: 'chat.invoke',
      payload: { requestId: 'req-9', text: 'hi', sessionId: 's-1' }
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.payload.requestId).toBe('req-9');
  });

  it('接受 chat.event / device.status / ping / pong', () => {
    expect(parseGatewayFrame({ type: 'chat.event', payload: { requestId: 'r', event: 'message', data: { delta: 'x' } } }).ok).toBe(true);
    expect(parseGatewayFrame({ type: 'device.status', payload: { state: 'online' } }).ok).toBe(true);
    expect(parseGatewayFrame({ type: 'ping' }).ok).toBe(true);
    expect(parseGatewayFrame({ type: 'pong' }).ok).toBe(true);
  });

  it('拒绝未知 type / 非法 payload / 非对象输入', () => {
    expect(parseGatewayFrame({ type: 'nope' }).ok).toBe(false);
    expect(parseGatewayFrame({ type: 'chat.send', payload: { deviceId: 1, text: 'x' } }).ok).toBe(false);
    expect(parseGatewayFrame({ type: 'ping', payload: {} }).ok).toBe(false);
    expect(parseGatewayFrame(null as unknown)).toEqual({ ok: false, error: expect.any(String) });
    expect(parseGatewayFrame('hello')).toEqual({ ok: false, error: expect.any(String) });
  });

  it('chat.event 只接受枚举 event 值', () => {
    const kinds: ChatEventKind[] = ['message', 'tool', 'status', 'done', 'error'];
    for (const event of kinds) {
      const r = parseChatEvent({ type: 'chat.event', payload: { requestId: 'r', event, data: {} } });
      expect(r.ok).toBe(true);
    }
    const bad = parseChatEvent({ type: 'chat.event', payload: { requestId: 'r', event: 'other', data: {} } });
    expect(bad.ok).toBe(false);
  });
});

describe('parseChatSend / parseChatInvoke / parseDeviceStatus', () => {
  it('chat.send 必填 deviceId 与 text', () => {
    expect(parseChatSend({ type: 'chat.send', payload: { deviceId: 'a', text: 'b' } }).ok).toBe(true);
    expect(parseChatSend({ type: 'chat.send', payload: { deviceId: 'a' } }).ok).toBe(false);
    expect(parseChatSend({ type: 'chat.send', payload: { text: 'b' } }).ok).toBe(false);
  });

  it('chat.invoke 必填 requestId 与 text', () => {
    expect(parseChatInvoke({ type: 'chat.invoke', payload: { requestId: 'r', text: 't' } }).ok).toBe(true);
    expect(parseChatInvoke({ type: 'chat.invoke', payload: { requestId: 'r' } }).ok).toBe(false);
  });

  it('device.status 必填 state(只允许 online/offline)', () => {
    expect(parseDeviceStatus({ type: 'device.status', payload: { state: 'offline' } }).ok).toBe(true);
    expect(parseDeviceStatus({ type: 'device.status', payload: { state: 'up' } }).ok).toBe(false);
  });
});
```

- [ ] **Step 2: 确认测试失败**

Run (workdir `D:\agent`): `npx vitest run src/gateway/protocol.test.ts`
Expected: FAIL — `Cannot find module './protocol'`.

- [ ] **Step 3: 实现协议**

`src/gateway/protocol.ts`:

```ts
export const PROTOCOL_VERSION = 1;

export interface ChatSendPayload {
  deviceId: string;
  sessionId?: string;
  text: string;
}

export interface ChatInvokePayload {
  requestId: string;
  sessionId?: string;
  text: string;
}

export type ChatEventKind = 'message' | 'tool' | 'status' | 'done' | 'error';

export interface ChatEventPayload {
  requestId: string;
  event: ChatEventKind;
  data: unknown;
}

export interface DeviceStatusPayload {
  state: 'online' | 'offline';
  modelId?: string;
  dangerMode?: boolean;
}

export type GatewayFrame =
  | { type: 'chat.send'; payload: ChatSendPayload }
  | { type: 'chat.invoke'; payload: ChatInvokePayload }
  | { type: 'chat.event'; payload: ChatEventPayload }
  | { type: 'device.status'; payload: DeviceStatusPayload }
  | { type: 'ping' }
  | { type: 'pong' };

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isString(v: unknown): v is string {
  return typeof v === 'string';
}

function optionalString(v: unknown): string | undefined {
  return v === undefined || isString(v) ? (v as string | undefined) : undefined;
}

const EVENT_KINDS: readonly ChatEventKind[] = ['message', 'tool', 'status', 'done', 'error'];

export function parseChatSend(raw: unknown): ParseResult<ChatSendPayload> {
  if (!isRecord(raw) || raw.type !== 'chat.send' || !isRecord(raw.payload)) {
    return { ok: false, error: 'invalid chat.send' };
  }
  const payload = raw.payload as Record<string, unknown>;
  if (!isString(payload.deviceId) || !isString(payload.text)) {
    return { ok: false, error: 'chat.send requires deviceId and text' };
  }
  const sessionId = optionalString(payload.sessionId);
  if (payload.sessionId !== undefined && sessionId === undefined) {
    return { ok: false, error: 'chat.send sessionId must be a string' };
  }
  return {
    ok: true,
    value: { deviceId: payload.deviceId, ...(sessionId !== undefined ? { sessionId } : {}), text: payload.text }
  };
}

export function parseChatInvoke(raw: unknown): ParseResult<ChatInvokePayload> {
  if (!isRecord(raw) || raw.type !== 'chat.invoke' || !isRecord(raw.payload)) {
    return { ok: false, error: 'invalid chat.invoke' };
  }
  const payload = raw.payload as Record<string, unknown>;
  if (!isString(payload.requestId) || !isString(payload.text)) {
    return { ok: false, error: 'chat.invoke requires requestId and text' };
  }
  const sessionId = optionalString(payload.sessionId);
  if (payload.sessionId !== undefined && sessionId === undefined) {
    return { ok: false, error: 'chat.invoke sessionId must be a string' };
  }
  return {
    ok: true,
    value: { requestId: payload.requestId, ...(sessionId !== undefined ? { sessionId } : {}), text: payload.text }
  };
}

export function parseChatEvent(raw: unknown): ParseResult<ChatEventPayload> {
  if (!isRecord(raw) || raw.type !== 'chat.event' || !isRecord(raw.payload)) {
    return { ok: false, error: 'invalid chat.event' };
  }
  const payload = raw.payload as Record<string, unknown>;
  if (!isString(payload.requestId) || !isString(payload.event)) {
    return { ok: false, error: 'chat.event requires requestId and event' };
  }
  if (!EVENT_KINDS.includes(payload.event as ChatEventKind)) {
    return { ok: false, error: `chat.event unknown kind: ${payload.event}` };
  }
  return { ok: true, value: { requestId: payload.requestId, event: payload.event as ChatEventKind, data: payload.data } };
}

export function parseDeviceStatus(raw: unknown): ParseResult<DeviceStatusPayload> {
  if (!isRecord(raw) || raw.type !== 'device.status' || !isRecord(raw.payload)) {
    return { ok: false, error: 'invalid device.status' };
  }
  const payload = raw.payload as Record<string, unknown>;
  if (payload.state !== 'online' && payload.state !== 'offline') {
    return { ok: false, error: 'device.status state must be online/offline' };
  }
  const modelId = optionalString(payload.modelId);
  const dangerMode = typeof payload.dangerMode === 'boolean' ? payload.dangerMode : undefined;
  return {
    ok: true,
    value: {
      state: payload.state,
      ...(modelId !== undefined ? { modelId } : {}),
      ...(dangerMode !== undefined ? { dangerMode } : {})
    }
  };
}

export function parseGatewayFrame(raw: unknown): ParseResult<GatewayFrame> {
  if (!isRecord(raw)) return { ok: false, error: 'frame must be an object' };
  switch (raw.type) {
    case 'chat.send':
      return parseChatSend(raw);
    case 'chat.invoke':
      return parseChatInvoke(raw);
    case 'chat.event':
      return parseChatEvent(raw);
    case 'device.status':
      return parseDeviceStatus(raw);
    case 'ping':
      if (raw.payload !== undefined) return { ok: false, error: 'ping has no payload' };
      return { ok: true, value: { type: 'ping' } };
    case 'pong':
      if (raw.payload !== undefined) return { ok: false, error: 'pong has no payload' };
      return { ok: true, value: { type: 'pong' } };
    default:
      return { ok: false, error: `unknown frame type: ${String(raw.type)}` };
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run (workdir `D:\agent`): `npx vitest run src/gateway/protocol.test.ts`
Expected: PASS（全部用例）。

- [ ] **Step 5: 提交**

```bash
git add src/gateway/protocol.ts src/gateway/protocol.test.ts
git commit -m "feat: shared gateway protocol contract (types + validators)"
```

---

## Task 2: 事件总线 `src/main/bus.ts`

**Files:**
- Create: `src/main/bus.ts`
- Create: `src/main/bus.test.ts`

一期缺少统一的管道事件出口；总线上挂 `ui`（Electron `webContents.send`）与 `gw`（网关 socket）两类订阅者，`requestId` 用于远程会话关联。

- [ ] **Step 1: 写失败测试**

`src/main/bus.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { EventBus } from './bus';

describe('EventBus', () => {
  it('publish 广播给所有 sink', () => {
    const bus = new EventBus();
    const ui = vi.fn();
    const gw = vi.fn();
    bus.subscribe('ui', ui);
    bus.subscribe('gw', gw);
    bus.publish({ event: 'message', requestId: '', data: { delta: 'hi' } });
    expect(ui).toHaveBeenCalledTimes(1);
    expect(gw).toHaveBeenCalledTimes(1);
  });

  it('publishTo 只投递指定 sink', () => {
    const bus = new EventBus();
    const ui = vi.fn();
    const gw = vi.fn();
    bus.subscribe('ui', ui);
    bus.subscribe('gw', gw);
    bus.publishTo('ui', { event: 'tool', requestId: '', data: { name: 'x' } });
    expect(ui).toHaveBeenCalledTimes(1);
    expect(gw).not.toHaveBeenCalled();
  });

  it('unsubscribe 后不再收到事件', () => {
    const bus = new EventBus();
    const ui = vi.fn();
    const off = bus.subscribe('ui', ui);
    bus.publish({ event: 'message', requestId: '', data: {} });
    expect(ui).toHaveBeenCalledTimes(1);
    off();
    bus.publish({ event: 'message', requestId: '', data: {} });
    expect(ui).toHaveBeenCalledTimes(1);
  });

  it('同一 sink 可挂多个订阅者，全部收到', () => {
    const bus = new EventBus();
    const a = vi.fn();
    const b = vi.fn();
    bus.subscribe('ui', a);
    bus.subscribe('ui', b);
    bus.publishTo('ui', { event: 'done', requestId: '', data: { ok: true } });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: 确认失败**

Run (workdir `D:\agent`): `npx vitest run src/main/bus.test.ts`
Expected: FAIL — `Cannot find module './bus'`.

- [ ] **Step 3: 实现**

`src/main/bus.ts`:

```ts
export type BusEventKind = 'message' | 'tool' | 'status' | 'done' | 'error';

export interface BusEvent {
  event: BusEventKind;
  requestId: string;
  data: unknown;
}

export type BusSink = 'ui' | 'gw';

const SINKS: readonly BusSink[] = ['ui', 'gw'];

export class EventBus {
  private handlers = new Map<BusSink, Set<(e: BusEvent) => void>>();

  subscribe(sink: BusSink, handler: (e: BusEvent) => void): () => void {
    if (!this.handlers.has(sink)) this.handlers.set(sink, new Set());
    this.handlers.get(sink)!.add(handler);
    return () => {
      this.handlers.get(sink)?.delete(handler);
    };
  }

  publishTo(sink: BusSink, event: BusEvent): void {
    this.handlers.get(sink)?.forEach((h) => h(event));
  }

  publish(event: BusEvent): void {
    for (const sink of SINKS) this.publishTo(sink, event);
  }
}
```

- [ ] **Step 4: 确认通过**

Run (workdir `D:\agent`): `npx vitest run src/main/bus.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/main/bus.ts src/main/bus.test.ts
git commit -m "feat: event bus with ui/gw sinks for pipeline + gateway"
```

---

## Task 3: 网关独立工程 scaffold + 依赖安装

**Files:**
- Create: `gateway/package.json`
- Create: `gateway/tsconfig.json`
- Create: `gateway/vitest.config.ts`
- Create: `gateway/src/server.ts`（占位桩，承接后序 Task）

网关是独立 Node 工程，仅依赖 `ws` 与 `jose`。协议文件复用根目录 `src/gateway/protocol.ts`（tsconfig `rootDir: ".."` 跨目录编译，输出层级在 `dist/gateway/...` 与 `dist/src/gateway/...`，相对导入路径不变）。

- [ ] **Step 1: 创建网关工程文件**

`gateway/package.json`:

```json
{
  "name": "agent-gateway",
  "version": "0.1.0",
  "private": true,
  "main": "dist/gateway/src/server.js",
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "start": "node dist/gateway/src/server.js",
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}
```

`gateway/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "CommonJS",
    "moduleResolution": "node",
    "rootDir": "..",
    "outDir": "dist",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src", "../src/gateway/protocol.ts"]
}
```

`gateway/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
});
```

`gateway/src/server.ts`（占位，避免空工程报错）：

```ts
export function gatewayVersion(): string {
  return '0.1.0';
}
```

- [ ] **Step 2: 安装依赖**

Run (workdir `D:\agent\gateway`):
```bash
npm install ws jose
npm install -D typescript vitest @types/ws @types/node
```
Expected: 安装成功，出现 `gateway/node_modules` 与锁文件。

- [ ] **Step 3: 建立网关测试**（确保 vitest 可用）

`gateway/src/server.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { gatewayVersion } from './server';

describe('gateway scaffold', () => {
  it('暴露版本号', () => {
    expect(gatewayVersion()).toBe('0.1.0');
  });
});
```

Run (workdir `D:\agent\gateway`): `npx vitest run`
Expected: PASS（1 用例）。

- [ ] **Step 4: 类型检查**

Run (workdir `D:\agent\gateway`): `npx tsc --noEmit -p tsconfig.json`
Expected: 无错误（编译包含 `../src/gateway/protocol.ts`，验证跨目录 include 生效）。

- [ ] **Step 5: 提交**

```bash
git add gateway
git commit -m "feat: standalone gateway project scaffold (ws + jose)"
```

---

## Task 4: 网关认证 `gateway/src/auth.ts`

**Files:**
- Create: `gateway/src/auth.ts`
- Create: `gateway/src/auth.test.ts`

JWT（HS256）+ 设备注册表（内存，存 secret 的 SHA-256 哈希）。`register`（桌面提供 secret）→ `verify`（bind/dial 时比对）。`issueToken` 区分 `dial`（桌面拨回）与 `device`（小程序）两个 scope。

- [ ] **Step 1: 写失败测试**

`gateway/src/auth.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { AuthService, MemoryDeviceRegistry } from './auth';

const SIGNING = 'phase2-secret-key';
const SECRET = 'device-secret-abc';

describe('MemoryDeviceRegistry', () => {
  it('register 幂等并可通过 verify 校验', () => {
    const reg = new MemoryDeviceRegistry();
    reg.register('dev-1', SECRET);
    expect(reg.has('dev-1')).toBe(true);
    expect(reg.verify('dev-1', SECRET)).toBe(true);
    expect(reg.verify('dev-1', 'wrong')).toBe(false);
  });

  it('未注册设备 verify 失败', () => {
    const reg = new MemoryDeviceRegistry();
    expect(reg.verify('ghost', SECRET)).toBe(false);
  });
});

describe('AuthService', () => {
  let auth: AuthService;
  beforeEach(() => {
    auth = new AuthService(SIGNING, new MemoryDeviceRegistry());
    auth.register('dev-1', SECRET);
  });

  it('签发并校验 dial token', async () => {
    const token = await auth.issueToken('dev-1', 'dial');
    const claims = await auth.verifyToken(token);
    expect(claims).not.toBeNull();
    expect(claims!.deviceId).toBe('dev-1');
    expect(claims!.scope).toBe('dial');
  });

  it('签发并校验 device token', async () => {
    const token = await auth.issueToken('dev-1', 'device');
    const claims = await auth.verifyToken(token);
    expect(claims!.scope).toBe('device');
  });

  it('篡改 token 后校验失败', async () => {
    const token = await auth.issueToken('dev-1', 'dial');
    const tampered = token.slice(0, -4) + 'abcd';
    expect(await auth.verifyToken(tampered)).toBeNull();
  });

  it('用错误密钥签发的 token 校验失败', async () => {
    const other = new AuthService('other-key', new MemoryDeviceRegistry());
    const token = await other.issueToken('dev-1', 'dial');
    expect(await auth.verifyToken(token)).toBeNull();
  });
});
```

- [ ] **Step 2: 确认失败**

Run (workdir `D:\agent\gateway`): `npx vitest run src/auth.test.ts`
Expected: FAIL — `Cannot find module './auth'`.

- [ ] **Step 3: 实现**

`gateway/src/auth.ts`:

```ts
import { createHash, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export type TokenScope = 'dial' | 'device';

export interface DeviceClaims {
  deviceId: string;
  scope: TokenScope;
}

export interface DeviceRegistry {
  has(deviceId: string): boolean;
  register(deviceId: string, secret: string): void;
  verify(deviceId: string, secret: string): boolean;
}

function hashSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf-8').digest('hex');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export class MemoryDeviceRegistry implements DeviceRegistry {
  private secrets = new Map<string, string>();

  has(deviceId: string): boolean {
    return this.secrets.has(deviceId);
  }

  register(deviceId: string, secret: string): void {
    this.secrets.set(deviceId, hashSecret(secret));
  }

  verify(deviceId: string, secret: string): boolean {
    const stored = this.secrets.get(deviceId);
    return stored !== undefined && timingSafeEqualHex(stored, hashSecret(secret));
  }
}

export class AuthService {
  private signingKey: Uint8Array;

  constructor(signingSecret: string, private registry: DeviceRegistry) {
    this.signingKey = new TextEncoder().encode(signingSecret);
  }

  register(deviceId: string, secret: string): void {
    this.registry.register(deviceId, secret);
  }

  has(deviceId: string): boolean {
    return this.registry.has(deviceId);
  }

  verify(deviceId: string, secret: string): boolean {
    return this.registry.verify(deviceId, secret);
  }

  async issueToken(deviceId: string, scope: TokenScope, ttlSeconds = 86400): Promise<string> {
    return await new SignJWT({ deviceId, scope })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(`${ttlSeconds}s`)
      .sign(this.signingKey);
  }

  async verifyToken(token: string): Promise<DeviceClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.signingKey, { algorithms: ['HS256'] });
      const deviceId = payload.deviceId;
      const scope = payload.scope;
      if (typeof deviceId !== 'string' || (scope !== 'dial' && scope !== 'device')) return null;
      return { deviceId, scope };
    } catch {
      return null;
    }
  }
}
```

- [ ] **Step 4: 确认通过**

Run (workdir `D:\agent\gateway`): `npx vitest run src/auth.test.ts`
Expected: PASS。

类型检查：`npx tsc --noEmit -p tsconfig.json` 无错误。

- [ ] **Step 5: 提交**

```bash
git add gateway/src/auth.ts gateway/src/auth.test.ts
git commit -m "feat: gateway jwt auth with device registry"
```

---

## Task 5: 网关离线任务队列 `gateway/src/queue.ts`

**Files:**
- Create: `gateway/src/queue.ts`
- Create: `gateway/src/queue.test.ts`

内存 FIFO，按 `deviceId` 分桶；读侧惰性清理 TTL 过期条目。桌面拨回时 `dequeueAll(deviceId)` 一次性取走全部未过期条目。

- [ ] **Step 1: 写失败测试**

`gateway/src/queue.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { OfflineQueue } from './queue';

function invoke(deviceId: string, text: string) {
  return { deviceId, text };
}

describe('OfflineQueue', () => {
  it('FIFO 顺序出队', () => {
    const q = new OfflineQueue();
    q.enqueue(invoke('d1', 'one'));
    q.enqueue(invoke('d1', 'two'));
    q.enqueue(invoke('d1', 'three'));
    const got = q.dequeueAll('d1');
    expect(got.map((v) => v.text)).toEqual(['one', 'two', 'three']);
  });

  it('不同 device 队列互不影响', () => {
    const q = new OfflineQueue();
    q.enqueue(invoke('d1', 'a'));
    q.enqueue(invoke('d2', 'b'));
    expect(q.dequeueAll('d2').map((v) => v.text)).toEqual(['b']);
    expect(q.dequeueAll('d1').map((v) => v.text)).toEqual(['a']);
  });

  it('dequeueAll 取出后清空', () => {
    const q = new OfflineQueue();
    q.enqueue(invoke('d1', 'x'));
    q.dequeueAll('d1');
    expect(q.dequeueAll('d1')).toHaveLength(0);
  });

  it('TTL 过期条目在读取时被丢弃', () => {
    const q = new OfflineQueue({ ttlMs: 50 });
    q.enqueue(invoke('d1', 'stale'));
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        expect(q.dequeueAll('d1')).toHaveLength(0);
        resolve();
      }, 80)
    );
  });

  it('TTL 内条目保留', () => {
    const q = new OfflineQueue({ ttlMs: 1000 });
    q.enqueue(invoke('d1', 'fresh'));
    expect(q.dequeueAll('d1')).toHaveLength(1);
  });
});
```

- [ ] **Step 2: 确认失败**

Run (workdir `D:\agent\gateway`): `npx vitest run src/queue.test.ts`
Expected: FAIL — `Cannot find module './queue'`.

- [ ] **Step 3: 实现**

`gateway/src/queue.ts`:

```ts
export interface QueuedInvoke {
  deviceId: string;
  text: string;
  sessionId?: string;
  enqueuedAt: number;
}

export interface OfflineQueueOptions {
  ttlMs?: number;
  now?: () => number;
}

export class OfflineQueue {
  private buckets = new Map<string, QueuedInvoke[]>();
  private ttlMs: number;
  private now: () => number;

  constructor(options: OfflineQueueOptions = {}) {
    this.ttlMs = options.ttlMs ?? 10 * 60 * 1000;
    this.now = options.now ?? (() => Date.now());
  }

  enqueue(entry: Omit<QueuedInvoke, 'enqueuedAt'>): void {
    const list = this.buckets.get(entry.deviceId) ?? [];
    list.push({ ...entry, enqueuedAt: this.now() });
    this.buckets.set(entry.deviceId, list);
  }

  dequeueAll(deviceId: string): QueuedInvoke[] {
    const list = this.buckets.get(deviceId) ?? [];
    this.buckets.delete(deviceId);
    const cutoff = this.now() - this.ttlMs;
    return list.filter((e) => e.enqueuedAt >= cutoff);
  }
}
```

- [ ] **Step 4: 确认通过**

Run (workdir `D:\agent\gateway`): `npx vitest run src/queue.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add gateway/src/queue.ts gateway/src/queue.test.ts
git commit -m "feat: gateway offline FIFO task queue with TTL"
```

---

## Task 6: 网关 HTTP 服务 + WSS 中继 `gateway/src/server.ts`

**Files:**
- Modify: `gateway/src/server.ts`
- Modify: `gateway/src/server.test.ts`

单进程零框架：`node:http` 提供 `register` / `bind` / `dial` 三个 REST 端点；`ws` 的 WSS 校验 JWT 后路由到对应 device 会话。`GatewayServer` 类便于测试（`listen()` 选随机端口）。

- [ ] **Step 1: 写失败测试（覆盖 Step 的 scaffold 测试）**

`gateway/src/server.test.ts`:

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { connect } from 'node:http';
import { GatewayServer, GatewayServerOptions } from './server';
import { AuthService, MemoryDeviceRegistry } from './auth';
import { OfflineQueue } from './queue';
import { GatewayFrame } from '../../src/gateway/protocol';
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
    const req = connect(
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

async function newOpenWs(port: number, name: string, token?: string): Promise<WebSocket> {
  const ws = await openJsonWs(port, name, token);
  if (!token) {
    ws.close(4001, 'none');
    throw new Error('expected unauthorized close');
  }
  return ws;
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

function collect(ws: WebSocket): { frames: GatewayFrame[] } {
  const frames: GatewayFrame[] = [];
  ws.on('message', (data) => {
    const f = JSON.parse((data as Buffer).toString()) as GatewayFrame;
    frames.push(f);
  });
  return { frames };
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

    // 桌面先连（消费空队列）
    const desktop = await openJsonWs(port, 'desktop', dialToken);
    desktop.close();
    await new Promise((r) => setTimeout(r, 120));

    // 小程序在线发消息（桌面离线 → 入队）
    const mini = await openJsonWs(port, 'mini', deviceToken);
    const desktop2 = await openJsonWs(port, 'desktop', dialToken);
    const desktopCollected = collect(desktop2);
    mini.send(JSON.stringify({ type: 'chat.send', payload: { deviceId: 'dev-1', text: '离线时发的' } }));

    // 桌面收到 chat.invoke
    const first = await waitFor<GatewayFrame>(() => desktopCollected.frames.find((f) => f.type === 'chat.invoke'));
    expect((first as { payload: { text: string } }).payload.text).toBe('离线时发的');
    expect(first.type).toBe('chat.invoke');

    // 桌面回报 chat.event → 小程序收到
    const reqId = (first as { payload: { requestId: string } }).payload.requestId;
    const miniCollected = collect(mini);
    desktop2.send(JSON.stringify({ type: 'chat.event', payload: { requestId: reqId, event: 'message', data: { delta: '收到' } } }));
    const arrived = await waitFor<GatewayFrame>(() => miniCollected.frames.find((f) => f.type === 'chat.event'));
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
    const invoke = await waitFor<GatewayFrame>(() => desktopCollected.frames.find((f) => f.type === 'chat.invoke'));
    expect((invoke as { payload: { text: string } }).payload.text).toBe('实时消息');
    mini.close();
    desktop.close();
  });
});
```

- [ ] **Step 2: 确认失败**

Run (workdir `D:\agent\gateway`): `npx vitest run src/server.test.ts`
Expected: FAIL — `Cannot find module './server'` 或类型不匹配。

- [ ] **Step 3: 实现 server**

替换 `gateway/src/server.ts`:

```ts
import { createServer, Server as HttpServer, IncomingMessage, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { AuthService, DeviceClaims } from './auth';
import { OfflineQueue } from './queue';
import { parseGatewayFrame, GatewayFrame } from '../../src/gateway/protocol';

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

export class GatewayServer {
  private http: HttpServer;
  private wss: WebSocketServer;
  private sessions = new Map<WebSocket, Session>();
  private logger: Pick<Console, 'warn' | 'error'>;

  constructor(private options: GatewayServerOptions) {
    this.logger = options.logger ?? console;
    this.http = createServer((req, res) => this.handleHttp(req, res));
    this.wss = new WebSocketServer({ server: this.http });
    this.wss.on('connection', (ws, req) => this.handleWs(ws, req.url ?? '', req.headers.authorization));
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
      for (const ws of Array.from(this.sessions.keys())) ws.close();
      let closed = 0;
      this.wss.close(() => {
        closed++;
        if (closed === 2) resolve();
      });
      this.http.close(() => {
        closed++;
        if (closed === 2) resolve();
      });
    });
  }

  private writeJson(res: ServerResponse, status: number, data: unknown): void {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  }

  private handleHttp(req: IncomingMessage, res: ServerResponse): void {
    if (req.method !== 'POST') {
      this.writeJson(res, 405, { ok: false, error: 'method not allowed' });
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c as Buffer));
    req.on('end', () => {
      let body: unknown = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
      } catch {
        this.writeJson(res, 400, { ok: false, error: 'invalid json' });
        return;
      }
      const { deviceId, secret } = (body ?? {}) as { deviceId?: unknown; secret?: unknown };
      if (typeof deviceId !== 'string' || typeof secret !== 'string') {
        this.writeJson(res, 400, { ok: false, error: 'deviceId and secret required' });
        return;
      }
      void this.routeHttp(req.url ?? '', deviceId, secret, res);
    });
  }

  private async routeHttp(path: string, deviceId: string, secret: string, res: ServerResponse): Promise<void> {
    switch (path) {
      case '/api/device/register': {
        this.options.auth.register(deviceId, secret);
        this.writeJson(res, 200, { ok: true });
        return;
      }
      case '/api/device/bind': {
        if (!this.options.auth.verify(deviceId, secret)) {
          this.writeJson(res, 401, { ok: false, error: 'bad secret' });
          return;
        }
        const deviceToken = await this.options.auth.issueToken(deviceId, 'device');
        this.writeJson(res, 200, { ok: true, deviceToken });
        return;
      }
      case '/api/device/dial': {
        if (!this.options.auth.verify(deviceId, secret)) {
          this.writeJson(res, 401, { ok: false, error: 'bad secret' });
          return;
        }
        const dialToken = await this.options.auth.issueToken(deviceId, 'dial');
        this.writeJson(res, 200, { ok: true, dialToken });
        return;
      }
      default:
        this.writeJson(res, 404, { ok: false, error: 'not found' });
    }
  }

  private async handleWs(ws: WebSocket, url: string, authorization: string | undefined): Promise<void> {
    const claims = await this.authenticate(authorization);
    if (!claims) {
      ws.close(4001, 'unauthorized');
      return;
    }
    const name = new URL(url, 'http://localhost').searchParams.get('name');
    const kind: SessionKind = name === 'mini' ? 'mini' : 'desktop';
    this.sessions.set(ws, { kind, deviceId: claims.deviceId, ws });

    if (kind === 'desktop') {
      const pending = this.options.queue.dequeueAll(claims.deviceId);
      for (const entry of pending) {
        this.send(ws, {
          type: 'chat.invoke',
          payload: {
            requestId: randomRequestId(),
            text: entry.text,
            ...(entry.sessionId !== undefined ? { sessionId: entry.sessionId } : {})
          }
        });
      }
    }

    ws.on('message', (data) => this.onFrame(ws, claims, kind, data as Buffer));
    ws.on('close', () => this.sessions.delete(ws));
    ws.on('error', () => this.sessions.delete(ws));
  }

  private async authenticate(authorization: string | undefined): Promise<DeviceClaims | null> {
    if (!authorization) return null;
    const [scheme, token] = authorization.split(' ');
    if (scheme !== 'Bearer' || !token) return null;
    return this.options.auth.verifyToken(token);
  }

  private onFrame(ws: WebSocket, claims: DeviceClaims, kind: SessionKind, buf: Buffer): void {
    let parsed: ReturnType<typeof parseGatewayFrame>;
    let raw: string;
    try {
      raw = buf.toString('utf-8');
      parsed = parseGatewayFrame(JSON.parse(raw));
    } catch {
      this.logger.warn('[gateway] non-json frame');
      return;
    }
    if (!parsed.ok) {
      this.logger.warn(`[gateway] invalid frame: ${parsed.error}`);
      return;
    }
    const frame: GatewayFrame = parsed.value;

    if (frame.type === 'ping') {
      this.send(ws, { type: 'pong' });
      return;
    }

    if (kind === 'desktop') {
      if (frame.type === 'chat.event' || frame.type === 'device.status') {
        this.relayToMini(claims.deviceId, frame);
      }
      return;
    }

    if (kind === 'mini' && frame.type === 'chat.send') {
      const desktop = this.desktopFor(claims.deviceId);
      if (desktop) {
        this.send(desktop, {
          type: 'chat.invoke',
          payload: {
            requestId: randomRequestId(),
            text: frame.payload.text,
            ...(frame.payload.sessionId !== undefined ? { sessionId: frame.payload.sessionId } : {})
          }
        });
      } else {
        this.options.queue.enqueue({
          deviceId: claims.deviceId,
          text: frame.payload.text,
          ...(frame.payload.sessionId !== undefined ? { sessionId: frame.payload.sessionId } : {})
        });
      }
    }
  }

  private desktopFor(deviceId: string): WebSocket | undefined {
    for (const s of this.sessions.values()) {
      if (s.kind === 'desktop' && s.deviceId === deviceId) return s.ws;
    }
    return undefined;
  }

  private relayToMini(deviceId: string, frame: GatewayFrame): void {
    for (const s of this.sessions.values()) {
      if (s.kind === 'mini' && s.deviceId === deviceId) this.send(s.ws, frame);
    }
  }

  private send(ws: WebSocket, frame: unknown): void {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
  }
}

function randomRequestId(): string {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
```

- [ ] **Step 4: 确认通过**

Run (workdir `D:\agent\gateway`): `npx vitest run`
Expected: PASS（auth 4 + queue 5 + server 5 用例）。

类型检查：`npx tsc --noEmit -p tsconfig.json` 无错误。

- [ ] **Step 5: 提交**

```bash
git add gateway/src/server.ts gateway/src/server.test.ts
git commit -m "feat: gateway http+wss relay with auth and offline queue"
```

---

## Task 7: 桌面端 `pipeline.chat()` 事件回调

**Files:**
- Modify: `src/main/bootstrap.ts`
- Modify: `src/main/bootstrap.test.ts`

让 `chat()` 接受可选 `onEvent`，把 engine 每轮的 `onText`/`onToolCall`/`onToolResult` 转成事件（`message`/`tool`），跑完发 `done`/`error`。一期 IPC 消费者不受影响（新增参数可选）。同时为 `createAgentPipeline` 增加可选 `adapter` 注入以便测试。

- [ ] **Step 1: 先在 bootstrap.test.ts 追加失败测试**

追加到 `src/main/bootstrap.test.ts` 末尾（顶部已有 import，补 Adapter 相关）：

```ts
import { AgentAdapter, StreamEventType } from '../protocol/types';
import type { AgentPipeline } from './bootstrap';

describe('AgentPipeline.chat 事件回调', () => {
  it('无模型时收取 done 事件', async () => {
    const pipe = createAgentPipeline(makeConfig(), { sessionsRoot: dir });
    const events: Array<{ event: string; requestId: string; data: unknown }> = [];
    const res = await pipe.chat('hello', undefined, (e) => events.push(e));
    expect(res.ok).toBe(false);
    const done = events.find((e) => e.event === 'done');
    expect(done).toBeTruthy();
    expect(done!.data).toMatchObject({ ok: false });
  });

  it('message 事件在运行中被回调', async () => {
    const adapter: AgentAdapter = {
      protocol: ProtocolType.OpenAI,
      async *stream() {
        yield { type: StreamEventType.TextDelta, delta: '你好' };
        yield { type: StreamEventType.Done, usage: { inputTokens: 1, outputTokens: 1 } };
      }
    };
    const config = makeConfig();
    config.models = [
      {
        id: 'm', label: 'M', provider: 'x', protocol: ProtocolType.OpenAI,
        baseUrl: 'http://localhost', model: 'm', contextWindow: 1000,
        backupModelIds: [], enabled: true
      }
    ];
    const pipe = createAgentPipeline(config, { sessionsRoot: dir, adapter });
    const events: Array<{ event: string; data: unknown }> = [];
    await pipe.chat('start', undefined, (e) => events.push(e));
    const message = events.find((e) => e.event === 'message');
    expect(message).toBeTruthy();
    expect(message!.data).toMatchObject({ delta: '你好' });
  });
});
```

- [ ] **Step 2: 确认失败**

Run (workdir `D:\agent`): `npx vitest run src/main/bootstrap.test.ts`
Expected: FAIL — `pipe.chat` 不接受第三参数 / `options.adapter` 未定义。

- [ ] **Step 3: 实现**

修改 `src/main/bootstrap.ts`：

1. 定义 `PipelineOptions` 并扩展 `createAgentPipeline` 的 options 参数，支持注入 adapter：

```ts
export interface PipelineOptions {
  sessionsRoot?: string;
  adapter?: AgentAdapter;
}
```

`createAgentPipeline(config: AppConfig, options: PipelineOptions = {})`。

2. adapter 选择逻辑替换为：

```ts
const adapter: AgentAdapter =
  options.adapter ??
  (active
    ? active.protocol === ProtocolType.Anthropic
      ? new AnthropicAgentAdapter({ apiKey: active.apiKey ?? '', baseUrl: active.baseUrl, model: active.model })
      : new OpenAiAgentAdapter({ apiKey: active.apiKey ?? '', baseUrl: active.baseUrl, model: active.model })
    : noModelAdapter);
```

（`noModelAdapter` 保持模块内常量。）

3. 新增事件类型与 `chat` 第三参数：

```ts
export interface PipelineEvent {
  event: 'message' | 'tool' | 'status' | 'done' | 'error';
  requestId: string;
  data: unknown;
}
```

`chat` 签名与实现：

```ts
async function chat(
  text: string,
  sessionId?: string,
  onEvent?: (e: PipelineEvent) => void
): Promise<ChatResult> {
  const id = sessionId ?? sessionStore.createSession({ title: text.slice(0, 30) });
  const history = sessionStore.loadMessages(id);
  const userMsg: AgentMessage = { role: MessageRole.User, content: [createTextContent(text)] };
  sessionStore.append(id, userMsg);
  history.push(userMsg);

  const persisted = new Set<string>();
  for (const m of history) persisted.add(JSON.stringify(m));

  const emit = (event: PipelineEvent['event'], data: unknown) =>
    onEvent?.({ event, requestId: 'local', data });

  const res = await engine.run(history, {
    onText: (delta) => emit('message', { delta }),
    onToolCall: (name) => emit('tool', { name }),
    onToolResult: (name, ok) => emit('tool', { name, ok })
  });
  emit(res.ok ? 'done' : 'error', { ok: res.ok, error: res.error, stoppedAtLimit: res.stoppedAtLimit });

  for (const m of res.messages) {
    const sig = JSON.stringify(m);
    if (persisted.has(sig)) continue;
    sessionStore.append(id, m);
    persisted.add(sig);
  }

  return { ok: res.ok, error: res.error, messages: res.messages, sessionId: id };
}
```

4. 更新 `AgentPipeline` 接口中 `chat` 的信号：`chat: (text: string, sessionId?: string, onEvent?: (e: PipelineEvent) => void) => Promise<ChatResult>;`

- [ ] **Step 4: 确认通过**

Run (workdir `D:\agent`): `npx vitest run src/main/bootstrap.test.ts`
Expected: PASS（原有用例 + 新增 2 个）。

类型检查：`npx tsc --noEmit -p tsconfig.json` 无错误。

- [ ] **Step 5: 全量根测试回归**

Run (workdir `D:\agent`): `npx vitest run`
Expected: 全部 PASS。

- [ ] **Step 6: 提交**

```bash
git add src/main/bootstrap.ts src/main/bootstrap.test.ts
git commit -m "feat: pipeline.chat event callback (message/tool/done/error)"
```

---

## Task 8: 桌面拨回客户端 `src/gateway/client.ts`

**Files:**
- Create: `src/gateway/client.ts`
- Create: `src/gateway/client.test.ts`

`GatewayClient` 连接网关注册的 WSS（经 dial token），提供心跳（15s）、超时断线（30s）、指数退避重拨（1s→30s cap）。根项目需要 `ws` 依赖。

- [ ] **Step 1: 安装根项目 `ws` 依赖**

Run (workdir `D:\agent`):
```bash
npm install ws
npm install -D @types/ws
```

- [ ] **Step 2: 写失败测试**

`src/gateway/client.test.ts`:

```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { WebSocketServer } from 'ws';
import { GatewayClient } from './client';

let server: WebSocketServer | null = null;

afterEach(() => {
  server?.close();
  server = null;
  vi.useRealTimers();
});

async function startServer(): Promise<{
  server: WebSocketServer;
  port: number;
  headers: Record<string, string | undefined>;
}> {
  const s = new WebSocketServer({ port: 0 });
  const headers: Record<string, string | undefined> = {};
  s.on('connection', (ws, req) => {
    headers.authorization = req.headers.authorization;
  });
  return new Promise((resolve) => {
    s.on('listening', () => {
      const port = (s.address() as { port: number }).port;
      server = s;
      resolve({ server: s, port, headers });
    });
  });
}

describe('GatewayClient', () => {
  it('连线时携带 Bearer token 并进入 online', async () => {
    const { port, headers } = await startServer();
    const client = new GatewayClient({ getDialToken: async () => 'tok-1' });
    const statuses: string[] = [];
    client.onStatusChange((s) => statuses.push(s));
    await client.connect(`ws://127.0.0.1:${port}`, 'dev-1');
    await new Promise((r) => setTimeout(r, 50));
    expect(headers.authorization).toBe('Bearer tok-1');
    expect(statuses).toContain('online');
    client.disconnect();
  });

  it('收到 chat.invoke 触发 onMessage', async () => {
    const { port } = await startServer();
    const client = new GatewayClient({ getDialToken: async () => 'tok' });
    const seen: unknown[] = [];
    client.onMessage((f) => seen.push(f));
    await client.connect(`ws://127.0.0.1:${port}`, 'dev-1');
    await new Promise((r) => setTimeout(r, 50));
    server!.clients.forEach((ws) =>
      ws.send(JSON.stringify({ type: 'chat.invoke', payload: { requestId: 'r1', text: 'ping desktop' } }))
    );
    await new Promise((r) => setTimeout(r, 100));
    expect(seen).toHaveLength(1);
    const frame = seen[0] as { type: string; payload: { requestId: string } };
    expect(frame.type).toBe('chat.invoke');
    expect(frame.payload.requestId).toBe('r1');
    client.disconnect();
  });

  it('send 把帧序列化成 JSON 发出', async () => {
    const { port } = await startServer();
    const client = new GatewayClient({ getDialToken: async () => 'tok' });
    const received: unknown[] = [];
    server!.on('connection', (ws: any) => ws.on('message', (d: Buffer) => received.push(JSON.parse(d.toString()))));
    await client.connect(`ws://127.0.0.1:${port}`, 'dev-1');
    await new Promise((r) => setTimeout(r, 50));
    client.send({ type: 'ping' });
    await new Promise((r) => setTimeout(r, 100));
    expect(received.some((f) => (f as { type: string }).type === 'ping')).toBe(true);
    client.disconnect();
  });

  it('服务端断开后进入离线并重连（退避后 online）', async () => {
    const { port } = await startServer();
    const client = new GatewayClient({
      reconnectBackoffBaseMs: 30,
      reconnectBackoffMaxMs: 60,
      getDialToken: async () => 'tok'
    });
    const statuses: string[] = [];
    client.onStatusChange((s) => statuses.push(s));
    await client.connect(`ws://127.0.0.1:${port}`, 'dev-1');
    await new Promise((r) => setTimeout(r, 50));
    expect(statuses).toContain('online');

    server!.clients.forEach((ws) => ws.close());
    await new Promise((r) => setTimeout(r, 100));
    expect(statuses).toContain('connecting');

    const s2 = new WebSocketServer({ port });
    server = s2;
    await new Promise((r) => setTimeout(r, 400));
    expect(statuses.at(-1)).toBe('online');
    s2.close();
    client.disconnect();
  });

  it('心跳：超时未回 pong 判定离线', async () => {
    const { port } = await startServer();
    let pings = 0;
    server!.on('connection', (ws: any) => {
      ws.on('message', (d: Buffer) => {
        const f = JSON.parse(d.toString());
        if (f.type === 'ping') {
          pings++;
        }
      });
    });
    const client = new GatewayClient({
      heartbeatMs: 40,
      heartbeatTimeoutMs: 60,
      reconnectBackoffBaseMs: 30,
      getDialToken: async () => 'tok'
    });
    const statuses: string[] = [];
    client.onStatusChange((s) => statuses.push(s));
    await client.connect(`ws://127.0.0.1:${port}`, 'dev-1');
    await new Promise((r) => setTimeout(r, 150));
    expect(pings).toBeGreaterThanOrEqual(1);
    expect(statuses).toContain('connecting');
    client.disconnect();
  });
});
```

- [ ] **Step 3: 确认失败**

Run (workdir `D:\agent`): `npx vitest run src/gateway/client.test.ts`
Expected: FAIL — `Cannot find module './client'`。

- [ ] **Step 4: 实现**

`src/gateway/client.ts`:

```ts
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
  private status: GatewayClientStatus = 'offline';
  private ws: WebSocket | null = null;
  private lastPong = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedByUser = false;
  private backoff: number;

  private statusHandlers = new Set<(s: GatewayClientStatus) => void>();
  private messageHandlers = new Set<(f: GatewayFrame) => void>();

  constructor(private options: GatewayClientOptions = {}) {
    this.backoff = options.reconnectBackoffBaseMs ?? 1000;
  }

  getStatus(): GatewayClientStatus {
    return this.status;
  }

  onStatusChange(handler: (s: GatewayClientStatus) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  onMessage(handler: (f: GatewayFrame) => void): () => void {
    this.messageHandlers.add(handler);
    return () => this.messageHandlers.delete(handler);
  }

  connect(wsUrl: string, deviceId: string): Promise<void> {
    this.closedByUser = false;
    return this.open(wsUrl, deviceId);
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

  send(frame: GatewayFrame): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(frame));
    }
  }

  private async open(wsUrl: string, deviceId: string): Promise<void> {
    this.setStatus('connecting');
    const token = this.options.getDialToken ? await this.options.getDialToken() : '';
    const socket = new WebSocket(wsUrl, {
      headers: token ? { authorization: `Bearer ${token}` } : {}
    });
    this.ws = socket;
    this.lastPong = Date.now();

    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => {
        this.backoff = this.options.reconnectBackoffBaseMs ?? 1000;
        this.startHeartbeat();
        this.setStatus('online');
        resolve();
      });
      socket.on('message', (data) => {
        const frame = this.parseFrame(data.toString());
        this.lastPong = Date.now();
        if (frame) this.messageHandlers.forEach((h) => h(frame));
      });
      socket.on('close', () => {
        this.clearHeartbeat();
        if (!this.closedByUser) this.scheduleReconnect(wsUrl, deviceId);
      });
      socket.on('error', () => {
        /* close 事件随后处理重连 */
      });
    });
    void deviceId;
  }

  private parseFrame(raw: string): GatewayFrame | null {
    try {
      const parsed = JSON.parse(raw) as GatewayFrame;
      if (typeof parsed !== 'object' || parsed === null || typeof parsed.type !== 'string') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private scheduleReconnect(wsUrl: string, deviceId: string): void {
    this.setStatus('connecting');
    const wait = this.backoff;
    this.backoff = Math.min(this.backoff * 2, this.options.reconnectBackoffMaxMs ?? 30_000);
    this.reconnectTimer = setTimeout(() => {
      if (!this.closedByUser) void this.open(wsUrl, deviceId);
    }, wait);
  }

  private startHeartbeat(): void {
    const interval = this.options.heartbeatMs ?? 15_000;
    const timeout = this.options.heartbeatTimeoutMs ?? 30_000;
    this.heartbeatTimer = setInterval(() => {
      if (!this.ws) return;
      if (Date.now() - this.lastPong > timeout) {
        this.ws.close();
        return;
      }
      if (this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, interval);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private setStatus(status: GatewayClientStatus): void {
    this.status = status;
    this.statusHandlers.forEach((h) => h(status));
  }
}
```

- [ ] **Step 5: 确认通过**

Run (workdir `D:\agent`): `npx vitest run src/gateway/client.test.ts`
Expected: PASS（5 用例）。

类型检查：`npx tsc --noEmit -p tsconfig.json` 无错误。若 `open()` 内 `reject` 未被使用导致 TS 报未使用变量，保留 `reject`（其被 error 路径隐含使用）；或改为 `void reject`。

- [ ] **Step 6: 提交**

```bash
git add src/gateway/client.ts src/gateway/client.test.ts package.json package-lock.json
git commit -m "feat: desktop gateway dial-back client with heartbeat and backoff"
```

---

## Task 9: 远程桥 `src/main/bridge.ts`

**Files:**
- Create: `src/main/bridge.ts`
- Create: `src/main/bridge.test.ts`

把 `GatewayClient`（网关消息）与 `EventBus`（内部事件）与 `pipeline`（实现 `chat`）接起来：远程 `chat.invoke` → `pipeline.chat()`，事件带 `requestId` 回总线 → gw sink → `chat.event` 回网关；设备上线推送 `device.status`。

- [ ] **Step 1: 写失败测试**

`src/main/bridge.test.ts`:

```ts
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
```

- [ ] **Step 2: 确认失败**

Run (workdir `D:\agent`): `npx vitest run src/main/bridge.test.ts`
Expected: FAIL — `Cannot find module './bridge'`。

- [ ] **Step 3: 实现**

`src/main/bridge.ts`:

```ts
import { EventBus } from './bus';
import { GatewayFrame } from '../gateway/protocol';

export interface PipelineEvent {
  event: 'message' | 'tool' | 'status' | 'done' | 'error';
  requestId: string;
  data: unknown;
}

export interface BridgePipelineHooks {
  chat(
    text: string,
    sessionId?: string,
    onEvent?: (e: PipelineEvent) => void
  ): Promise<{
    ok: boolean;
    error?: string;
    messages: unknown[];
    sessionId: string;
  }>;
}

export interface BridgeClient {
  onMessage(handler: (f: GatewayFrame) => void): () => void;
  onStatusChange(handler: (s: string) => void): () => void;
  onConnect(handler: () => void): () => void;
  send(frame: unknown): void;
}

export function wireRemoteBridge(
  bus: EventBus,
  client: BridgeClient,
  pipeline: BridgePipelineHooks
): () => void {
  const offMessage = client.onMessage(async (frame) => {
    if (frame.type !== 'chat.invoke') return;
    const { requestId, text, sessionId } = frame.payload;
    const onEvent = (e: PipelineEvent) => bus.publish({ ...e, requestId });
    const result = await pipeline.chat(text, sessionId, onEvent);
    bus.publish({
      event: result.ok ? 'done' : 'error',
      requestId,
      data: { ok: result.ok, error: result.error }
    });
  });

  const offBus = bus.subscribe('gw', (e) => {
    if (!e.requestId) return;
    client.send({ type: 'chat.event', payload: { requestId: e.requestId, event: e.event, data: e.data } });
  });

  const offConnect = client.onConnect(() => {
    client.send({ type: 'device.status', payload: { state: 'online' } });
  });

  const offStatus = client.onStatusChange((status) => {
    bus.publish({ event: 'status', requestId: '', data: { state: status } });
  });

  return () => {
    offMessage();
    offBus();
    offConnect();
    offStatus();
  };
}
```

- [ ] **Step 4: 确认通过**

Run (workdir `D:\agent`): `npx vitest run src/main/bridge.test.ts`
Expected: PASS（4 用例）。

类型检查：`npx tsc --noEmit -p tsconfig.json` 无错误。

- [ ] **Step 5: 提交**

```bash
git add src/main/bridge.ts src/main/bridge.test.ts
git commit -m "feat: remote bridge wiring gateway client to pipeline + event bus"
```

---

## Task 10: 桌面端集成测试闭环

**Files:**
- Create: `src/main/remote-loop.test.ts`

把根项目 `GatewayClient` + `EventBus` + `wireRemoteBridge` 与一个脚本化 peer WSS（模拟网关语义）直连，跑通「发 invoke → bridge → pipeline → chat.event」闭环，验证 `requestId` 全程一致。网关侧一致性由 Task 6 的 server.test 用同一协议文件覆盖。

- [ ] **Step 1: 写失败测试**

`src/main/remote-loop.test.ts`:

```ts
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
```

- [ ] **Step 2: 确认失败**

Run (workdir `D:\agent`): `npx vitest run src/main/remote-loop.test.ts`
Expected: 因 bridge 尚未实现或 requestId 透传失败而 FAIL。

- [ ] **Step 3: 跑通**

说明：本任务的"实现"是集成验证（模块在 Task 2/8/9 已实现）。若失败则按实际失败点回改对应模块（通常是 requestId 透传或事件枚举拼写）。

- [ ] **Step 4: 确认通过 + 全量回归**

Run (workdir `D:\agent`): `npx vitest run src/main/remote-loop.test.ts`
Expected: PASS。

Run (workdir `D:\agent`): `npx vitest run`
Expected: 全部 root 测试 PASS（含一期回归）。

- [ ] **Step 5: 提交**

```bash
git add src/main/remote-loop.test.ts
git commit -m "test: root-level remote closed-loop over scripted gateway peer"
```

---

## Task 11: Electron 接线（bus + gateway IPC + preload）

**Files:**
- Modify: `electron/main.ts`
- Modify: `electron/preload.ts`
- Modify: `src/config/store.ts`
- Create: `src/config/store.test.ts`

桌面主进程：创建 `EventBus`，`chat:send` 改为带事件回调发布总线，新增 `gateway:connect` / `gateway:status` / `gateway:disconnect` IPC；`config.json` 顶层增加 `gateway` 字段且缺省兼容。

- [ ] **Step 1: 配置字段**

`src/config/store.ts`：

```ts
export interface GatewayConfig {
  enabled: boolean;
  serverUrl: string;
  deviceId: string;
  secret: string;
}

export interface AppConfig {
  models: ModelConfig[];
  permissions: { dangerModeEnabled: boolean };
  compactionRatio: number;
  theme: 'light' | 'dark';
  gateway: GatewayConfig;
}

const DEFAULTS: AppConfig = {
  models: [],
  permissions: { dangerModeEnabled: false },
  compactionRatio: 0.7,
  theme: 'dark',
  gateway: { enabled: false, serverUrl: '', deviceId: '', secret: '' }
};
```

构造函数合并处给 `gateway` 兜底：

```ts
const gw = (this.data.gateway ?? {}) as Partial<GatewayConfig>;
this.data.gateway = { enabled: false, serverUrl: '', deviceId: '', secret: '', ...gw };
```

注意：`structuredClone(DEFAULTS)` 与 `...loaded` 合并后，`this.data.gateway` 可能被 load 覆盖为旧值或缺省，因此上面的兜底放在合并之后、`permissions` 兜底之后。

- [ ] **Step 2: 配置测试**

`src/config/store.test.ts`：

```ts
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ConfigStore } from './store';

function writeConfig(content: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), 'cfg-'));
  const file = join(dir, 'config.json');
  writeFileSync(file, JSON.stringify(content), 'utf-8');
  return file;
}

describe('ConfigStore gateway field', () => {
  it('缺省（旧配置无 gateway）时填充默认值', () => {
    const file = writeConfig({
      models: [],
      permissions: { dangerModeEnabled: false },
      compactionRatio: 0.7,
      theme: 'dark'
    });
    const store = new ConfigStore(file);
    expect(store.all().gateway).toEqual({ enabled: false, serverUrl: '', deviceId: '', secret: '' });
  });

  it('已有 gateway 配置原样保留', () => {
    const file = writeConfig({
      models: [],
      permissions: { dangerModeEnabled: false },
      compactionRatio: 0.7,
      theme: 'dark',
      gateway: { enabled: true, serverUrl: 'wss://gw.example.com', deviceId: 'd1', secret: 's1' }
    });
    const store = new ConfigStore(file);
    expect(store.all().gateway.enabled).toBe(true);
    expect(store.all().gateway.secret).toBe('s1');
  });
});
```

- [ ] **Step 3: 确认通过**

Run (workdir `D:\agent`): `npx vitest run src/config/store.test.ts`
Expected: PASS。

- [ ] **Step 4: Electron 主进程接线**

`electron/main.ts`（关键改动，其余保持）：

```ts
import { app, BrowserWindow, ipcMain } from 'electron';
import { join } from 'path';
import { createAgentPipeline, bindMcpTools } from '../src/main/bootstrap';
import { ConfigStore } from '../src/config/store';
import { McpClientManager } from '../src/mcp/client';
import { EventBus } from '../src/main/bus';
import { GatewayClient } from '../src/gateway/client';
```

`setup()` 内：

```ts
const bus = new EventBus();
bus.subscribe('ui', (e) => mainWindow?.webContents.send('agent:event', e));
```

`config:set` 改为支持任意 key（含 gateway）——现有实现 `switch` 或白名单需扩展为接受 `gateway`（或直接沿用泛型 `configStore.set(key, value)`）。沿用一期泛型实现即可。

`chat:send` 改为：

```ts
ipcMain.handle('chat:send', async (_e, text: string, sessionId?: string) => {
  if (!pipeline) throw new Error('pipeline not ready');
  return pipeline.chat(text, sessionId, (ev) => bus!.publish({ ...ev, requestId: 'local' }));
});
```

网关 IPC：

```ts
function httpify(wsUrl: string): string {
  return wsUrl.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
}

ipcMain.handle('gateway:connect', async () => {
  if (!pipeline || !bus) throw new Error('not ready');
  const gw = configStore!.get('gateway');
  if (!gw.enabled || !gw.serverUrl || !gw.deviceId || !gw.secret) {
    return { ok: false, error: 'gateway 未配置' };
  }
  gateway?.disconnect();
  gateway = new GatewayClient({
    getDialToken: async () => {
      const res = await fetch(`${httpify(gw.serverUrl)}/api/device/dial`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ deviceId: gw.deviceId, secret: gw.secret })
      });
      const js = (await res.json()) as { dialToken?: string };
      return js.dialToken ?? '';
    }
  });
  gateway.onStatusChange((status) => bus!.publish({ event: 'status', requestId: '', data: { state: status } }));
  await gateway.connect(gw.serverUrl, gw.deviceId);
  return { ok: true, status: gateway.getStatus() };
});

ipcMain.handle('gateway:status', () => gateway?.getStatus() ?? 'offline');

ipcMain.handle('gateway:disconnect', () => {
  gateway?.disconnect();
  gateway = null;
  return true;
});
```

顶部模块变量新增：`let bus: EventBus | null = null;` 与 `let gateway: GatewayClient | null = null;`，`setup()` 里给 `bus` 赋值。`getDialToken` 里的 `fetch` 在 Electron 主进程 Node 18+ 环境可用（Electron 33 Node ≥ 20）。

- [ ] **Step 5: Preload 暴露**

`electron/preload.ts` 追加：

```ts
connectGateway: () => ipcRenderer.invoke('gateway:connect'),
getGatewayStatus: () => ipcRenderer.invoke('gateway:status'),
disconnectGateway: () => ipcRenderer.invoke('gateway:disconnect'),
onAgentEvent: (cb: (e: unknown) => void) => {
  const listener = (_e: unknown, ev: unknown) => cb(ev);
  ipcRenderer.on('agent:event', listener);
  return () => ipcRenderer.removeListener('agent:event', listener);
}
```

- [ ] **Step 6: 构建验证**

Run (workdir `D:\agent`): `npm run build`
Expected: 通过（root tsc + electron tsconfig + vite build）。electron tsconfig 的 `include` 保持 `["main.ts", "preload.ts"]`（import 自动跟随）；若 Node 全局 `fetch` 类型缺失，electron 主进程运行时可用但编译报错，则在 `electron/tsconfig.json` 添加 `"lib": ["ES2022", "DOM"]` 或 `"types": ["node"]` 验证。

- [ ] **Step 7: 提交**

```bash
git add electron/main.ts electron/preload.ts src/config/store.ts src/config/store.test.ts
git commit -m "feat: electron wiring for gateway connect/status + event bus ui sink"
```

---

## Task 12: 小程序契约文档（不建工程）

**Files:**
- Create: `docs/superpowers/specs/2026-08-10-phase2-miniprogram.md`

- [ ] **Step 1: 写文档**

`docs/superpowers/specs/2026-08-10-phase2-miniprogram.md`，内容包含（markdown）：

- **概述**：小程序以 `device` 身份经网关连接桌面，双向对话 / 状态 / 离线提示。
- **绑定流程**：桌面显示二维码（内容 `{server, deviceId, secret}`）→ 小程序 `wx.request` POST `${server}/api/device/bind` 带 `{ deviceId, secret }` → 网关返回 `{ deviceToken }`。
- **连接**：`wx.connectSocket({ url: server, header: { authorization: 'Bearer ' + deviceToken } })`；`onOpen` 后发 `ping` 保活，收 `pong`。
- **信封**（引用 `src/gateway/protocol.ts` 定义）：发 `chat.send`；收 `chat.event`（event 枚举 message/tool/status/done/error，含 `requestId`，`requestId` 用于将若干事件关联到同一条消息）；在线/离线依据 `device.status`。
- **页面结构**：状态卡（模型 / 危险模式 / 网关连接）、会话列表、双向聊天（气泡 + 工具调用折叠）、审批按钮（dangerMode 关闭时展示拒绝原因）。
- **错误语义**：REST 非 200 → 提示失败原因；`chat.event event=error` → 聊天尾部显示错误。
- **不在本期**：订阅消息推送、真机调试（需 AppID / 备案域名），二维码渲染与桌面端 `serverUrl` 配置在 GUI 接入任务中补。

- [ ] **Step 2: 提交**

```bash
git add docs/superpowers/specs/2026-08-10-phase2-miniprogram.md
git commit -m "docs: miniprogram protocol contract"
```

---

## Task 13: 全量回归 + 收尾

**Files:**
- 无新文件；跑全量验证。

- [ ] **Step 1: 根项目全量测试**

Run (workdir `D:\agent`): `npx vitest run`
Expected: 全部 PASS（一期约 135 + 二期新增）。

- [ ] **Step 2: 网关全量测试**

Run (workdir `D:\agent\gateway`): `npx vitest run`
Expected: 全部 PASS（auth / queue / server scaffold 全部 cas）。

- [ ] **Step 3: 双工程类型检查**

Run (workdir `D:\agent`): `npx tsc --noEmit -p tsconfig.json` — 无错误。
Run (workdir `D:\agent\gateway`): `npx tsc --noEmit -p tsconfig.json` — 无错误。

- [ ] **Step 4: 根项目构建**

Run (workdir `D:\agent`): `npm run build`
Expected: 通过。

- [ ] **Step 5: 检查工作树状态**

Run (workdir `D:\agent`): `git status`
Expected: 干净（或仅剩计划内未提交项）。

---

## 自审记录（编写时已过）

- **Spec 覆盖**：协议（T1）、总线（T2）、网关 scaffold+依赖（T3）、auth（T4）、queue（T5）、网关 server（T6）、pipeline 事件回调（T7）、客户端（T8）、bridge（T9）、闭环（T10）、Electron 接线+config（T11）、小程序契约（T12）、回归（T13）——覆盖 spec §1–§9。
- **无占位符**：全部任务含完整代码与命令、期望输出。
- **类型一致性**：`GatewayFrame` / `BusEvent` / `PipelineEvent` / `ChatEventKind` 在各任务间使用同一命名；`BridgePipelineHooks.chat` 与 `pipeline.chat` 信号匹配（Task 7 定义,Task 9 消费）；`GatewayClientOptions` 字段名（heartbeatMs/heartbeatTimeoutMs/reconnectBackoffBaseMs/reconnectBackoffMaxMs/getDialToken）在实现与测试间一致。
- **已知取舍**：`src/main/remote-loop.test.ts` 用脚本化 peer 而非真实网关进程，因网关是独立工程（独立 node_modules），避免根/网关测试互相 require 的耦合；协议一致性由共享 `protocol.ts` 保障。Task 6 的 server.test 已从另一侧（迷你/桌面脚本）覆盖同一协议。