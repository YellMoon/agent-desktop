import { AgentMessage, ContentBlock, MessageRole } from '../core/types';
import { ToolSchema } from '../tools/types';
import { StreamEvent, StreamEventType, ProtocolType, AgentAdapter } from './types';

export interface AnthropicAdapterConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  maxTokens?: number;
}

export class AnthropicAgentAdapter implements AgentAdapter {
  readonly protocol = ProtocolType.Anthropic;

  constructor(private config: AnthropicAdapterConfig) {}

  private get baseUrl(): string {
    return this.config.baseUrl ?? 'https://api.anthropic.com/v1';
  }

  async *stream(history: AgentMessage[], tools: ToolSchema[]): AsyncIterable<StreamEvent> {
    const system = history
      .filter((m) => m.role === MessageRole.System)
      .flatMap((m) => m.content)
      .filter((b): b is Extract<ContentBlock, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text)
      .join('\n');
    const body = {
      model: this.config.model ?? 'claude-3-5-sonnet',
      system: system || undefined,
      messages: toAnthropicMessages(history),
      tools: tools.length
        ? tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }))
        : undefined,
      stream: true,
      max_tokens: this.config.maxTokens ?? 8192
    };
    const res = await fetch(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.config.apiKey,
        'anthropic-version': '2023-06-01',
        'Accept': 'text/event-stream'
      },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => String(res.status));
      throw new Error(`Anthropic request failed: ${res.status} ${detail}`);
    }
    if (!res.body) throw new Error('Anthropic response body missing');

    const toolBlocks = new Map<number, { id: string; name: string; args: string }>();
    let usage = { inputTokens: 0, outputTokens: 0 };

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        let data = '';
        for (const line of frame.split('\n')) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data:')) {
            data = trimmed.slice(5).trim();
            break;
          }
        }
        if (!data) continue;
        let evt: unknown;
        try {
          evt = JSON.parse(data);
        } catch {
          continue;
        }
        if (typeof evt !== 'object' || evt === null) continue;
        const record = evt as Record<string, unknown>;
        if (typeof record.type !== 'string' || !record.type) continue;

        if (record.type === 'content_block_start') {
          const cb = record.content_block as { type?: unknown; id?: unknown; name?: unknown } | undefined;
          if (cb?.type === 'tool_use' && typeof cb.id === 'string' && typeof cb.name === 'string') {
            toolBlocks.set(typeof record.index === 'number' ? record.index : 0, {
              id: cb.id,
              name: cb.name,
              args: ''
            });
          }
        } else if (record.type === 'content_block_delta') {
          const delta = record.delta as { type?: unknown; text?: unknown; partial_json?: unknown } | undefined;
          if (delta?.type === 'text_delta' && typeof delta.text === 'string' && delta.text) {
            yield { type: StreamEventType.TextDelta, delta: delta.text };
          } else if (delta?.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
            const blk = toolBlocks.get(typeof record.index === 'number' ? record.index : 0);
            if (blk && delta.partial_json) blk.args += delta.partial_json;
          }
        } else if (record.type === 'message_start') {
          const msg = record.message as { usage?: { input_tokens?: unknown } } | undefined;
          if (typeof msg?.usage?.input_tokens === 'number') {
            usage = { ...usage, inputTokens: msg.usage.input_tokens };
          }
        } else if (record.type === 'message_delta') {
          const urg = (evt as { usage?: { input_tokens?: unknown; output_tokens?: unknown } }).usage;
          if (typeof urg?.input_tokens === 'number') usage = { ...usage, inputTokens: urg.input_tokens };
          if (typeof urg?.output_tokens === 'number') usage = { ...usage, outputTokens: urg.output_tokens };
        } else if (record.type === 'error') {
          const err = record.error as { message?: unknown } | undefined;
          yield {
            type: StreamEventType.Error,
            message: typeof err?.message === 'string' ? err.message : 'Anthropic stream error'
          };
          return;
        }
      }
    }

    for (const blk of toolBlocks.values()) {
      let input: Record<string, unknown> = {};
      if (blk.args) {
        try {
          const parsed: unknown = JSON.parse(blk.args);
          if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
            input = parsed as Record<string, unknown>;
          }
        } catch {
          // partial or malformed args; fall back to {}
        }
      }
      yield { type: StreamEventType.ToolCall, name: blk.name, input, callId: blk.id };
    }
    yield { type: StreamEventType.Done, usage };
  }
}

interface AnthropicMessageParam {
  role: 'user' | 'assistant';
  content: unknown[];
}

function toAnthropicMessages(messages: AgentMessage[]): AnthropicMessageParam[] {
  const grouped: AgentMessage[] = [];
  for (const m of messages) {
    if (m.role === MessageRole.System) continue;
    if (m.role === MessageRole.Tool) {
      const last = grouped[grouped.length - 1];
      if (last && last.role === MessageRole.Tool) {
        last.content.push(...m.content);
      } else {
        grouped.push({ role: MessageRole.Tool, content: [...m.content] });
      }
    } else {
      grouped.push(m);
    }
  }
  if (grouped.length > 0 && grouped[0].role === MessageRole.Assistant) {
    grouped.unshift({ role: MessageRole.User, content: [{ type: 'text', text: '(continue)' }] });
  }
  return grouped.map(toAnthropicMessage);
}

function toAnthropicMessage(m: AgentMessage): AnthropicMessageParam {
  switch (m.role) {
    case MessageRole.User: {
      const content: unknown[] = [];
      for (const block of m.content) {
        if (block.type === 'text') {
          content.push({ type: 'text', text: block.text });
        } else if (block.type === 'image') {
          content.push({
            type: 'image',
            source: { type: 'base64', media_type: block.mimeType, data: block.data }
          });
        }
      }
      return { role: 'user', content };
    }
    case MessageRole.Assistant: {
      const blocks: unknown[] = [];
      for (const block of m.content) {
        if (block.type === 'text') {
          blocks.push({ type: 'text', text: block.text });
        } else if (block.type === 'tool_call') {
          blocks.push({ type: 'tool_use', id: block.callId, name: block.name, input: block.input });
        }
      }
      return { role: 'assistant', content: blocks };
    }
    case MessageRole.Tool: {
      const resultBlocks = m.content.filter(
        (b): b is Extract<ContentBlock, { type: 'tool_result' }> => b.type === 'tool_result'
      );
      return { role: 'user', content: resultBlocks.map((b) => ({ type: 'tool_result', tool_use_id: b.callId, content: b.content })) };
    }
    case MessageRole.System: {
      const text = m.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      return { role: 'user', content: [{ type: 'text', text }] };
    }
  }
}