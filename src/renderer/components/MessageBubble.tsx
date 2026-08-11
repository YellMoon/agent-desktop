interface MessageBubbleProps {
  role: 'user' | 'assistant' | 'tool';
  text: string;
}

export default function MessageBubble({ role, text }: MessageBubbleProps) {
  const align = role === 'user' ? 'justify-end' : 'justify-start';
  const bg =
    role === 'user'
      ? 'bg-blue-600 text-white'
      : role === 'assistant'
        ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-slate-100'
        : 'bg-amber-100 dark:bg-amber-900 text-amber-900 dark:text-amber-100';
  return (
    <div className={`flex ${align}`}>
      <div className={`max-w-[75%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${bg}`}>{text}</div>
    </div>
  );
}