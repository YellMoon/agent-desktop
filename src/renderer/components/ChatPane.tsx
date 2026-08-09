import { useState } from 'react';
import MessageBubble from './MessageBubble';

interface ChatMessageView {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  text: string;
}

interface ChatPaneProps {
  messages: ChatMessageView[];
  onSend: (text: string) => void;
}

export default function ChatPane({ messages, onSend }: ChatPaneProps) {
  const [input, setInput] = useState('');
  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((m) => (
          <MessageBubble key={m.id} role={m.role} text={m.text} />
        ))}
      </div>
      <div className="border-t border-slate-200 dark:border-slate-700 p-3 flex gap-2">
        <input
          className="flex-1 rounded border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm dark:bg-slate-800 dark:text-slate-100"
          placeholder="输入消息..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (input.trim()) {
                onSend(input.trim());
                setInput('');
              }
            }
          }}
        />
        <button
          className="rounded bg-blue-600 px-4 text-white text-sm hover:bg-blue-700"
          onClick={() => {
            if (input.trim()) {
              onSend(input.trim());
              setInput('');
            }
          }}
        >
          发送
        </button>
      </div>
    </div>
  );
}