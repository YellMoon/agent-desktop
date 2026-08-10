import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('agentDesktop', {
  ping: () => 'pong',
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (key: string, value: unknown) => ipcRenderer.invoke('config:set', key, value),
  togglePermission: (enabled: boolean) => ipcRenderer.invoke('permission:toggle', enabled),
  listModels: () => ipcRenderer.invoke('models:list'),
  listSessions: () => ipcRenderer.invoke('sessions:list'),
  createSession: (title?: string) => ipcRenderer.invoke('sessions:create', title),
  sendChat: (text: string, sessionId?: string) => ipcRenderer.invoke('chat:send', text, sessionId),
  connectMcp: () => ipcRenderer.invoke('mcp:connect'),
  connectGateway: () => ipcRenderer.invoke('gateway:connect'),
  getGatewayStatus: () => ipcRenderer.invoke('gateway:status'),
  disconnectGateway: () => ipcRenderer.invoke('gateway:disconnect'),
  onAgentEvent: (cb: (e: unknown) => void) => {
    const listener = (_e: unknown, ev: unknown) => cb(ev);
    ipcRenderer.on('agent:event', listener);
    return () => ipcRenderer.removeListener('agent:event', listener);
  }
});