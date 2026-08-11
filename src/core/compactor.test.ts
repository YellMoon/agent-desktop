import { describe, it, expect } from 'vitest';
import { estimateTokens, estimateAgentMessageTokens, shouldCompact, compact, buildCompactionSummary } from './compactor';
import { MessageRole, type AgentMessage } from './types';

describe('annotation estimation', () => {
  it('估算中英混排大致 token 数', () => {
    expect(estimateTokens('hello 世界')).toBeGreaterThan(0);
    expect(estimateTokens('')).toBe(0);
  });

  it('按消息内容估算 token', () => {
    const m: AgentMessage = { role: MessageRole.User, content: [{ type: 'text', text: '你好 world' }] };
    expect(estimateAgentMessageTokens(m)).toBeGreaterThan(0);
  });
});

describe('compact threshold', () => {
  it('达到阈值返回需要压缩', () => {
    expect(shouldCompact(100, 0.7, 71)).toBe(true);
    expect(shouldCompact(100, 0.7, 60)).toBe(false);
  });

  it('恰好等于阈值时触发压缩', () => {
    expect(shouldCompact(100, 0.7, 70)).toBe(true);
  });
});

describe('compaction', () => {
  it('折叠最旧消息并保留最新', () => {
    const msgs: AgentMessage[] = [
      { role: MessageRole.User, content: [{ type: 'text', text: 'A' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'B' }] },
      { role: MessageRole.Assistant, content: [{ type: 'text', text: 'C' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'D' }] },
      { role: MessageRole.Assistant, content: [{ type: 'text', text: 'E' }] }
    ];
    const out = compact(msgs, '摘要');
    expect(out.length).toBe(5);
    expect(out[0].content[0].type).toBe('text');
    expect(out[0].role).toBe('system');
    expect(out[0].content[0]).toEqual({ type: 'text', text: '【历史上下文摘要】摘要\n以下为最近消息：' });
    expect(JSON.stringify(out)).toContain('【历史上下文摘要】');
    expect(JSON.stringify(out[1])).toContain('B');
    expect(JSON.stringify(out[2])).toContain('C');
    expect(JSON.stringify(out[3])).toContain('D');
    expect(JSON.stringify(out[4])).toContain('E');
    expect(JSON.stringify(out)).not.toContain('A');
  });

  it('消息数不超过保留上限时不折叠', () => {
    const msgs: AgentMessage[] = [
      { role: MessageRole.User, content: [{ type: 'text', text: 'A' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'B' }] },
      { role: MessageRole.Assistant, content: [{ type: 'text', text: 'C' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'D' }] }
    ];
    const out = compact(msgs, '摘要');
    expect(out.length).toBe(4);
    expect(JSON.stringify(out)).not.toContain('摘要');
    expect(out.every((m) => m.role !== MessageRole.System)).toBe(true);
    expect(out[0].role).toBe(MessageRole.User);
  });

  it('折叠边界不会产生孤立 tool_result（保留其前置 tool_call）', () => {
    const msgs: AgentMessage[] = [
      { role: MessageRole.User, content: [{ type: 'text', text: 'A' }] },
      {
        role: MessageRole.Assistant,
        content: [{ type: 'tool_call', name: 'read_file', input: { path: 'x' }, callId: 'c1' }]
      },
      { role: MessageRole.Tool, content: [{ type: 'tool_result', callId: 'c1', content: 'result1' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'B' }] },
      { role: MessageRole.Assistant, content: [{ type: 'text', text: 'C' }] }
    ];
    const out = compact(msgs, '摘要');
    // 保留窗口若从 tool_result 开始会破坏协议交替；应向上扩到包含其 tool_call
    const tailStart = out[1];
    expect(tailStart.role).toBe(MessageRole.Assistant);
    expect(JSON.stringify(out[1])).toContain('tool_call');
    expect(JSON.stringify(out[2])).toContain('tool_result');
  });

  it('摘要文本包含在被压缩后的消息中', () => {
    const msgs: AgentMessage[] = [
      { role: MessageRole.User, content: [{ type: 'text', text: 'A' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'B' }] },
      { role: MessageRole.Assistant, content: [{ type: 'text', text: 'C' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'D' }] },
      { role: MessageRole.Assistant, content: [{ type: 'text', text: 'E' }] }
    ];
    const out = compact(msgs, '关键摘要');
    expect(out.length).toBe(5);
    expect(out.every((m) => m.role !== MessageRole.System)).toBe(false);
    expect(out[0].role).toBe(MessageRole.System);
    expect(JSON.stringify(out)).toContain('关键摘要');
  });
});

describe('image token estimation', () => {
  it('图片块按固定常量估算而非 base64 长度', () => {
    const longBase64 = 'x'.repeat(1_000_000);
    const m: AgentMessage = {
      role: MessageRole.User,
      content: [{ type: 'image', data: longBase64, mimeType: 'image/png' }]
    };
    const tokens = estimateAgentMessageTokens(m);
    expect(tokens).toBeGreaterThan(0);
    expect(tokens).toBeLessThan(1000);
  });
});
