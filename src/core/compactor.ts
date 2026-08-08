import { AgentMessage, MessageRole } from './types';

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const ascii = text.replace(/[\u4e00-\u9fff]/g, '').length;
  return Math.ceil(cjk * 1.2 + ascii / 4);
}

const IMAGE_TOKENS = 240;

export function estimateAgentMessageTokens(m: AgentMessage): number {
  return m.content.reduce((sum, b) => {
    if (b.type === 'text') return sum + estimateTokens(b.text);
    if (b.type === 'tool_result') return sum + estimateTokens(b.content);
    if (b.type === 'tool_call') return sum + estimateTokens(JSON.stringify(b.input));
    if (b.type === 'image') return sum + IMAGE_TOKENS;
    return sum;
  }, 0);
}

export function estimateHistoryTokens(msgs: AgentMessage[]): number {
  return msgs.reduce((sum, m) => sum + estimateAgentMessageTokens(m), 0);
}

export function shouldCompact(contextWindow: number, ratio: number, currentTokens: number): boolean {
  return currentTokens >= contextWindow * ratio;
}

const KEEP_LATEST = 4;

export function compact(history: AgentMessage[], summary: string): AgentMessage[] {
  if (history.length <= KEEP_LATEST || summary.trim() === '') {
    return history.slice(-KEEP_LATEST);
  }
  return [
    { role: MessageRole.System, content: [{ type: 'text', text: `【历史上下文摘要】${summary}\n以下为最近消息：` }] },
    ...history.slice(-KEEP_LATEST)
  ];
}

export function buildCompactionSummary(fromHistory: AgentMessage[]): string {
  const older = fromHistory.slice(0, -KEEP_LATEST);
  const parts = older.map((m) => {
    const text = m.content
      .map((b) => {
        if (b.type === 'text') return b.text;
        if (b.type === 'tool_result') return `<tool_result:${b.content}>`;
        if (b.type === 'tool_call') return `<tool_call:${b.name}>`;
        return '';
      })
      .join(' ');
    return `${m.role}: ${text.slice(0, 500)}`;
  });
  return parts.join('\n').slice(0, 8000);
}