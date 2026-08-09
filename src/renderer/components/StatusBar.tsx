interface StatusBarProps {
  currentModel: string;
  dangerMode: boolean;
  tokenUsed: number;
}

export default function StatusBar({ currentModel, dangerMode, tokenUsed }: StatusBarProps) {
  return (
    <footer className="flex items-center gap-4 border-t border-slate-200 dark:border-slate-700 px-4 py-1.5 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900">
      <span>模型: {currentModel}</span>
      <span>Token: {tokenUsed}</span>
      <span className={dangerMode ? 'text-red-500 font-semibold' : 'text-slate-500'}>
        危险操作: {dangerMode ? '开启' : '关闭'}
      </span>
    </footer>
  );
}