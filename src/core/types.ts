export enum MessageRole {
  System = 'system',
  User = 'user',
  Assistant = 'assistant',
  Tool = 'tool'
}

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }
  | { type: 'tool_call'; name: string; input: Record<string, unknown>; callId: string }
  | { type: 'tool_result'; callId: string; content: string };

export interface AgentMessage {
  role: MessageRole;
  content: ContentBlock[];
  id?: string;
  timestamp?: number;
}

export function isUserMessage(m: AgentMessage): boolean {
  return m.role === MessageRole.User;
}
export function isAssistantMessage(m: AgentMessage): boolean {
  return m.role === MessageRole.Assistant;
}

export function createUserText(text: string): AgentMessage {
  return { role: MessageRole.User, content: [createTextContent(text)] };
}

export function createTextContent(text: string): ContentBlock {
  return { type: 'text', text };
}

export function createToolCallContent(name: string, input: Record<string, unknown>, callId: string): ContentBlock {
  return { type: 'tool_call', name, input, callId };
}

export function createToolResultContent(callId: string, content: string): ContentBlock {
  return { type: 'tool_result', callId, content };
}