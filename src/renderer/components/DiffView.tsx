import type { DiffEdit } from '../../tools/diff';

interface DiffViewProps {
  edits: DiffEdit[];
}

export default function DiffView({ edits }: DiffViewProps) {
  return (
    <div>
      {edits.map((e, i) => {
        const prefix = e.type === 'add' ? '+' : e.type === 'remove' ? '-' : ' ';
        const bg =
          e.type === 'add'
            ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100'
            : e.type === 'remove'
              ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100'
              : 'text-slate-500 dark:text-slate-400';
        return (
          <div key={i} className={`whitespace-pre-wrap px-2 py-0.5 font-mono text-xs ${bg}`}>
            {prefix}
            {e.text}
          </div>
        );
      })}
    </div>
  );
}