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