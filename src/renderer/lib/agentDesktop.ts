import type { ModelConfig } from '../../protocol/types';

export interface ConfigView {
  models: ModelConfig[];
  permissions: { dangerModeEnabled: boolean };
  compactionRatio: number;
  theme: 'light' | 'dark';
}

export interface SessionView {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export interface ChatView {
  ok: boolean;
  error?: string;
  messages: unknown[];
  sessionId: string;
}

export interface McpServerView {
  name: string;
  connected: boolean;
}

export interface AgentDesktopBridge {
  getConfig(): Promise<ConfigView>;
  setConfig(key: string, value: unknown): Promise<void>;
  togglePermission(enabled: boolean): Promise<boolean>;
  listModels(): Promise<ModelConfig[]>;
  listSessions(): Promise<SessionView[]>;
  createSession(title?: string): Promise<string>;
  sendChat(text: string, sessionId?: string): Promise<ChatView>;
  connectMcp(): Promise<McpServerView[]>;
}

export function getBridge(): AgentDesktopBridge | null {
  return (window as unknown as { agentDesktop?: AgentDesktopBridge }).agentDesktop ?? null;
}