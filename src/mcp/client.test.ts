import { describe, it, expect } from 'vitest';
import { McpClientManager } from './client';

describe('McpClientManager', () => {
  it('可注册并列出已配置服务器', () => {
    const mgr = new McpClientManager();
    mgr.addServer({ name: 'fs', command: 'node', args: ['server.js'], transport: 'stdio' });
    expect(mgr.listServers().map((s) => s.name)).toContain('fs');
  });

  it('未连接的服务器查询工具返回空', () => {
    const mgr = new McpClientManager();
    expect(mgr.getToolSchemas('fs')).toEqual([]);
  });

  it('removeServer 清除工具缓存', () => {
    const mgr = new McpClientManager();
    mgr.addServer({ name: 'fs', command: 'node', args: ['server.js'], transport: 'stdio' });
    mgr.removeServer('fs');
    expect(mgr.getToolSchemas('fs')).toEqual([]);
    expect(mgr.listServers().map((s) => s.name)).not.toContain('fs');
  });

  it('连接状态：未注册服务器返回 false', () => {
    const mgr = new McpClientManager();
    expect(mgr.getConnectionState('nonexistent')).toBe(false);
  });

  it('连接状态：已注册但未连接返回 false', () => {
    const mgr = new McpClientManager();
    mgr.addServer({ name: 'fs', command: 'node', args: ['server.js'], transport: 'stdio' });
    expect(mgr.getConnectionState('fs')).toBe(false);
  });
});