import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Client as MCPClient } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport as MCPStdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

export interface McpServerConfig {
  name: string;
  command: string;
  args: string[];
  transport: 'stdio';
  env?: Record<string, string>;
}

export interface McpTool {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

export interface McpCallResult {
  ok: boolean;
  content: string;
  error?: string;
}

export function resultToToolResult(result: unknown): McpCallResult {
  if (result && typeof result === 'object' && 'isError' in result) {
    const isError = Boolean((result as { isError?: boolean }).isError);
    const content = extractContent(result);
    if (isError) {
      return { ok: false, content: '', error: content };
    }
    return { ok: true, content };
  }
  return { ok: true, content: String(result) };
}

function extractContent(result: unknown): string {
  if (result && typeof result === 'object' && 'content' in result) {
    const content = (result as { content?: unknown }).content;
    if (Array.isArray(content)) {
      return content
        .map((c) => {
          if (c && typeof c === 'object' && 'text' in c) return String((c as { text?: unknown }).text);
          if (c && typeof c === 'object' && 'type' in c) return JSON.stringify(c);
          return String(c);
        })
        .join('\n');
    }
    if (typeof content === 'string') return content;
  }
  return JSON.stringify(result);
}

export class McpClientManager {
  private servers = new Map<string, McpServerConfig>();
  private clients = new Map<string, Client>();
  private connected = new Map<string, boolean>();
  private toolCache = new Map<string, McpTool[]>();

  addServer(cfg: McpServerConfig): void {
    this.servers.set(cfg.name, cfg);
    this.toolCache.set(cfg.name, []);
    this.connected.set(cfg.name, false);
    this.clients.delete(cfg.name);
  }

  removeServer(name: string): void {
    this.servers.delete(name);
    this.toolCache.delete(name);
    this.connected.delete(name);
    const client = this.clients.get(name);
    if (client) {
      void client.close();
      this.clients.delete(name);
    }
  }

  listServers(): McpServerConfig[] {
    return Array.from(this.servers.values());
  }

  async connectAll(): Promise<void> {
    for (const cfg of this.servers.values()) {
      await this.connectServer(cfg);
    }
  }

  private async connectServer(cfg: McpServerConfig): Promise<void> {
    if (this.connected.get(cfg.name)) return;
    try {
      const client = new MCPClient({ name: 'agent-desktop', version: '0.1.0' });
      const transport: StdioClientTransport = new MCPStdioClientTransport({
        command: cfg.command,
        args: cfg.args,
        ...(cfg.env ? { env: cfg.env } : {}),
        stderr: 'pipe'
      });
      await client.connect(transport);
      const { tools } = await client.listTools();
      this.clients.set(cfg.name, client);
      this.connected.set(cfg.name, true);
      this.toolCache.set(
        cfg.name,
        tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }))
      );
    } catch (err) {
      console.error(`MCP connect failed for ${cfg.name}:`, err);
      this.connected.set(cfg.name, false);
      this.toolCache.set(cfg.name, []);
    }
  }

  getToolSchemas(name: string): McpTool[] {
    return this.toolCache.get(name) ?? [];
  }

  getConnectionState(name: string): boolean {
    return this.connected.get(name) ?? false;
  }

  async callTool(serverName: string, toolName: string, args: Record<string, unknown>): Promise<McpCallResult> {
    const client = this.clients.get(serverName);
    if (!client) throw new Error(`MCP server "${serverName}" not connected`);
    const res = await client.callTool({ name: toolName, arguments: args });
    return resultToToolResult(res);
  }

  async disconnectAll(): Promise<void> {
    for (const [name, client] of this.clients) {
      try {
        await client.close();
      } catch (err) {
        console.error(`MCP disconnect failed for ${name}:`, err);
      }
    }
    this.clients.clear();
    this.connected.clear();
  }
}