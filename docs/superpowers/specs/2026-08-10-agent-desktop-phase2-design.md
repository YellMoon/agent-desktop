# Agent 桌面应用 — 第二期（移动遥控）设计文档

日期：2026-08-10
状态：已确认
目录：D:\agent

## 1. 范围

第二期在已完成的第一期（核心桌面端）之上叠加**移动遥控链路**，分三个子系统：

1. **公网网关**（`gateway/` 独立工程）：WSS + JWT + 离线任务队列，供小程序与桌面端中转
2. **桌面端拨回客户端**（一期代码库内）：桌面主动向网关建立反向 WebSocket，双向对话实时转发
3. **微信小程序**（本期仅契约）：协议类型 + 文档，不建工程（AppID / 备案域名留待用户提供）

验收点（全部可在无外部资源下验证）：

- 网关单测：认证、任务队列（并发/断连重放/TTL）、协议信封校验
- 桌面端 `bus` / `bridge` vitest 直连本地 WSS 跑通「小程序消息 → 桌面 agent 执行 → 事件回传」闭环
- 无真实 API key：mock adapter，只走一个 `echo` 空跑

## 2. 通信协议（契约先行）

明文 WSS + JSON 信封，不引入 Socket.IO。所有消息以 `{ type, payload }` 包裹，加 `requestId` 关联请求/响应。

四个信封类型：

```
小程序 → 网关          { type:'chat.send',  payload:{ deviceId, sessionId?, text } }
网关   → 桌面(拨回)    { type:'chat.invoke', payload:{ requestId, sessionId?, text } }
桌面   → 网关 → 小程序  { type:'chat.event', payload:{ requestId, event:'message|tool|status|done|error', data } }
桌面   → 网关 → 小程序  { type:'device.status', payload:{ state:'online|offline', modelId?, dangerMode? } }
```

- **拨回连**：桌面只主动连出，服务器永不主动连回（无需公网 IP / 端口映射）
- **离线任务队列**：`chat.send` 时 device 不在线 → 网关按 `deviceId` 存队，拨回重连握手后放行 `chat.invoke`；队列 TTL（默认 10min）后丢弃
- **认证**：JWT。绑定令牌由桌面生成（二维码内容 = `{server, deviceId, secret}`），小程序向网关以 secret 换取 device token；桌面侧用同一 secret 作为拨号口令
- **心跳**：桌面每 15s `ping`，网关无响应 30s 判定离线

## 3. 桌面端改造（一期代码库内）

### 3.1 事件总线 `src/main/bus.ts`

新的模块，统一「UI 与网关」两类消费者：

```ts
interface BusEvent {
  type: 'message' | 'tool' | 'status' | 'done' | 'error';
  data: unknown;
}
type BusSink = 'ui' | 'gw';
class EventBus {
  subscribe(sink: BusSink, handler: (e: BusEvent) => void): () => void;
  publish(e: BusEvent): void;          // 广播给所有 sink
  publishTo(sink: BusSink, e: BusEvent): void;
}
```

管道内部状态（每步工具调用、每轮 delta、最终 done/error）统一从 `bus.publish` 出去；`ui` sink 由 `electron/main.ts` 用 `webContents.send('agent:event', e)` 转发，`gw` sink 由 `bridge` 转发。

### 3.2 远程 chat 入口

`AgentPipeline.chat(text, sessionId?)` 已存在（一期）。新增一个包装：远程进来的 `chat.send` 走同一函数，其产生的每条 `BusEvent` 都带 `requestId`，回传给网关。网关对同一 `requestId` 的 `tool/status` 事件做聚合（小程序不关心 agent 内部重摇），只把最终 `message`/`done`/`error` 完整转发。

### 3.3 拨回客户端 `src/gateway/client.ts`

```
class GatewayClient {
  connect(url, deviceId, secret): void;   // 指数退避重拨
  disconnect(): void;
  getStatus(): 'offline' | 'connecting' | 'online';
  onStatusChange(cb): void;
}
```

- 周期 heartbeat，断线重拨（指数退避，1s→2s→…→30s cap）
- 收到 `chat.invoke` → `pipeline.chat` → 结果事件回 `chat.event`
- 断开时向 UI 发「设备离线」事件
- 单测：直连本地 `gateway` 实例，跑上述闭环

### 3.4 IPC / 配置

- `electron/main.ts`：把现有 `chat:send` 改为经 `bus` 发布；新增 `gateway:connect`、`gateway:status` handler
- `config.json` 增加顶层 `gateway: { serverUrl?, deviceId?, secret?, enabled }`（一期配置结构向后兼容，不破坏已有测试）

## 4. 网关独立工程 `gateway/`

