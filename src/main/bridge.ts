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
