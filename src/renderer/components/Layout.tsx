import { useState } from 'react';
import Sidebar from './Sidebar';
import StatusBar from './StatusBar';

interface LayoutProps {
  currentModel: string;
  dangerMode: boolean;
}

export default function Layout({ currentModel, dangerMode }: LayoutProps) {
  const [conversations] = useState([]);
  const [tokenUsed] = useState(0);
  return (
    <div className="flex h-screen flex-col">
      <div className="flex flex-1 overflow-hidden">
        <Sidebar conversations={conversations} onSelect={() => {}} onNew={() => {}} />
        <main className="flex-1 flex flex-col">
          <div className="flex-1 p-4">对话框</div>
        </main>
        <aside className="w-64 border-l border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 p-4">模型</aside>
      </div>
      <StatusBar currentModel={currentModel} dangerMode={dangerMode} tokenUsed={tokenUsed} />
    </div>
  );
}