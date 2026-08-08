import { describe, it, expect, vi } from 'vitest';
import { OpenAiAgentAdapter } from './openai';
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

describe('OpenAiAgentAdapter', () => {
  it('stream 将文本增量事件交给调用方', async () => {
    const body = streamBody([
      `data: ${JSON.stringify({ id: '1', choices: [{ delta: { content: 'Hi' } }] })}\n\n`,
      `data: ${JSON.stringify({ id: '1', choices: [{ delta: { content: ' there' } }] })}\n\n`,
      'data: [DONE]\n\n'
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, body })) as any
    );

    const adapter = new OpenAiAgentAdapter({ apiKey: 'k', model: 'gpt-4o' });
    const events: any[] = [];
    for await (const ev of adapter.stream([createUserText('hi')], [])) {
      events.push(ev);
    }
    const text = events.filter((e) => e.type === StreamEventType.TextDelta).map((e) => e.delta).join('');
    expect(text).toBe('Hi there');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('忽略不带 content 的增量（如工具参数相关的空块）', async () => {
    const body = streamBody([
      `data: ${JSON.stringify({ id: '1', choices: [{ delta: { role: 'assistant' } }] })}\n\n`,
      'data: [DONE]\n\n'
    ]);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, body })) as any);
    const adapter = new OpenAiAgentAdapter({ apiKey: 'k', model: 'gpt-4o' });
    const events: any[] = [];
    for await (const ev of adapter.stream([createUserText('hi')], [])) events.push(ev);
    expect(events.filter((e) => e.type === StreamEventType.TextDelta).length).toBe(0);
    expect(events.some((e) => e.type === StreamEventType.Done)).toBe(true);
    vi.unstubAllGlobals();
  });
});