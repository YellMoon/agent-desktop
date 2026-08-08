import type { AgentTool, ToolResult } from './types';

interface BrowserLike {
  newPage(): Promise<PageLike>;
  close(): Promise<void>;
}

interface PageLike {
  goto(url: string, opts?: { timeout?: number }): Promise<unknown>;
  title(): Promise<string>;
  content(): Promise<string>;
  evaluate<T = unknown>(fn: unknown): Promise<T>;
  close(): Promise<void>;
}

let browserInstance: BrowserLike | null = null;
let pageInstance: PageLike | null = null;

export function browserOpenTool(): AgentTool {
  return {
    name: 'browser_open',
    description: '打开浏览器并导航到指定 URL（Playwright）',
    parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    async run(input: Record<string, unknown>) {
      const { chromium } = await import('playwright');
      const url = String(input.url);
      if (!browserInstance) {
        // Chromium's Browser is a structural superset of BrowserLike; the cast
        // stays local to run() so module import never appears in tests.
        browserInstance = (await chromium.launch({ headless: true })) as unknown as BrowserLike;
      }
      if (!pageInstance) {
        pageInstance = await browserInstance.newPage();
      }
      await pageInstance.goto(url, { timeout: 30000 });
      const title = await pageInstance.title();
      const content = (await pageInstance.content()).slice(0, 10000);
      return { ok: true, output: `页面标题: ${title}\n${content}` };
    }
  };
}

export function browserQueryTool(): AgentTool {
  return {
    name: 'browser_query',
    description: '在当前页面执行 JS 并返回结果',
    parameters: { type: 'object', properties: { js: { type: 'string' } }, required: ['js'] },
    async run(input: Record<string, unknown>): Promise<ToolResult> {
      if (!pageInstance) return { ok: false, output: '', error: 'browser not opened' };
      const result = await pageInstance.evaluate(String(input.js));
      return { ok: true, output: String(result) };
    }
  };
}

export function browserCloseTool(): AgentTool {
  return {
    name: 'browser_close',
    description: '关闭浏览器',
    parameters: { type: 'object', properties: {} },
    async run() {
      if (browserInstance) {
        await browserInstance.close();
        browserInstance = null;
        pageInstance = null;
      }
      return { ok: true, output: 'browser closed' };
    }
  };
}