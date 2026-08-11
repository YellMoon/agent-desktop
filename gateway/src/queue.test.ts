import { describe, it, expect } from 'vitest';
import { OfflineQueue } from './queue.js';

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
    let clock = 1000;
    const q = new OfflineQueue({ ttlMs: 50, now: () => clock });
    q.enqueue(invoke('d1', 'stale'));
    clock += 80;
    expect(q.dequeueAll('d1')).toHaveLength(0);
  });

  it('TTL 内条目保留', () => {
    let clock = 1000;
    const q = new OfflineQueue({ ttlMs: 1000, now: () => clock });
    q.enqueue(invoke('d1', 'fresh'));
    clock += 500;
    expect(q.dequeueAll('d1')).toHaveLength(1);
  });
});