import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, appendFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { SessionStore } from './store';
import { MessageRole, createToolResultContent } from '../core/types';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'sess-')); });

describe('SessionStore', () => {
  it('创建会话并保存消息到 jsonl', () => {
    const store = new SessionStore(dir);
    const id = store.createSession({ title: '测试会话' });
    store.append(id, { role: MessageRole.User, content: [{ type: 'text', text: 'hi' }] });
    const files = readdirSync(join(dir, 'sessions')).filter((f) => f.endsWith('.jsonl'));
    expect(files).toHaveLength(1);
    const lines = readFileSync(join(dir, 'sessions', `${id}.jsonl`), 'utf-8').trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]).role).toBe('user');
  });

  it('列出会话', () => {
    const store = new SessionStore(dir);
    store.createSession({ title: 'A' });
    store.createSession({ title: 'B' });
    expect(store.listSessions().length).toBe(2);
  });

  it('对不存在的会话 append 抛出错误', () => {
    const store = new SessionStore(dir);
    expect(() =>
      store.append('no-such-id', { role: MessageRole.User, content: [{ type: 'text', text: 'x' }] })
    ).toThrow(/session not found/);
    expect(readdirSync(join(dir, 'sessions'))).toHaveLength(0);
  });

  it('append 更新会话 updatedAt', () => {
    const store = new SessionStore(dir);
    const id = store.createSession({ title: 'A', createdAt: 1000 });
    store.append(id, { role: MessageRole.User, content: [{ type: 'text', text: 'x' }] });
    const listed = store.listSessions();
    expect(listed[0].id).toBe(id);
    expect(listed[0].createdAt).toBe(1000);
    expect(listed[0].updatedAt).toBeGreaterThanOrEqual(1000);
  });

  it('loadMessages 按顺序返回消息并保留 tool_result 内容', () => {
    const store = new SessionStore(dir);
    const id = store.createSession({ title: 'A' });
    store.append(id, { role: MessageRole.User, content: [{ type: 'text', text: 'first' }] });
    store.append(id, {
      role: MessageRole.Tool,
      content: [createToolResultContent('call-1', 'result-内容')]
    });
    const messages = store.loadMessages(id);
    expect(messages).toHaveLength(2);
    expect(messages[0].content[0]).toMatchObject({ type: 'text', text: 'first' });
    expect(messages[1].content[0]).toEqual({
      type: 'tool_result',
      callId: 'call-1',
      content: 'result-内容'
    });
  });

  it('loadMessages 跳过损坏的 json 行', () => {
    const store = new SessionStore(dir);
    const id = store.createSession({ title: 'A' });
    store.append(id, { role: MessageRole.User, content: [{ type: 'text', text: 'good' }] });
    appendFileSync(join(dir, 'sessions', `${id}.jsonl`), '{"role": "user", "content": [\n', 'utf-8');
    const messages = store.loadMessages(id);
    expect(messages).toHaveLength(1);
    expect(messages[0].content[0]).toMatchObject({ type: 'text', text: 'good' });
  });

  it('listSessions 跳过损坏的 meta.json', () => {
    const store = new SessionStore(dir);
    store.createSession({ title: 'A' });
    writeFileSync(join(dir, 'sessions', 'broken.meta.json'), '{ not json', 'utf-8');
    const listed = store.listSessions();
    expect(listed).toHaveLength(1);
    expect(listed[0].title).toBe('A');
  });

  it('loadMessages 对不存在的会话返回空数组', () => {
    const store = new SessionStore(dir);
    expect(store.loadMessages('no-such')).toEqual([]);
  });
});