import { AgentMessage, MessageRole, createTextContent, createToolCallContent, createToolResultContent } from './types';
import { AgentAdapter, StreamEventType } from '../protocol/types';
import { ToolRegistry } from '../tools/registry';
import { toolOutput } from '../tools/types';
import { estimateHistoryTokens, shouldCompact, compact, buildCompactionSummary } from './compactor';

export interface RunCallbacks {
  onText?: (delta: string) => void;
  onToolCall?: (name: string) => void;
  onToolResult?: (name: string, ok: boolean) => void;
}

export interface AgentEngineOptions {
  maxIterations?: number;
  contextWindow?: number;
  compactionRatio?: number;
  permissionCheck?: (toolName: string, input: Record<string, unknown>) => boolean;
}

export interface AgentRunResult {
  ok: boolean;
  messages: AgentMessage[];
  error?: string;
  stoppedAtLimit?: boolean;
}

export class AgentEngine {
  constructor(
    private adapter: AgentAdapter,
    private registry: ToolRegistry,
    private options: AgentEngineOptions = {}
  ) {}

  private get maxIterations() {
    return this.options.maxIterations ?? 10;
  }
  private get contextWindow() {
    return this.options.contextWindow ?? 200000;
  }
  private get compactionRatio() {
    return this.options.compactionRatio ?? 0.7;
  }

  async run(initialHistory: AgentMessage[], callbacks: RunCallbacks = {}): Promise<AgentRunResult> {
    let history = initialHistory.slice();

    for (let iter = 0; iter < this.maxIterations; iter++) {
      let tokens = estimateHistoryTokens(history);
      if (shouldCompact(this.contextWindow, this.compactionRatio, tokens)) {
        history = compact(history, buildCompactionSummary(history));
        tokens = estimateHistoryTokens(history);
      }

      let assistantText = '';
      const toolCalls: Array<{ name: string; input: Record<string, unknown>; callId: string }> = [];
      let errorMsg: string | undefined;

      try {
        for await (const ev of this.adapter.stream(history, this.registry.schemas())) {
          if (ev.type === StreamEventType.TextDelta) {
            assistantText += ev.delta;
            callbacks.onText?.(ev.delta);
          } else if (ev.type === StreamEventType.ToolCall) {
            if (!ev.name || !ev.callId) continue;
            toolCalls.push({ name: ev.name, input: ev.input, callId: ev.callId });
          } else if (ev.type === StreamEventType.Error) {
            errorMsg = ev.message;
          }
        }
      } catch (err) {
        return { ok: false, messages: history, error: String(err) };
      }
      if (errorMsg) {
        return { ok: false, messages: history, error: errorMsg };
      }

      const assistant: AgentMessage = {
        role: MessageRole.Assistant,
        content: [
          ...(assistantText ? [createTextContent(assistantText)] : []),
          ...toolCalls.map((tc) => createToolCallContent(tc.name, tc.input, tc.callId))
        ]
      };
      history.push(assistant);

      if (toolCalls.length === 0) {
        return { ok: true, messages: history };
      }

      for (const tc of toolCalls) {
        const tool = this.registry.get(tc.name);
        callbacks.onToolCall?.(tc.name);
        if (!tool) {
          history.push(createToolResultMessage(tc.callId, `未知工具: ${tc.name}`));
          callbacks.onToolResult?.(tc.name, false);
          continue;
        }
        if (this.options.permissionCheck && !this.options.permissionCheck(tc.name, tc.input)) {
          history.push(createToolResultMessage(tc.callId, '操作已被权限控制阻止（危险操作模式未开启）'));
          callbacks.onToolResult?.(tc.name, false);
          continue;
        }
        try {
          const result = await tool.run(tc.input);
          history.push(createToolResultMessage(tc.callId, toolOutput(result)));
          callbacks.onToolResult?.(tc.name, result.ok);
        } catch (err) {
          history.push(createToolResultMessage(tc.callId, `工具执行失败: ${String(err)}`));
          callbacks.onToolResult?.(tc.name, false);
        }
      }
    }

    return { ok: true, messages: history, stoppedAtLimit: true };
  }
}

function createToolResultMessage(callId: string, content: string): AgentMessage {
  return { role: MessageRole.Tool, content: [createToolResultContent(callId, content)] };
}