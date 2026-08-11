import { AgentEngine } from '../core/agent';
import { AgentMessage, MessageRole, createTextContent } from '../core/types';
import { ToolRegistry } from '../tools/registry';
import { PermissionEngine } from '../tools/permission';
import { OpenAiAgentAdapter } from '../protocol/openai';
import { AnthropicAgentAdapter } from '../protocol/anthropic';
import { AgentAdapter, ModelConfig, ProtocolType, StreamEvent, StreamEventType } from '../protocol/types';
import type { AppConfig } from '../config/store';
import { readFileTool, writeFileTool, listFilesTool, editFileTool, runCommandTool } from '../tools/file';
import { browserOpenTool, browserQueryTool, browserCloseTool } from '../tools/browser';
import { SessionStore } from '../sessions/store';
import { AgentTool, PropertySchema, ToolParameterSchema } from '../tools/types';
import { McpClientManager, McpTool } from '../mcp/client';
import { existsSync } from 'fs';

/**
 * Tools that overwrite an existing file are "覆盖文件" — one of the three
 * irreversible-op classes gated by the danger switch. When the target already
 * exists they must follow dangerMode; fresh-file writes are allowed freely.
 */
const FILE_OVERWRITE_TOOLS = new Set(['write_file', 'edit_file']);

export function buildPermissionCheck(
  permission: PermissionEngine,
  fileExists: (path: string) => boolean = existsSync
): (toolName: string, input: Record<string, unknown>) => boolean {
  return (name, input) => {
    const target = String(input.path ?? '');
    if (FILE_OVERWRITE_TOOLS.has(name) && target && fileExists(target)) {
      return permission.getDangerMode();
    }
    return permission.check(name, input);
  };
}

const noModelAdapter: AgentAdapter = {
  protocol: ProtocolType.OpenAI,
  async *stream(): AsyncGenerator<StreamEvent> {
    yield { type: StreamEventType.Error, message: '未配置可用模型' };
  }
};

export interface ChatResult {
  ok: boolean;
  error?: string;
  messages: AgentMessage[];
  sessionId: string;
}

export interface PipelineEvent {
  event: 'message' | 'tool' | 'status' | 'done' | 'error';
  requestId: string;
  data: unknown;
}

export interface PipelineOptions {
  sessionsRoot?: string;
  adapter?: AgentAdapter;
}

export interface AgentPipeline {
  engine: AgentEngine;
  permission: PermissionEngine;
  registry: ToolRegistry;
  sessionStore: SessionStore;
  getModelConfigs: () => ModelConfig[];
  getActiveModelId: () => string;
  chat: (text: string, sessionId?: string, onEvent?: (e: PipelineEvent) => void) => Promise<ChatResult>;
}

