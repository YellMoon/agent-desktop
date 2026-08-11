import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  readFileTool,
  writeFileTool,
  listFilesTool,
  editFileTool,
  runCommandTool
} from './file';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 't-')); });

describe('readFileTool', () => {
  it('读取文件内容', async () => {
    const p = join(dir, 'a.txt');
    writeFileSync(p, 'hello');
    const r = await readFileTool().run({ path: p });
    expect(r.ok).toBe(true);
    expect(r.output).toContain('hello');
  });

  it('文件不存在返回错误', async () => {
    const r = await readFileTool().run({ path: join(dir, 'no.txt') });
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });
});

describe('writeFileTool', () => {
  it('写入并覆盖内容', async () => {
    const p = join(dir, 'w.txt');
    const r = await writeFileTool().run({ path: p, content: 'hi' });
    expect(r.ok).toBe(true);
    expect(readFileSync(p, 'utf-8')).toBe('hi');
  });

  it('写到不存在嵌套目录时自动创建目录', async () => {
    const p = join(dir, 'deep', 'nested', 'dir', 'w.txt');
    const r = await writeFileTool().run({ path: p, content: 'nested' });
    expect(r.ok).toBe(true);
    expect(readFileSync(p, 'utf-8')).toBe('nested');
  });

  it('写入再读取内容完全一致', async () => {
    const p = join(dir, 'round.txt');
    await writeFileTool().run({ path: p, content: 'exact-content' });
    const r = await readFileTool().run({ path: p });
    expect(r.ok).toBe(true);
    expect(r.output).toBe('exact-content');
  });
});

describe('listFilesTool', () => {
  it('列出目录，目录带尾部斜杠', async () => {
    writeFileSync(join(dir, 'x.log'), '');
    mkdirSync(join(dir, 'sub'), { recursive: true });
    const r = await listFilesTool().run({ path: dir });
    expect(r.ok).toBe(true);
    expect(r.output).toContain('x.log');
    expect(r.output).toContain('sub/');
  });
});

describe('editFileTool', () => {
  it('仅替换第一处匹配并返回成功', async () => {
    const p = join(dir, 'e.txt');
    writeFileSync(p, 'a b a c');
    const r = await editFileTool().run({ path: p, find: 'a', replace: 'X' });
    expect(r.ok).toBe(true);
    expect(readFileSync(p, 'utf-8')).toBe('X b a c');
  });

  it('未找到替换串返回错误', async () => {
    const p = join(dir, 'e.txt');
    writeFileSync(p, 'abc');
    const r = await editFileTool().run({ path: p, find: 'zzz', replace: 'x' });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('replace string not found');
  });
});

describe('runCommandTool', () => {
  it('执行命令并返回输出', async () => {
    const r = await runCommandTool().run({ command: `node -e "console.log('hi')"` });
    expect(r.ok).toBe(true);
    expect(r.output).toContain('hi');
  });
});