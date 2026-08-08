import { describe, it, expect, beforeEach, vi } from 'vitest';
import { join } from 'path';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { ProtocolType } from '../protocol/types';
import { ConfigStore } from './store';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cfg-'));
});

describe('ConfigStore', () => {
  it('保存并读取配置', () => {
    const store = new ConfigStore(join(dir, 'config.json'));
    store.set('models', [{ id: 'm1', label: 'M', provider: 'deepseek', protocol: ProtocolType.OpenAI, baseUrl: 'http://x', model: 'deepseek-chat', contextWindow: 64000, backupModelIds: [], enabled: true }]);
    const store2 = new ConfigStore(join(dir, 'config.json'));
    const models = store2.get('models') as any[];
    expect(models[0].model).toBe('deepseek-chat');
  });

  it('文件不存在时返回默认值', () => {
    const store = new ConfigStore(join(dir, 'nope.json'));
    expect(store.get('permissions')).toEqual({ dangerModeEnabled: false });
  });

  it('配置文件损坏时回退到默认值且不抛出异常', () => {
    const onError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const filePath = join(dir, 'config.json');
    writeFileSync(filePath, '{ not json', 'utf-8');
    expect(() => new ConfigStore(filePath)).not.toThrow();
    expect(new ConfigStore(filePath).get('theme')).toBe('dark');
    onError.mockRestore();
  });

  it('get/all 返回副本，不泄露内部引用', () => {
    const store = new ConfigStore(join(dir, 'config.json'));
    (store.get('models') as any[]).push({ id: 'x' });
    expect(store.get('models')).toHaveLength(0);
    const all = store.all();
    all.theme = 'light';
    expect(store.get('theme')).toBe('dark');
  });
});