- Node + TypeScript + `ws`，**零框架**（不用 Express/Fastify），单进程
- 仅三个波长：`ws`（WSS 服务）、`jose`（JWT 签发/校验）、Node `http`（小程序换 token 的 REST 端点）
- 目录：
  ```
  gateway/
    package.json / tsconfig.json / vitest.config.ts
    src/
      server.ts     // 启动：HTTP + WSS 监听，路由 closed 处理
      auth.ts       // JWT 签发/校验（secret 换 device token）
      queue.ts      // 离线任务队列（内存，TTL）
      handlers.ts   // chat.send / chat.invoke / chat.event / device.status 路由
    test/
      auth.test.ts  queue.test.ts  protocol.test.ts  server.test.ts
  ```
- **协议类型单一来源**：`src/gateway/protocol.ts`（桌面代码库根下）定义全部信封类型与校验器；网关 tsconfig 以相对路径 `../../src/gateway/protocol.ts` include 同一文件，双端共同编译该文件。这样接口永远一致，无双份定义可漂移。

### 认证流程

1. 桌面端生成 `secret`（随机 32 字节 hex）与 `deviceId`（uuid），拼 `qr = { server, deviceId, secret }`，在 UI 显示二维码（编码内容仅显示）
2. 小程序扫二维码 → `POST /api/device/bind { deviceId, secret }` → 网关校验 secret 与登记一致（首绑时登记）→ 返回 `{ deviceToken }`（JWT，scope=device）
3. 桌面拨回 WSS 握手时带 `Authorization: Bearer <dialToken>`。dial token 由同一个 secret+deviceId 派发（网关存 hash，不存明 secret）

### 任务队列语义

- 缓存 key：`deviceId`
- 条目：`{ requestId, from, text, sessionId?, enqueuedAt }`
- 到达顺序：先进先出（FIFO），同 device 顺序不交错
- 重连握手 → 网关把队列中未过期条目以 `chat.invoke` 依次推给桌面
- TTL 过期条目丢弃，丢弃时若对端仍连接（小程序在线）返回 `chat.event error=expired`

## 5. 微信小程序（本期契约）

- 不建原生工程
- `docs/superpowers/specs/2026-08-10-phase2-miniprogram.md` 仅描述：小程序扫码绑定流程、`wx.connectSocket` 使用该协议、UI 页面结构（状态卡/会话列表/双向聊天/审批按钮）
- 网关 REST 端点（`/api/device/bind`）与 WSS 协议可被任何 WebSocket 客户端复用测试

## 6. 测试策略

| 层 | 工具 | 覆盖 |
|----|------|------|
| 网关逻辑 | vitest（独立工程） | auth、queue（FIFO/并发/TTL/重放）、protocol 校验、server 端到端 |
| 桌面 bus | vitest | sink 广播、requestId 关联、合并 |
| 桌面 gateway client | vitest | 连本地网关闭环：send→invoke→event 回传、断线重连退避、status 广播 |
| 回归 | 一期全部现有测试保持通过 | 配置结构向后兼容 |

关键闭环断言：

1. `chat.send` → 桌面 `chat.invoke` 执行 → `chat.event done` 回传，且 `requestId` 全程一致
2. 断开期间 `chat.send` → 网关入队 → 重连后 `chat.invoke` 补投，FIFO 顺序正确
3. 非法 JWT / 错误协议信封 → 连接被拒或消息被丢弃并记录

## 7. 交付物

- `src/gateway/protocol.ts`（单一协议来源，桌面 & 网关共用）
- `src/main/bus.ts` + `src/main/bus.test.ts`
- `src/gateway/client.ts` + `src/gateway/client.test.ts`
- `gateway/` 独立工程（server/auth/queue/handlers/protocol + 测试）
- `electron/main.ts` 接线（`bus`、`gateway:connect`、`gateway:status`）
- `config.json` 网关字段 + 迁移兼容
- 小程序契约文档（不建工程）

## 8. 明确不做（YAGNI）

- 小程序原生工程、真机调试、推送通知（需 AppID/备案域名）
- 网关多进程 / 数据库持久化（队列内存即可，重启清空）
- SSE 传输（本期仅 WSS）
- 二维码 GUI 渲染：本期由桌面端 `BusEvent` 携带二维码文本（`{server, deviceId, secret}` 编码），纯逻辑不接 GUI；接侧边栏 QR 组件时再加 `qrcode` 依赖

## 9. 风险与缓解

| 风险 | 缓解 |
|------|------|
| 局域网/公网 NAT 阻挠拨回 | 桌面只需出站连公网网关，无需入站；WSS 通过 443，多数 NAT 通 |
| 一期测试被二期改坏 | 配置靠后兼容（只加顶层字段）；pipeline/bus 线程独立，现有测试不触碰 |
| 协议漂移（桌面/网关不同步） | 协议单源 `src/gateway/protocol.ts`，双端共同编译 |
| JWT secret 明文在配置 | 配置只存 hash；secret 只在桌面临时内存持有 |