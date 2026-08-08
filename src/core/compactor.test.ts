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
});

describe('compaction', () => {
  it('折叠最旧消息并保留最新', () => {
    const msgs: AgentMessage[] = [
      { role: MessageRole.User, content: [{ type: 'text', text: 'A' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'B' }] },
      { role: MessageRole.Assistant, content: [{ type: 'text', text: 'C' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'D' }] }
    ];
    const out = compact(msgs, '摘要');
    expect(out.length).toBeLessThanOrEqual(5);
    expect(out[0].content[0].type).toBe('text');
    expect(out[0].role).toBe('system');
  });

  it('摘要文本包含在被压缩后的消息中', () => {
    const msgs: AgentMessage[] = [
      { role: MessageRole.User, content: [{ type: 'text', text: 'A' }] },
      { role: MessageRole.User, content: [{ type: 'text', text: 'B' }] },
      { role: MessageRole.Assistant, content: [{ type: 'text', text: 'C' }] }
    ];
    const out = compact(msgs, '关键摘要');
    expect(JSON.stringify(out)).toContain('关键摘要');
  });
});
