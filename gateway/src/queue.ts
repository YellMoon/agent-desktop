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