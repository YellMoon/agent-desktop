import { describe, it, expect, beforeEach } from 'vitest';
import { join } from 'path';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { createAgentPipeline, bindMcpTools, mcpToolToSchema, buildPermissionCheck } from './bootstrap';
import type { AppConfig } from '../config/store';
import { ProtocolType, StreamEventType } from '../protocol/types';
import type { AgentAdapter } from '../protocol/types';
import { ToolRegistry } from '../tools/registry';
import { McpClientManager } from '../mcp/client';
import { PermissionEngine } from '../tools/permission';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pipeline-'));
});

function makeConfig(): AppConfig {
  return {
    models: [],
    permissions: { dangerModeEnabled: false },
    compactionRatio: 0.7,
    theme: 'dark',
    gateway: { enabled: false, serverUrl: '', deviceId: '', secret: '' }
  };
}

describe('buildPermissionCheck', () => {
  it('write_file/edit_file 覆盖已存在文件时受危险开关约束', () => {
    const permission = new PermissionEngine(false);
    const exists = (p: string) => p === '/exists.txt';
    const check = buildPermissionCheck(permission, exists);
    // 覆盖已存在文件：开关关闭 → 拦截
    expect(check('write_file', { path: '/exists.txt', content: 'x' })).toBe(false);
    expect(check('edit_file', { path: '/exists.txt' })).toBe(false);
    // 新建文件：放行
    expect(check('write_file', { path: '/new.txt', content: 'x' })).toBe(true);
    // 开关打开 → 放行
    permission.setDangerMode(true);
    expect(check('write_file', { path: '/exists.txt', content: 'x' })).toBe(true);
  });

  it('run_command 等危险命令仍走原始权限检查', () => {
    const permission = new PermissionEngine(false);
    const check = buildPermissionCheck(permission, () => false);
    expect(check('run_command', { command: 'rm -rf /' })).toBe(false);
    expect(check('run_command', { command: 'npm run build' })).toBe(true);
  });
});

describe('createAgentPipeline', () => {
  it('注册内置工具并暴露 engine/permission/session 组件', () => {
    const config = makeConfig();
    config.models = [
      {
        id: 'deepseek-chat',
        label: 'DeepSeek',
        provider: 'deepseek',
        protocol: ProtocolType.OpenAI,
        baseUrl: 'https://api.deepseek.com',
        model: 'deepseek-chat',
        contextWindow: 64000,
        backupModelIds: [],
        enabled: true
      }
    ];
    const pipe = createAgentPipeline(config, { sessionsRoot: dir });
    expect(pipe.engine).toBeTruthy();
    expect(pipe.permission).toBeTruthy();
    expect(pipe.sessionStore).toBeTruthy();
    expect(pipe.getModelConfigs()).toHaveLength(1);
    expect(pipe.getActiveModelId()).toBe('deepseek-chat');
    expect(pipe.registry.get('read_file')).toBeTruthy();
    expect(pipe.registry.get('write_file')).toBeTruthy();
    expect(pipe.registry.get('list_files')).toBeTruthy();
    expect(pipe.registry.get('edit_file')).toBeTruthy();
    expect(pipe.registry.get('run_command')).toBeTruthy();
    expect(pipe.registry.get('browser_open')).toBeTruthy();
    expect(pipe.registry.get('browser_query')).toBeTruthy();
    expect(pipe.registry.get('browser_close')).toBeTruthy();
  });

  it('无模型时 chat 返回未配置错误且会话与用户消息已持久化', async () => {
    const pipe = createAgentPipeline(makeConfig(), { sessionsRoot: dir });
    const res = await pipe.chat('hi');
    expect(res.ok).toBe(false);
    expect(res.error).toContain('未配置');
    expect(pipe.sessionStore.listSessions().length).toBeGreaterThanOrEqual(1);
    const messages = pipe.sessionStore.loadMessages(res.sessionId);
    expect(messages.length).toBeGreaterThan(0);
    expect(messages[0].content.some((b) => b.type === 'text' && b.text === 'hi')).toBe(true);
  });

  it('permission 接线：dangerMode 关闭拦截危险命令、打开放行', () => {
    const pipe = createAgentPipeline(makeConfig(), { sessionsRoot: dir });
    expect(pipe.permission.check('run_command', { command: 'rm -rf /' })).toBe(false);
    pipe.permission.setDangerMode(true);
    expect(pipe.permission.check('run_command', { command: 'rm -rf /' })).toBe(true);
    expect(pipe.permission.check('run_command', { command: 'npm run build' })).toBe(true);
  });
});

describe('bindMcpTools / mcpToolToSchema', () => {
  it('未连接的服务器：无任何命名空间工具被注册', () => {
    const mcp = new McpClientManager();
    mcp.addServer({ name: 'echo', command: 'node', args: ['-e', '0'], transport: 'stdio' });
    const registry = new ToolRegistry();
    bindMcpTools(mcp, registry);
    expect(registry.list()).toHaveLength(0);
  });

  it('mcpToolToSchema 把 JSON Schema 映射成 ToolParameterSchema', () => {
    const schema = mcpToolToSchema({
      name: 'add',
      description: 'add two numbers',
      inputSchema: {
        type: 'object',
        required: ['a'],
        properties: {
          a: { type: 'integer' },
          b: { type: 'number' },
          flag: { type: 'boolean' },
          note: { type: 'string' },
          nested: { type: 'object' }
        }
      }
    });
    expect(schema.type).toBe('object');
    expect(schema.properties.a.type).toBe('number');
    expect(schema.properties.b.type).toBe('number');
    expect(schema.properties.flag.type).toBe('boolean');
    expect(schema.properties.note.type).toBe('string');
    expect(schema.properties.nested.type).toBe('object');
    expect(schema.required).toEqual(['a']);
  });

  it('inputSchema 缺失时降级为空 properties 的对象 schema', () => {
    const schema = mcpToolToSchema({ name: 'plain', description: 'p' });
    expect(schema.type).toBe('object');
    expect(schema.properties).toEqual({});
    expect(schema.required).toEqual([]);
  });
});

describe('AgentPipeline.chat 事件回调', () => {
  it('无模型时收取 done 事件', async () => {
    const pipe = createAgentPipeline(makeConfig(), { sessionsRoot: dir });
    const events: Array<{ event: string; requestId: string; data: unknown }> = [];
    const res = await pipe.chat('hello', undefined, (e) => events.push(e));
    expect(res.ok).toBe(false);
    const done = events.find((e) => e.event === 'done');
    expect(done).toBeTruthy();
    expect(done!.data).toMatchObject({ ok: false });
  });

  it('message 事件在运行中被回调', async () => {
    const adapter: AgentAdapter = {
      protocol: ProtocolType.OpenAI,
      async *stream() {
        yield { type: StreamEventType.TextDelta, delta: '你好' };
        yield { type: StreamEventType.Done, usage: { inputTokens: 1, outputTokens: 1 } };
      }
    };
    const config = makeConfig();
    config.models = [
      {
        id: 'm', label: 'M', provider: 'x', protocol: ProtocolType.OpenAI,
        baseUrl: 'http://localhost', model: 'm', contextWindow: 1000,
        backupModelIds: [], enabled: true
      }
    ];
    const pipe = createAgentPipeline(config, { sessionsRoot: dir, adapter });
    const events: Array<{ event: string; data: unknown }> = [];
    await pipe.chat('start', undefined, (e) => events.push(e));
    const message = events.find((e) => e.event === 'message');
    expect(message).toBeTruthy();
    expect(message!.data).toMatchObject({ delta: '你好' });
  });
});