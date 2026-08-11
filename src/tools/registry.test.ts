import { describe, it, expect } from 'vitest';
import { ToolRegistry } from './registry';
import { toolOutput } from './types';

describe('ToolRegistry', () => {
  it('注册与查找工具', () => {
    const reg = new ToolRegistry();
    const tool = {
      name: 'echo',
      description: '回显文本',
      parameters: { type: 'object', properties: {} } as const,
      async run(input: Record<string, unknown>) {
        return { ok: true, output: String(input.text ?? '') };
      }
    };
    reg.register(tool);
    expect(reg.get('echo')).toBe(tool);
    expect(reg.list().length).toBe(1);
  });

  it('重复注册抛错', () => {
    const reg = new ToolRegistry();
    reg.register({
      name: 'x', description: 'x', parameters: { type: 'object', properties: {} } as const,
      async run() { return { ok: true, output: '' }; }
    });
    expect(() =>
      reg.register({
        name: 'x', description: 'y', parameters: { type: 'object', properties: {} } as const,
        async run() { return { ok: true, output: '' }; }
      })
    ).toThrow('already registered');
  });

  it('schemas 返回名称/描述/参数', () => {
    const reg = new ToolRegistry();
    reg.register({
      name: 'echo',
      description: '回显文本',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: '要回显的文字' } },
        required: ['text']
      },
      async run(input: Record<string, unknown>) {
        return { ok: true, output: String(input.text ?? '') };
      }
    });
    expect(reg.schemas()).toEqual([
      {
        name: 'echo',
        description: '回显文本',
        parameters: {
          type: 'object',
          properties: { text: { type: 'string', description: '要回显的文字' } },
          required: ['text']
        }
      }
    ]);
  });
});

describe('toolOutput', () => {
  it('成功时返回 output', () => {
    expect(toolOutput({ ok: true, output: 'result' })).toBe('result');
  });

  it('失败时返回 error', () => {
    expect(toolOutput({ ok: false, output: '', error: 'boom' })).toBe('boom');
  });

  it('失败且无 error 时回退到 output', () => {
    expect(toolOutput({ ok: false, output: 'fallback' })).toBe('fallback');
  });
});