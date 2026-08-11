import { describe, it, expect, vi } from 'vitest';
import { FallbackManager } from './fallback';

describe('FallbackManager', () => {
  it('主模型失败时切到备用模型', async () => {
    const primary = vi.fn(async () => { throw new Error('upstream 429'); });
    const backup = vi.fn(async () => 'ok-from-backup');
    const fm = new FallbackManager([{ run: primary }, { run: backup }]);
    const res = await fm.execute();
    expect(res).toBe('ok-from-backup');
    expect(primary).toHaveBeenCalled();
    expect(backup).toHaveBeenCalled();
  });

  it('全部失败抛出最后一次错误', async () => {
    const a = vi.fn(async () => { throw new Error('a'); });
    const b = vi.fn(async () => { throw new Error('b'); });
    const fm = new FallbackManager([{ run: a }, { run: b }]);
    await expect(fm.execute()).rejects.toThrow('b');
  });

  it('主模型成功直接返回且不调用备用', async () => {
    const a = vi.fn(async () => 'first');
    const backup = vi.fn(async () => 'backup');
    const fm = new FallbackManager([{ run: a }, { run: backup }]);
    expect(await fm.execute()).toBe('first');
    expect(backup).not.toHaveBeenCalled();
  });

  it('空列表抛出可用错误', async () => {
    const fm = new FallbackManager([]);
    await expect(fm.execute()).rejects.toThrow();
  });
});