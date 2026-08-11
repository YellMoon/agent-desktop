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
    if (r.value.type !== 'chat.send') return;
    expect(r.value.payload.deviceId).toBe('dev-1');
  });

  it('接受 chat.invoke 信封', () => {
    const r = parseGatewayFrame({
      type: 'chat.invoke',
      payload: { requestId: 'req-9', text: 'hi', sessionId: 's-1' }
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    if (r.value.type !== 'chat.invoke') return;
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

describe('review fixes', () => {
  it('chat.event 缺少 data 被拒绝', () => {
    const r = parseChatEvent({ type: 'chat.event', payload: { requestId: 'r', event: 'message' } });
    expect(r.ok).toBe(false);
  });

  it('可选字段类型错误时被丢弃而非拒绝', () => {
    const send = parseChatSend({ type: 'chat.send', payload: { deviceId: 'a', text: 'b', sessionId: 42 } });
    expect(send.ok).toBe(true);
    if (!send.ok) return;
    expect(send.value.sessionId).toBeUndefined();

    const status = parseDeviceStatus({ type: 'device.status', payload: { state: 'online', modelId: 42, dangerMode: 'x' } });
    expect(status.ok).toBe(true);
    if (!status.ok) return;
    expect(status.value.modelId).toBeUndefined();
    expect(status.value.dangerMode).toBeUndefined();
  });
});