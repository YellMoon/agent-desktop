import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import DiffView from './DiffView';
import { diffLines } from '../../tools/diff';

describe('DiffView', () => {
  it('渲染差异行，删除行带 - 前缀、新增行带 + 前缀', () => {
    const edits = diffLines('a\nb\n', 'a\nc\n');
    render(<DiffView edits={edits} />);
    expect(screen.getByText('-b')).toBeTruthy();
    expect(screen.getByText('+c')).toBeTruthy();
  });

  it('空 edits 渲染空容器', () => {
    const { container } = render(<DiffView edits={[]} />);
    expect(container.textContent).toBe('');
  });
});