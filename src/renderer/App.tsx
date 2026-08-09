import { useEffect, useState } from 'react';
import Layout from './components/Layout';
import { getBridge } from './lib/agentDesktop';

export default function App() {
  const [currentModel, setCurrentModel] = useState('未连接');
  const [dangerMode, setDangerMode] = useState(false);

  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    bridge.getConfig().then((cfg) => {
      const first = cfg.models?.[0];
      setCurrentModel(first?.label ?? '未连接');
      setDangerMode(!!cfg.permissions?.dangerModeEnabled);
    });
  }, []);

  return <Layout currentModel={currentModel} dangerMode={dangerMode} />;
}