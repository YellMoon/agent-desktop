import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ModelPanel, { type ModelConfigView } from './ModelPanel';

describe('ModelPanel', () => {
  const configs: ModelConfigView[] = [
    { id: 'm1', label: 'DeepSeek V3', provider: 'deepseek', enabled: true },
    { id: 'm2', label: 'Kimi', provider: 'moonshot', enabled: false }
  ];

  it('展示模型列表并可切换', () => {
    const onSelect = vi.fn();
    render(<ModelPanel configs={configs} currentId="m1" onSelect={onSelect} />);
    expect(screen.getByText('DeepSeek V3')).toBeInTheDocument();
    expect(screen.getByText('Kimi')).toBeInTheDocument();
    fireEvent.click(screen.getByText('DeepSeek V3'));
    expect(onSelect).toHaveBeenCalledWith('m1');
  });

  it('禁用模型不可点击', () => {
    const onSelect = vi.fn();
    render(<ModelPanel configs={configs} currentId="m1" onSelect={onSelect} />);
    const disabledBtn = screen.getByText('Kimi').closest('button');
    expect(disabledBtn).toHaveAttribute('disabled');
    fireEvent.click(screen.getByText('Kimi'));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('当前模型高亮', () => {
    const onSelect = vi.fn();
    render(<ModelPanel configs={configs} currentId="m1" onSelect={onSelect} />);
    const btn = screen.getByText('DeepSeek V3').closest('button');
    expect(btn?.className).toContain('bg-blue');
  });

  it('空列表渲染不崩溃', () => {
    const onSelect = vi.fn();
    render(<ModelPanel configs={[]} currentId="m1" onSelect={onSelect} />);
    expect(screen.queryByRole('list')).toBeEmptyDOMElement();
  });
});