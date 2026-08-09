import type { ReactNode } from 'react';

export interface TreeNode {
  name: string;
  type: 'file' | 'dir';
  children?: TreeNode[];
}

interface FileTreePaneProps {
  nodes: TreeNode[];
  onSelect: (path: string) => void;
}

function renderNode(node: TreeNode, prefix: string, onSelect: (path: string) => void): ReactNode {
  const path = prefix ? `${prefix}/${node.name}` : node.name;
  if (node.type === 'dir') {
    return (
      <div key={path}>
        <div className="px-1 py-0.5 text-sm text-amber-600 dark:text-amber-400">{node.name}/</div>
        {node.children?.map((child) => (
          <div key={child.name} className="ml-3">
            {renderNode(child, path, onSelect)}
          </div>
        ))}
      </div>
    );
  }
  return (
    <button
      key={path}
      onClick={() => onSelect(path)}
      className="w-full px-1 py-0.5 text-left text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      {node.name}
    </button>
  );
}

export default function FileTreePane({ nodes, onSelect }: FileTreePaneProps) {
  return (
    <div className="overflow-y-auto font-mono text-xs">
      {nodes.map((n) => renderNode(n, '', onSelect))}
    </div>
  );
}