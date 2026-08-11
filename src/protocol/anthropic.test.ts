import { describe, it, expect, vi } from 'vitest';
import { AnthropicAgentAdapter } from './anthropic';
import { StreamEventType } from './types';
import { AgentMessage, MessageRole, createUserText } from '../core/types';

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

  it('多工具轮次将连续 Tool 消息合并为一条带全部 tool_result 的 user 消息', async () => {
    const body = streamBody([
      `data: ${JSON.stringify({ type: 'message_start' })}\n\n`,
      `data: ${JSON.stringify({ type: 'message_delta' })}\n\n`
    ]);
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, body })) as any;
    vi.stubGlobal('fetch', fetchMock);

    const assistant: AgentMessage = {
      role: MessageRole.Assistant,
      content: [
        { type: 'tool_call', name: 'read_file', input: {}, callId: 'tu_1' },
        { type: 'tool_call', name: 'write_file', input: {}, callId: 'tu_2' }
      ]
    };
    const toolMessage1: AgentMessage = {
      role: MessageRole.Tool,
      content: [{ type: 'tool_result', callId: 'tu_1', content: 'contents of a.ts' }]
    };
    const toolMessage2: AgentMessage = {
      role: MessageRole.Tool,
      content: [{ type: 'tool_result', callId: 'tu_2', content: 'written ok' }]
    };
    const history: AgentMessage[] = [createUserText('go'), assistant, toolMessage1, toolMessage2];

    const adapter = new AnthropicAgentAdapter({ apiKey: 'k', model: 'claude-3-5-sonnet' });
    for await (const _ev of adapter.stream(history, [])) {
      // consume events
    }

    const init: any = fetchMock.mock.calls[0][1];
    const sentBody = JSON.parse(init.body);
    const messages: Array<{ role: string; content: Array<Record<string, unknown>> }> = sentBody.messages;

    const lastUser = messages[messages.length - 1];
    expect(lastUser.role).toBe('user');
    const toolResults = lastUser.content.filter((b) => b.type === 'tool_result');
    expect(toolResults.length).toBe(2);
    expect(toolResults.map((b) => b.tool_use_id)).toEqual(['tu_1', 'tu_2']);

    const assistantMsg = messages[messages.length - 2];
    expect(assistantMsg.role).toBe('assistant');
    const toolUses = assistantMsg.content.filter((b) => b.type === 'tool_use');
    expect(toolUses.length).toBe(2);
    expect(toolUses.map((b) => b.id)).toEqual(['tu_1', 'tu_2']);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('从 message_start/message_delta 捕获 usage', async () => {
    const body = streamBody([
      `data: ${JSON.stringify({ type: 'message_start', message: { usage: { input_tokens: 50 } } })}\n\n`,
      `data: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'ok' } })}\n\n`,
      `data: ${JSON.stringify({ type: 'message_delta', usage: { output_tokens: 7 } })}\n\n`
    ]);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, body })) as any);

    const adapter = new AnthropicAgentAdapter({ apiKey: 'k', model: 'claude-3-5-sonnet' });
    const events: any[] = [];
    for await (const ev of adapter.stream([createUserText('hi')], [])) events.push(ev);
    const done = events.find((e) => e.type === StreamEventType.Done);
    expect(done.usage).toEqual({ inputTokens: 50, outputTokens: 7 });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});