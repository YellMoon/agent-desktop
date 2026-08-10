# 小程序端契约文档（微信小程序 × Agent 桌面）

日期：2026-08-10
状态：契约先行（本期不建工程，AppID / 备案域名留待用户提供）
关联：`docs/superpowers/specs/2026-08-10-agent-desktop-phase2-design.md`

## 1. 概述

小程序以 `device`（设备）身份经公网网关连接桌面 Agent，实现：

- 双向对话：手机发消息，桌面 Agent 执行并流式回传（消息 / 工具调用 / 状态 / 完成 / 错误）
- 设备状态：桌面在线 / 离线提示
- 离线兜底：桌面离线时消息进入网关队列，桌面拨回重连后补投

链路方向：`小程序 ⇄(WSS) 网关 ⇄(拨回 WSS) 桌面`。桌面只主动连出，服务器永不主动连回（无需公网 IP / 端口映射）。

## 2. 绑定流程

1. 桌面生成二维码，内容为 JSON：`{ "server": "wss://gw.example.com", "deviceId": "dev-1", "secret": "xxxx" }`
2. 小程序扫码后读取 `{ server, deviceId, secret }`，调用：

   ```
   POST {serverHTTP}/api/device/bind
   Content-Type: application/json
   Body: { "deviceId": "dev-1", "secret": "xxxx" }
   ```

   - `serverHTTP` = `wss://` 换成 `https://`（`ws://` 换成 `http://`）
   - 成功：`200 { "ok": true, "deviceToken": "<jwt>" }`
   - 失败：`401 { "error": "unauthorized" }` 或非 200 状态码，提示失败原因

3. 小程序本地保存 `deviceToken`（device 作用域，TTL 默认 24h，过期后重新 bind）

## 3. 连接

```
wx.connectSocket({ url: server, header: { authorization: 'Bearer ' + deviceToken } })
```

- 连接地址必须带查询参数标记会话类型：`wss://gw.example.com?name=mini`，否则网关按桌面会话处理
- `onOpen` 后：发 `{ "type": "ping" }` 保活，收 `{ "type": "pong" }`；长连断开由 `onClose` / `onError` 触发指数退避重连
- 桌面侧状态：`device.status` 帧 `state: 'online' | 'offline'`

## 4. 信封

协议类型与校验器以 `src/gateway/protocol.ts` 为唯一事实来源（`GatewayFrame`）。所有消息以 `{ type, payload }` 包裹。

### 4.1 小程序 → 网关

```
{ "type": "chat.send", "payload": { "deviceId": "dev-1", "sessionId": "s-1", "text": "帮我查天气" } }
```

- `sessionId` 可选；网关转发给桌面时生成 `requestId`（`chat.invoke`）

### 4.2 网关 → 小程序

```
{ "type": "chat.event", "payload": { "requestId": "r-123", "event": "message", "data": { "delta": "..." } } }
{ "type": "device.status", "payload": { "state": "online", "modelId": "deepseek-chat", "dangerMode": false } }
```

- `chat.event` 的 `event` 枚举：`message` | `tool` | `status` | `done` | `error`
- 同一 `requestId` 下多条事件归属于同一条消息；以 `done`（成功）或 `error`（失败）收尾
- `device.status` 携带 `state`（online/offline），可选 `modelId`、`dangerMode`（危险模式开关，审批按钮据此显示）

### 4.3 心跳

`ping` / `pong` 为无 payload 帧，双向保活。

## 5. 页面结构

- **状态卡**：模型标识（`device.status.modelId`）、危险模式（`dangerMode`）、网关连接状态（socket 开/关、重连中）
- **会话列表**：本地会话维度，绑定 `sessionId`
- **双向聊天**：气泡列表（文本增量追加 `data.delta`）+ 工具调用折叠（`event: 'tool'` 时展示）
- **审批按钮**：当 `dangerMode` 关闭且工具操作被权限引擎判定为危险时，桌面拒绝并回 `chat.event event: 'error'`，`data.error` 为拒绝原因；本期按钮仅展示原因，不发起审批
- **离线提示**：socket 断开或 `device.status offline` 时显示「桌面离线，消息将排队补发」

## 6. 错误语义

- REST 非 200：显示接口返回的 `error`（如 `unauthorized`、`method not allowed`、`invalid JSON`、`not found`）
- `chat.event event: 'error'`：聊天尾部显示 `data.error`
- 帧校验失败 / 非 JSON：网关丢弃并仅记录日志，小程序不应重发畸形帧
- 离线队列：`chat.send` 时桌面不在线则入队（默认 TTL 10min），桌面拨回后补投，`requestId` 由网关重新生成

## 7. 不在本期

- 订阅消息推送（模板消息 / `wx.subscribeMessage`）
- 真机调试（需 AppID / 已备案 wss 域名）
- 二维码渲染与桌面端 `serverUrl` 配置的 GUI 接入（并入后续 GUI 任务）
- 审批流（仅展示拒绝原因，不落审批接口）
