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