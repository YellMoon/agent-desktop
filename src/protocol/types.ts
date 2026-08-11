import { AgentMessage } from '../core/types';
import { ToolSchema } from '../tools/types';

export enum ProtocolType {
  OpenAI = 'openai',
  Anthropic = 'anthropic'
}

export interface ModelConfig {
  id: string;
  label: string;
  provider: string;
  protocol: ProtocolType;
  baseUrl: string;
  model: string;
  apiKey?: string;
  contextWindow: number;
  backupModelIds: string[];
  enabled: boolean;
}

export enum StreamEventType {
  TextDelta = 'text_delta',
  ToolCall = 'tool_call',
  Done = 'done',
  Error = 'error'
}

export type StreamEvent =
  | { type: StreamEventType.TextDelta; delta: string }
  | { type: StreamEventType.ToolCall; name: string; input: Record<string, unknown>; callId: string }
  | { type: StreamEventType.Done; usage: { inputTokens: number; outputTokens: number } }
  | { type: StreamEventType.Error; message: string };

export function isTextDelta(e: StreamEvent): boolean {
  return e.type === StreamEventType.TextDelta;
}
export function isToolCallDelta(e: StreamEvent): boolean {
  return e.type === StreamEventType.ToolCall;
}
export function isDoneEvent(e: StreamEvent): boolean {
  return e.type === StreamEventType.Done;
}
export function isErrorEvent(e: StreamEvent): boolean {
  return e.type === StreamEventType.Error;
}

export interface AgentAdapter {
  readonly protocol: ProtocolType;
  stream(messages: AgentMessage[], tools: ToolSchema[]): AsyncIterable<StreamEvent>;
}