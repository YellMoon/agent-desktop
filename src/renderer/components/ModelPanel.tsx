export interface ModelConfigView {
  id: string;
  label: string;
  provider: string;
  enabled: boolean;
}

interface ModelPanelProps {
  configs: ModelConfigView[];
  currentId?: string;
  onSelect: (id: string) => void;
}

export default function ModelPanel({ configs, currentId, onSelect }: ModelPanelProps) {
  return (
    <div className="p-4">
      <h3 className="mb-2 font-semibold text-sm text-slate-600 dark:text-slate-300">模型</h3>
      <ul className="space-y-1">
        {configs.map((c) => (
          <li key={c.id}>
            <button
              className={`w-full text-left rounded px-2 py-1.5 text-sm ${
                c.id === currentId
                  ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-200'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              disabled={!c.enabled}
              onClick={() => onSelect(c.id)}
            >
              {c.label} <span className="text-xs text-slate-400">({c.provider})</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}