import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import FileTreePane, { type TreeNode } from './FileTreePane';

const nodes: TreeNode[] = [
  {
    name: 'src',
    type: 'dir',
    children: [{ name: 'index.ts', type: 'file' }],
  },
  { name: 'README.md', type: 'file' },
];

describe('FileTreePane', () => {
  it('渲染目录与文件，目录名带斜杠', () => {
    render(<FileTreePane nodes={nodes} onSelect={() => {}} />);
    expect(screen.getByText('src/')).toBeTruthy();
    expect(screen.getByText('README.md')).toBeTruthy();
  });

  it('点击嵌套文件触发 onSelect 并拼接路径', () => {
    const onSelect = vi.fn();
    render(<FileTreePane nodes={nodes} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('index.ts'));
    expect(onSelect).toHaveBeenCalledWith('src/index.ts');
  });

  it('点击根目录文件触发 onSelect 返回文件名', () => {
    const onSelect = vi.fn();
    render(<FileTreePane nodes={nodes} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('README.md'));
    expect(onSelect).toHaveBeenCalledWith('README.md');
  });
});