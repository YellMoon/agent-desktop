import { describe, it, expect } from 'vitest';
import { browserOpenTool, browserQueryTool, browserCloseTool } from './browser';

describe('browserOpenTool', () => {
  it('返回带正确 name 的工具', () => {
    const t = browserOpenTool();
    expect(t.name).toBe('browser_open');
    expect(t.parameters.properties).toHaveProperty('url');
  });
});

describe('browserQueryTool', () => {
  it('返回带正确 name 的工具', () => {
    const t = browserQueryTool();
    expect(t.name).toBe('browser_query');
    expect(t.parameters.properties).toHaveProperty('js');
  });

  it('未打开浏览器时返回错误', async () => {
    const r = await browserQueryTool().run({ js: '1' });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('browser not opened');
  });
});

describe('browserCloseTool', () => {
  it('返回带正确 name 的工具', () => {
    const t = browserCloseTool();
    expect(t.name).toBe('browser_close');
  });
});