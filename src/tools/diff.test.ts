import { describe, it, expect } from 'vitest';
import { diffLines, formatDiff } from './diff';

describe('diffLines', () => {
  it('相同内容无变更', () => {
    const edits = diffLines('a\nb\nc\n', 'a\nb\nc\n');
    expect(edits.filter((e) => e.type !== 'equal').length).toBe(0);
  });

  it('检测插入与删除', () => {
    const edits = diffLines('a\nc\n', 'a\nb\nc\n');
    expect(edits.some((e) => e.type === 'add' && e.text === 'b')).toBe(true);
  });

  it('检测移除保持顺序', () => {
    const edits = diffLines('a\nb\nc\n', 'a\nc\n');
    expect(edits.some((e) => e.type === 'remove' && e.text === 'b')).toBe(true);
    const adds = edits.filter((e) => e.type === 'add');
    expect(adds.length).toBe(0);
  });

  it('多编辑整体一致性', () => {
    const oldText = 'x\na\nb\ny\n';
    const newText = 'x\nc\ny\n';
    const edits = diffLines(oldText, newText);
    expect(edits.some((e) => e.type === 'remove' && e.text === 'a')).toBe(true);
    expect(edits.some((e) => e.type === 'remove' && e.text === 'b')).toBe(true);
    expect(edits.some((e) => e.type === 'add' && e.text === 'c')).toBe(true);
    const equalConcatenation = edits
      .filter((e) => e.type === 'equal')
      .map((e) => e.text)
      .join('\n');
    expect(equalConcatenation).toBe('x\ny\n');
  });
});

describe('formatDiff', () => {
  it('格式化输出带 +/- 前缀', () => {
    const out = formatDiff('a\nb\n', 'a\nc\n');
    expect(out).toContain('-b');
    expect(out).toContain('+c');
  });
});

describe('diffLines 往返一致性', () => {
  type pair = [string, string];
  const normalize = (s: string) => (s === '' ? [] : s.split(/\r?\n/));

  const cases: pair[] = [
    ['a\nb\nc\n', 'a\nb\nc\n'],
    ['a\nc\n', 'a\nb\nc\n'],
    ['a\nb\nc\n', 'a\nc\n'],
    ['a\nb\n', 'a\nb\n'],
    ['a\nb\na\n', 'a\nb\na\nb\n'],
    ['a\r\nb\r\n', 'a\r\nb\r\nc\r\n'],
    ['a\nb', 'a\nb\nc'],
    ['a\nb', 'a\nb\n'],
    ['', 'x\ny\n'],
    ['x\ny\n', ''],
    ['', ''],
  ];

  it.each(cases)('旧内容 %j 到新内容 %j 保持往返', (oldText, newText) => {
    const edits = diffLines(oldText, newText);
    const oldLines = normalize(oldText);
    const newLines = normalize(newText);

    expect(edits.filter((e) => e.type !== 'add').map((e) => e.text)).toEqual(oldLines);
    expect(edits.filter((e) => e.type !== 'remove').map((e) => e.text)).toEqual(newLines);
  });
});