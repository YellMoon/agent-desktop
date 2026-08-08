import { describe, it, expect } from 'vitest';
import { MessageRole, isUserMessage, isAssistantMessage, createTextContent, createToolCallContent } from './types';

describe('types', () => {
  it('区分 user/assistant/tool 角色', () => {
    expect(isUserMessage({ role: MessageRole.User, content: [] })).toBe(true);
    expect(isAssistantMessage({ role: MessageRole.Assistant, content: [] })).toBe(true);
  });

  it('构造文本内容块', () => {
    const block = createTextContent('hello');
    expect(block.type).toBe('text');
    if (block.type === 'text') {
      expect(block.text).toBe('hello');
    }
  });

  it('构造工具调用内容块', () => {
    const block = createToolCallContent('read_file', { path: 'a.ts' }, 'call_1');
    expect(block.type).toBe('tool_call');
    if (block.type === 'tool_call') {
      expect(block.name).toBe('read_file');
      expect(block.callId).toBe('call_1');
    }
  });
});