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
  connectMcp: () => ipcRenderer.invoke('mcp:connect')
});