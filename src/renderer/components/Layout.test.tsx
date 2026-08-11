import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Layout from './Layout';
import Sidebar from './Sidebar';
import StatusBar from './StatusBar';

describe('Layout', () => {
  it('渲染三栏结构', () => {
    render(<Layout currentModel="deepseek-chat" dangerMode={false} />);
    expect(screen.getByText('会话')).toBeInTheDocument();
    expect(screen.getByText('模型')).toBeInTheDocument();
    expect(screen.getByText('对话框')).toBeInTheDocument();
  });

  it('渲染状态栏显示模型名', () => {
    render(<Layout currentModel="gpt-4o" dangerMode={false} />);
    expect(screen.getByText('模型: gpt-4o')).toBeInTheDocument();
  });

  it('dangerMode 开启时状态栏显示 开启', () => {
    render(<Layout currentModel="deepseek-chat" dangerMode={true} />);
    expect(screen.getByText('危险操作: 开启')).toBeInTheDocument();
  });
});

describe('Sidebar', () => {
  it('点击会话触发 onSelect', () => {
    const onSelect = vi.fn();
    const conversations = [
      { id: 'c1', title: '对话一' },
      { id: 'c2', title: '对话二' },
    ];
    render(<Sidebar conversations={conversations} onSelect={onSelect} onNew={() => {}} />);
    fireEvent.click(screen.getByText('对话二'));
    expect(onSelect).toHaveBeenCalledWith('c2');
  });
});

describe('StatusBar', () => {
  it('渲染模型、token 与危险操作状态', () => {
    render(<StatusBar currentModel="gpt-4o" dangerMode={true} tokenUsed={123} />);
    expect(screen.getByText('模型: gpt-4o')).toBeInTheDocument();
    expect(screen.getByText('Token: 123')).toBeInTheDocument();
    expect(screen.getByText('危险操作: 开启')).toBeInTheDocument();
  });
});