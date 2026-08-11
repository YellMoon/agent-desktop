import { describe, it, expect } from 'vitest';
import { StreamEventType, isTextDelta, isToolCallDelta, isDoneEvent, isErrorEvent } from './types';

describe('stream events', () => {
  it('识别文本增量事件', () => {
    expect(isTextDelta({ type: StreamEventType.TextDelta, delta: 'a' })).toBe(true);
  });
  it('识别工具调用增量事件', () => {
    expect(isToolCallDelta({ type: StreamEventType.ToolCall, name: 'read_file', input: {}, callId: 'c1' })).toBe(true);
  });
  it('识别完成与错误事件', () => {
    expect(isDoneEvent({ type: StreamEventType.Done, usage: { inputTokens: 1, outputTokens: 1 } })).toBe(true);
    expect(isErrorEvent({ type: StreamEventType.Error, message: 'boom' })).toBe(true);
  });
});