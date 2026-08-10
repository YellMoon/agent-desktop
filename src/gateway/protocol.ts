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
    case 'chat.send': {
      const parsed = parseChatSend(raw);
      if (!parsed.ok) return parsed;
      return { ok: true, value: { type: 'chat.send', payload: parsed.value } };
    }
    case 'chat.invoke': {
      const parsed = parseChatInvoke(raw);
      if (!parsed.ok) return parsed;
      return { ok: true, value: { type: 'chat.invoke', payload: parsed.value } };
    }
    case 'chat.event': {
      const parsed = parseChatEvent(raw);
      if (!parsed.ok) return parsed;
      return { ok: true, value: { type: 'chat.event', payload: parsed.value } };
    }
    case 'device.status': {
      const parsed = parseDeviceStatus(raw);
      if (!parsed.ok) return parsed;
      return { ok: true, value: { type: 'device.status', payload: parsed.value } };
    }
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