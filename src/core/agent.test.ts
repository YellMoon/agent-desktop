import { describe, it, expect, vi } from 'vitest';
import { AgentEngine } from './agent';
import { ToolRegistry } from '../tools/registry';
import { ProtocolType, StreamEventType } from '../protocol/types';
import type { AgentAdapter, StreamEvent } from '../protocol/types';
import { MessageRole } from './types';
import type { AgentMessage, ContentBlock } from './types';

function makeAdapter(events: StreamEvent[]): AgentAdapter {
  return {
    protocol: ProtocolType.Anthropic,
    stream: async function* (): AsyncGenerator<StreamEvent> {
      for (const e of events) yield e;
    }
  };
}

function user(text: string): AgentMessage {
  return { role: MessageRole.User, content: [{ type: 'text', text }] };
}

describe('AgentEngine', () => {
  it('无工具调用时返回回答', async () => {
    const adapter = makeAdapter([
      { type: StreamEventType.TextDelta, delta: '你好' },
      { type: StreamEventType.Done, usage: { inputTokens: 10, outputTokens: 3 } }
    ]);
    const engine = new AgentEngine(adapter, new ToolRegistry());
    const result = await engine.run([user('hi')]);
    expect(result.ok).toBe(true);
  });

  it('执行工具调用并把结果回填', async () => {
    // 需要 mock 一次文本+工具调用轮，然后第二轮返回最终文本（无工具）
    const rounds: StreamEvent[][] = [
      [
        { type: StreamEventType.TextDelta, delta: '用工具' },
        { type: StreamEventType.ToolCall, name: 'echo', input: { text: 'ping' }, callId: 'c1' },
        { type: StreamEventType.Done, usage: { inputTokens: 5, outputTokens: 2 } }
      ],
      [
        { type: StreamEventType.TextDelta, delta: '最终答案' },
        { type: StreamEventType.Done, usage: { inputTokens: 6, outputTokens: 2 } }
      ]
    ];
    const seenHistories: AgentMessage[][] = [];
    let i = 0;
    const adapter = {
      protocol: ProtocolType.Anthropic,
      stream: async function* (history: AgentMessage[]): AsyncGenerator<StreamEvent> {
        seenHistories.push(history);
        for (const e of rounds[Math.min(i++, rounds.length - 1)]) yield e;
      }
    } as unknown as AgentAdapter;
    const registry = new ToolRegistry();
    registry.register({
      name: 'echo',
      description: 'e',
      parameters: { type: 'object', properties: {} },
      async run(input: any) {
        return { ok: true, output: String(input.prompt ?? '') };
      }
    });
    const engine = new AgentEngine(adapter, registry);
    const result = await engine.run([user('go')]);
    expect(result.ok).toBe(true);
    // 应该包含 tool_result 消息和最终文本
    const texts = result.messages
      .flatMap((m) => m.content)
      .filter((b): b is Extract<ContentBlock, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text);
    expect(texts.join('')).toContain('最终答案');
    // 第二轮传给 adapter 的 history 必须包含第一轮产生的 tool_result 块
    const round2 = seenHistories[1];
    expect(round2).toBeDefined();
    const toolResults = (round2 ?? [])
      .flatMap((m) => m.content)
      .filter((b): b is Extract<ContentBlock, { type: 'tool_result' }> => b.type === 'tool_result');
    expect(toolResults.some((b) => b.callId === 'c1')).toBe(true);
  });

  it('工具报错时将错误文本回填给模型', async () => {
    const adapter = makeAdapter([
      { type: StreamEventType.ToolCall, name: 'boom', input: {}, callId: 'c2' },
      { type: StreamEventType.Done, usage: { inputTokens: 1, outputTokens: 1 } }
    ]);
    const registry = new ToolRegistry();
    registry.register({
      name: 'boom',
      description: 'b',
      parameters: { type: 'object', properties: {} },
      async run() {
        return { ok: false, output: '', error: '磁盘错误' };
      }
    });
    const engine = new AgentEngine(adapter, registry);
    const result = await engine.run([{ role: MessageRole.User, content: [{ type: 'text', text: 'x' }] }]);
    const toolResults = result.messages.flatMap((m) => m.content).filter((b) => b.type === 'tool_result');
    const first = toolResults[0];
    expect(first).toBeTruthy();
    if (first) {
      expect((first as any).content).toContain('磁盘错误');
    }
  });

  it('permissionCheck 拒绝时阻止工具执行并回填权限提示', async () => {
    const rounds: StreamEvent[][] = [
      [
        { type: StreamEventType.ToolCall, name: 'echo', input: { text: 'ping' }, callId: 'c1' },
        { type: StreamEventType.Done, usage: { inputTokens: 5, outputTokens: 2 } }
      ],
      [
        { type: StreamEventType.TextDelta, delta: '完成' },
        { type: StreamEventType.Done, usage: { inputTokens: 6, outputTokens: 2 } }
      ]
    ];
    let i = 0;
    const adapter = {
      protocol: ProtocolType.Anthropic,
      stream: async function* (): AsyncGenerator<StreamEvent> {
        for (const e of rounds[Math.min(i++, rounds.length - 1)]) yield e;
      }
    } as unknown as AgentAdapter;
    const registry = new ToolRegistry();
    const run = vi.fn(async () => ({ ok: true, output: 'ran' }));
    registry.register({
      name: 'echo',
      description: 'e',
      parameters: { type: 'object', properties: {} },
      run
    });
    const onToolResult = vi.fn();
    const engine = new AgentEngine(adapter, registry, { permissionCheck: () => false });
    const result = await engine.run([user('hi')], { onToolResult });
    expect(run).not.toHaveBeenCalled();
    expect(onToolResult).toHaveBeenCalledWith('echo', false);
    const toolResults = result.messages.flatMap((m) => m.content).filter((b) => b.type === 'tool_result');
    expect(toolResults).toHaveLength(1);
    expect((toolResults[0] as any).content).toContain('权限控制');
  });
});