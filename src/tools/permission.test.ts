import { describe, it, expect } from 'vitest';
import { PermissionEngine, DEFAULT_DANGEROUS_REGEX } from './permission';

describe('PermissionEngine', () => {
  it('常规操作默认允许（开关开或关都放行）', () => {
    const on = new PermissionEngine(true);
    const off = new PermissionEngine(false);
    const tool = 'run_command';
    expect(on.check(tool, { command: 'npm run build' })).toBe(true);
    expect(off.check(tool, { command: 'npm run build' })).toBe(true);
  });

  it('危险操作清单：开关关闭时拦截', () => {
    const off = new PermissionEngine(false);
    expect(off.check('run_command', { command: 'rm -rf /' })).toBe(false);
  });

  it('危险操作清单：开关打开时放行', () => {
    const on = new PermissionEngine(true);
    expect(on.check('run_command', { command: 'rm -rf /' })).toBe(true);
  });

  it('自定义额外危险工具', () => {
    const engine = new PermissionEngine(false, ['danger_tool'], []);
    expect(engine.check('danger_tool', {})).toBe(false);
    const engine2 = new PermissionEngine(true, ['danger_tool'], []);
    expect(engine2.check('danger_tool', {})).toBe(true);
  });

  it('删除/覆盖类破坏操作：开关关闭时拦截', () => {
    const off = new PermissionEngine(false);
    expect(off.check('run_command', { command: 'rm -rf /' })).toBe(false);
    expect(off.check('run_command', { command: 'del /tmp' })).toBe(false);
    expect(off.check('run_command', { command: 'remove-item -Recurse C:' })).toBe(false);
  });

  it('删除/覆盖类破坏操作：开关打开时放行', () => {
    const on = new PermissionEngine(true);
    expect(on.check('run_command', { command: 'rm -rf /' })).toBe(true);
    expect(on.check('run_command', { command: 'del /tmp' })).toBe(true);
    expect(on.check('run_command', { command: 'remove-item -Recurse C:' })).toBe(true);
  });

  it('破坏性命令：开关关闭时拦截、打开时放行', () => {
    const off = new PermissionEngine(false);
    const on = new PermissionEngine(true);
    expect(off.check('run_command', { command: 'drop database users' })).toBe(false);
    expect(off.check('run_command', { command: 'git push --force origin main' })).toBe(false);
    expect(on.check('run_command', { command: 'drop database users' })).toBe(true);
    expect(on.check('run_command', { command: 'git push --force origin main' })).toBe(true);
  });

  it('系统级破坏：开关关闭时拦截、打开时放行', () => {
    const off = new PermissionEngine(false);
    const on = new PermissionEngine(true);
    expect(off.check('run_command', { command: 'format c:' })).toBe(false);
    expect(off.check('run_command', { command: 'shutdown -s -t 0' })).toBe(false);
    expect(off.check('run_command', { command: 'reboot now' })).toBe(false);
    expect(on.check('run_command', { command: 'format c:' })).toBe(true);
    expect(on.check('run_command', { command: 'shutdown -s -t 0' })).toBe(true);
    expect(on.check('run_command', { command: 'reboot now' })).toBe(true);
  });

  it('常规操作开关关闭时仍放行', () => {
    const off = new PermissionEngine(false);
    expect(off.check('run_command', { command: 'npm run build' })).toBe(true);
    expect(off.check('run_command', { command: 'git push origin main' })).toBe(true);
    expect(off.check('run_command', { command: 'node server.js' })).toBe(true);
  });

  it('isDangerous 公开方法：危险调用为 true、安全调用为 false', () => {
    const engine = new PermissionEngine(false);
    expect(engine.isDangerous('run_command', { command: 'rm -rf /' })).toBe(true);
    expect(engine.isDangerous('run_command', { command: 'npm run build' })).toBe(false);
  });

  it('isDangerous 对额外危险工具返回 true', () => {
    const engine = new PermissionEngine(false, ['danger_tool'], []);
    expect(engine.isDangerous('danger_tool', {})).toBe(true);
  });

  it('Windows 平台删除语法：开关关闭时拦截', () => {
    const off = new PermissionEngine(false);
    expect(off.check('run_command', { command: 'del C:\\temp\\a.txt' })).toBe(false);
    expect(off.check('run_command', { command: 'del "C:\\temp"' })).toBe(false);
    expect(off.check('run_command', { command: 'rm -fr C:\\tmp' })).toBe(false);
    expect(off.check('run_command', { command: 'rm --recursive C:\\tmp' })).toBe(false);
    expect(off.check('run_command', { command: 'rd /s C:\\tmp' })).toBe(false);
    expect(off.check('run_command', { command: 'rmdir /s C:\\tmp' })).toBe(false);
    expect(off.check('run_command', { command: 'Remove-Item -Recurse C:\\Users' })).toBe(false);
    expect(off.check('run_command', { command: 'ri -rf C:\\Users' })).toBe(false);
  });

  it('Windows 删除语法开关打开时放行', () => {
    const on = new PermissionEngine(true);
    expect(on.check('run_command', { command: 'del C:\\temp\\a.txt' })).toBe(true);
    expect(on.check('run_command', { command: 'rm -fr C:\\tmp' })).toBe(true);
    expect(on.check('run_command', { command: 'rd /s C:\\tmp' })).toBe(true);
  });

    it('被拦截的危险操作记入审计日志', () => {
    const engine = new PermissionEngine(false);
    expect(engine.check('run_command', { command: 'rm -rf /' })).toBe(false);
    const log = engine.getAuditLog();
    expect(log).toHaveLength(1);
    expect(log[0].toolName).toBe('run_command');
    expect(log[0].input).toEqual({ command: 'rm -rf /' });
  });

  it('开关打开时放行的操作不记入审计日志', () => {
    const engine = new PermissionEngine(true);
    engine.check('run_command', { command: 'rm -rf /' });
    expect(engine.getAuditLog()).toHaveLength(0);
  });

  it('常规操作不记入审计日志', () => {
    const engine = new PermissionEngine(false);
    engine.check('run_command', { command: 'npm run build' });
    expect(engine.getAuditLog()).toHaveLength(0);
  });

  it('DEFAULT_DANGEROUS_REGEX 覆盖三类危险清单', () => {
    const haystacks = [
      'run_command rm -rf /',
      'run_command del /tmp',
      'run_command format c:',
      'run_command drop database users',
      'run_command shutdown -s',
      'run_command reboot',
      'run_command remove-item -Recurse C:',
      'run_command git push --force'
    ];
    for (const haystack of haystacks) {
      expect(DEFAULT_DANGEROUS_REGEX.some((re) => re.test(haystack))).toBe(true);
    }
  });
});