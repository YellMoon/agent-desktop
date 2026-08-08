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

  async callTool(serverName: string, toolName: string, args: Record<string, unknown>): Promise<string> {
    const client = this.clients.get(serverName);
    if (!client) throw new Error(`MCP server "${serverName}" not connected`);
    const res = await client.callTool({ name: toolName, arguments: args });
    return JSON.stringify(res);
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