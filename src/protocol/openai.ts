import { AgentMessage, MessageRole } from '../core/types';
import { ToolSchema } from '../tools/types';
import { StreamEvent, StreamEventType, ProtocolType, AgentAdapter } from './types';

export class OpenAiAgentAdapter implements AgentAdapter {
  readonly protocol = ProtocolType.OpenAI;

  constructor(private config: { apiKey: string; baseUrl?: string; model?: string }) {}

  private get baseUrl(): string {
    return this.config.baseUrl ?? 'https://api.openai.com/v1';
  }

  async *stream(history: AgentMessage[], tools: ToolSchema[]): AsyncIterable<StreamEvent> {
    const body = {
      model: this.config.model ?? 'gpt-4o',
      messages: history.map((m) => toOpenAiMessage(m)),
      tools: tools.length
        ? tools.map((t) => ({
            type: 'function',
            function: { name: t.name, description: t.description, parameters: t.parameters }
          }))
        : undefined,
      stream: true
    };
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.config.apiKey}` },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => String(res.status));
      throw new Error(`OpenAI request failed: ${res.status} ${detail}`);
    }
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let usage: { inputTokens: number; outputTokens: number } = { inputTokens: 0, outputTokens: 0 };
    const toolCallAcc = new Map<string, { name: string; args: string }>();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (data === '[DONE]') {
          yield { type: StreamEventType.Done, usage };
          return;
        }
        let chunk: any;
        try {
          chunk = JSON.parse(data);
        } catch {
          continue;
        }
        if (chunk?.usage && !data.includes('[DONE]')) {
          usage = {
            inputTokens: typeof chunk.usage.prompt_tokens === 'number' ? chunk.usage.prompt_tokens : 0,
            outputTokens: typeof chunk.usage.completion_tokens === 'number' ? chunk.usage.completion_tokens : 0
          };
        }
        const choice = chunk?.choices?.[0];
        if (!choice) continue;
        if (choice.delta?.content) {
          yield { type: StreamEventType.TextDelta, delta: choice.delta.content };
        }
        const tcs = choice.delta?.tool_calls;
        if (Array.isArray(tcs)) {
          for (const tc of tcs) {
            const key = typeof tc.id === 'string' && tc.id ? tc.id : String(tc.index ?? 0);
            const entry = toolCallAcc.get(key) ?? { name: '', args: '' };
            if (tc.function?.name) entry.name = tc.function.name;
            if (tc.function?.arguments) entry.args += tc.function.arguments;
            toolCallAcc.set(key, entry);
            if (entry.name && entry.args) {
              try {
                const input = JSON.parse(entry.args) as Record<string, unknown>;
                toolCallAcc.delete(key);
                yield { type: StreamEventType.ToolCall, name: entry.name, input, callId: key };
              } catch {
                // arguments still partial; keep accumulating
              }
            }
          }
        }
      }
    }
    yield { type: StreamEventType.Done, usage };
  }
}

function toOpenAiMessage(aMessage: AgentMessage) {
  switch (aMessage.role) {
    case MessageRole.System:
      return { role: 'system', content: aMessage.content.filter((b) => b.type === 'text').map((b) => b.text).join('') };
    case MessageRole.User: {
      const parts = aMessage.content
        .map((b) => {
          if (b.type === 'text') return { type: 'text', text: b.text };
          if (b.type === 'image') return { type: 'image_url', image_url: { url: `data:${b.mimeType};base64,${b.data}` } };
          return null;
        })
        .filter((x) => x !== null);
      return { role: 'user', content: parts };
    }
    case MessageRole.Assistant: {
      const text = aMessage.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const toolCalls = aMessage.content
        .filter((b) => b.type === 'tool_call')
        .map((b) => ({ id: b.callId, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input) } }));
      return { role: 'assistant', content: text || null, tool_calls: toolCalls.length ? toolCalls : undefined };
    }
    case MessageRole.Tool: {
      const b = aMessage.content[0];
      return {
        role: 'tool',
        content: b?.type === 'tool_result' ? b.content : '',
        tool_call_id: b?.type === 'tool_result' ? b.callId : ''
      };
    }
  }
}