import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('agentDesktop', {
  ping: () => 'pong'
});