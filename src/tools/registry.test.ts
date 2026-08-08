import { describe, it, expect } from 'vitest';
import { ToolRegistry } from './registry';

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
});