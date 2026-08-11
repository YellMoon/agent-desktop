import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ChatPane from './ChatPane';

describe('ChatPane', () => {
  it('发送消息触发 onSend', () => {
    const onSend = vi.fn();
    render(<ChatPane messages={[]} onSend={onSend} />);
    fireEvent.change(screen.getByPlaceholderText('输入消息...'), { target: { value: '你好' } });
    fireEvent.click(screen.getByText('发送'));
    expect(onSend).toHaveBeenCalledWith('你好');
  });

  it('Enter 键发送并清空输入框', () => {
    const onSend = vi.fn();
    render(<ChatPane messages={[]} onSend={onSend} />);
    const input = screen.getByPlaceholderText('输入消息...');
    fireEvent.change(input, { target: { value: '你好' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });
    expect(onSend).toHaveBeenCalledWith('你好');
    expect(input).toHaveProperty('value', '');
  });

  it('Shift+Enter 不发送且保留输入', () => {
    const onSend = vi.fn();
    render(<ChatPane messages={[]} onSend={onSend} />);
    const input = screen.getByPlaceholderText('输入消息...');
    fireEvent.change(input, { target: { value: '你好' } });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveProperty('value', '你好');
  });

  it('空白输入不发送', () => {
    const onSend = vi.fn();
    render(<ChatPane messages={[]} onSend={onSend} />);
    const input = screen.getByPlaceholderText('输入消息...');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(screen.getByText('发送'));
    expect(onSend).not.toHaveBeenCalled();
  });

  it('渲染消息列表', () => {
    const onSend = vi.fn();
    render(
      <ChatPane
        messages={[
          { id: '1', role: 'user', text: '你好' },
          { id: '2', role: 'assistant', text: '很高兴见到你' }
        ]}
        onSend={onSend}
      />
    );
    expect(screen.getByText('你好')).toBeTruthy();
    expect(screen.getByText('很高兴见到你')).toBeTruthy();
  });

  it('渲染 tool 角色消息', () => {
    const onSend = vi.fn();
    render(<ChatPane messages={[{ id: '1', role: 'tool', text: '工具结果' }]} onSend={onSend} />);
    expect(screen.getByText('工具结果')).toBeTruthy();
  });
});