import { describe, it, expect } from 'vitest';
import { listProviderPresets, parsePresets } from './presets';

describe('provider presets', () => {
  it('内建国产模型 provider', () => {
    const names = listProviderPresets().map((p) => p.id);
    expect(names).toContain('deepseek');
    expect(names).toContain('qwen');
    expect(names).toContain('kimi');
    expect(names).toContain('glm');
    expect(names).toContain('doubao');
    expect(names).toContain('openai');
    expect(names).toContain('anthropic');
    expect(names).toContain('gemini');
    expect(names).toContain('ollama');
    expect(names).toContain('vllm');
  });

  it('解析 provider 的模型列表', () => {
    const ms = parsePresets('deepseek');
    expect(ms.length).toBeGreaterThan(0);
    expect(ms[0]).toHaveProperty('model');
    expect(ms[0]).toHaveProperty('protocol');
    expect(ms[0]).toHaveProperty('baseUrl');
    expect(ms[0]).toHaveProperty('contextWindow');
    expect(ms[0]).toHaveProperty('backupModelIds');
    expect(ms[0]).toHaveProperty('enabled');
  });
});