export function createAgentPipeline(config: AppConfig, options: PipelineOptions = {}): AgentPipeline {
  const registry = new ToolRegistry();
  for (const factory of [
    readFileTool,
    writeFileTool,
    listFilesTool,
    editFileTool,
    runCommandTool,
    browserOpenTool,
    browserQueryTool,
    browserCloseTool
  ]) {
    registry.register(factory());
  }

  const permission = new PermissionEngine(config.permissions.dangerModeEnabled);

  const modelConfigs = config.models ?? [];
  const active = modelConfigs.find((m) => m.enabled);
  const adapter: AgentAdapter =
    options.adapter ??
    (active
      ? active.protocol === ProtocolType.Anthropic
        ? new AnthropicAgentAdapter({ apiKey: active.apiKey ?? '', baseUrl: active.baseUrl, model: active.model })
        : new OpenAiAgentAdapter({ apiKey: active.apiKey ?? '', baseUrl: active.baseUrl, model: active.model })
      : noModelAdapter);

  const engine = new AgentEngine(adapter, registry, {
    contextWindow: active?.contextWindow,
    compactionRatio: config.compactionRatio,
    permissionCheck: buildPermissionCheck(permission)
  });

  // NOTE: SessionStore appends "sessions" itself — pass the ROOT, never a
  // pre-appended "…/sessions" path (callers of createAgentPipeline must keep this).
  const sessionStore = new SessionStore(options.sessionsRoot ?? process.cwd());

  async function chat(
    text: string,
    sessionId?: string,
    onEvent?: (e: PipelineEvent) => void
  ): Promise<ChatResult> {
    const id = sessionId ?? sessionStore.createSession({ title: text.slice(0, 30) });
    const history = sessionStore.loadMessages(id);
    const userMsg: AgentMessage = { role: MessageRole.User, content: [createTextContent(text)] };
    sessionStore.append(id, userMsg);
    history.push(userMsg);

    // Identity-based dedupe: JSON of everything we already persisted (loaded
    // history + the user message). Compaction may fold messages away in the
    // result; anything already in the set is skipped, everything else appended.
    const persisted = new Set<string>();
    for (const m of history) persisted.add(JSON.stringify(m));

    const emit = (event: PipelineEvent['event'], data: unknown) =>
      onEvent?.({ event, requestId: 'local', data });

    const res = await engine.run(history, {
      onText: (delta) => emit('message', { delta }),
      onToolCall: (name) => emit('tool', { name }),
      onToolResult: (name, ok) => emit('tool', { name, ok })
    });
    emit('done', { ok: res.ok, error: res.error, stoppedAtLimit: res.stoppedAtLimit });

    for (const m of res.messages) {
      const sig = JSON.stringify(m);
      if (persisted.has(sig)) continue;
      sessionStore.append(id, m);
      persisted.add(sig);
    }

    return { ok: res.ok, error: res.error, messages: res.messages, sessionId: id };
  }

  return {
    engine,
    permission,
    registry,
    sessionStore,
    getModelConfigs: () => modelConfigs,
    getActiveModelId: () => active?.id ?? '',
    chat
  };
}

export const MCP_TOOL_NAMESPACE_SEPARATOR = '__';

function normalizePropertyType(raw: unknown): PropertySchema['type'] {
  switch (raw) {
    case 'string':
      return 'string';
    case 'number':
    case 'integer':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return 'array';
    case 'object':
      return 'object';
    case 'null':
      return 'null';
    default:
      return 'string';
  }
}

export function mcpToolToSchema(t: McpTool): ToolParameterSchema {
  const rawSchema =
    t.inputSchema && typeof t.inputSchema === 'object'
      ? (t.inputSchema as { properties?: unknown; required?: unknown })
      : {};
  const properties = (rawSchema.properties ?? {}) as Record<
    string,
    { type?: unknown; description?: unknown }
  >;
  const result: Record<string, PropertySchema> = {};
  for (const [key, prop] of Object.entries(properties)) {
    const property =
      prop && typeof prop === 'object' ? (prop as { type?: unknown; description?: unknown }) : {};
    result[key] = {
      type: normalizePropertyType(property.type),
      ...(typeof property.description === 'string' ? { description: property.description } : {})
    };
  }
  const required = Array.isArray(rawSchema.required)
    ? rawSchema.required.filter((r): r is string => typeof r === 'string')
    : [];
  return { type: 'object', properties: result, required };
}

export function bindMcpTools(mcp: McpClientManager, registry: ToolRegistry): void {
  for (const cfg of mcp.listServers()) {
    for (const t of mcp.getToolSchemas(cfg.name)) {
      // Namespaced as `<server>__<tool>` so the same tool name from different
      // MCP servers cannot collide in the shared ToolRegistry.
      const name = `${cfg.name}${MCP_TOOL_NAMESPACE_SEPARATOR}${t.name}`;
      registry.register({
        name,
        description: t.description ? `${t.description} (MCP: ${cfg.name})` : `MCP tool ${cfg.name} ${t.name}`,
        parameters: mcpToolToSchema(t),
        async run(input) {
          const r = await mcp.callTool(cfg.name, t.name, input);
          return { ok: r.ok, output: r.content, error: r.error };
        }
      });
    }
  }
}

export type { McpTool };