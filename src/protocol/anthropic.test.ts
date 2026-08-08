import { describe, it, expect, vi } from 'vitest';
import { AnthropicAgentAdapter } from './anthropic';
import { StreamEventType } from './types';
import { createUserText } from '../core/types';

function streamBody(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    }
  });
}

describe('AnthropicAgentAdapter', () => {
  it('stream 将文本增量事件交给调用方', async () => {
    const body = streamBody([
      `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } })}\n\n`,
      `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: ' there' } })}\n\n`,
      `event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', usage: { output_tokens: 2 } })}\n\n`
    ]);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, body })) as any);

    const adapter = new AnthropicAgentAdapter({ apiKey: 'k', model: 'claude-3-5-sonnet' });
    const events: any[] = [];
    for await (const ev of adapter.stream([createUserText('hi')], [])) {
      events.push(ev);
    }
    const text = events.filter((e) => e.type === StreamEventType.TextDelta).map((e) => e.delta).join('');
    expect(text).toBe('Hi there');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('聚合 input_json_delta 到 ToolCall 事件', async () => {
    const body = streamBody([
      `event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tu_1', name: 'read_file', input: {} } })}\n\n`,
      `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"path":' } })}\n\n`,
      `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '"a.ts"}' } })}\n\n`,
      `event: content_block_stop\ndata: ${JSON.stringify({ type: 'content_block_stop', index: 0 })}\n\n`
    ]);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, body })) as any);

    const adapter = new AnthropicAgentAdapter({ apiKey: 'k', model: 'claude-3-5-sonnet' });
    const events: any[] = [];
    for await (const ev of adapter.stream([createUserText('hi')], [])) events.push(ev);
    const calls = events.filter((e) => e.type === StreamEventType.ToolCall);
    expect(calls.length).toBe(1);
    expect(calls[0].name).toBe('read_file');
    expect(calls[0].input).toEqual({ path: 'a.ts' });
    expect(calls[0].callId).toBe('tu_1');
    vi.unstubAllGlobals();
  });
});