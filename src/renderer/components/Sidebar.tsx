interface SidebarProps {
  conversations: Array<{ id: string; title: string }>;
  currentId?: string;
  onSelect: (id: string) => void;
  onNew: () => void;
}

export default function Sidebar({ conversations, currentId, onSelect, onNew }: SidebarProps) {
  return (
    <aside className="w-56 border-r border-slate-200 dark:border-slate-700 flex flex-col bg-slate-50 dark:bg-slate-900">
      <div className="p-3 font-semibold text-slate-700 dark:text-slate-200">会话</div>
      <button onClick={onNew} className="mx-3 mb-2 rounded bg-blue-600 px-3 py-1 text-white text-sm hover:bg-blue-700">
        + 新建
      </button>
      <ul className="flex-1 overflow-y-auto">
        {conversations.map((c) => (
          <li key={c.id}>
            <button
              onClick={() => onSelect(c.id)}
              className={`w-full px-3 py-2 text-left text-sm truncate ${
                c.id === currentId ? 'bg-blue-100 dark:bg-blue-900' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {c.title}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}