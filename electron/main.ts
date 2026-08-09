import { app, BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import { join } from 'path';
import { createAgentPipeline, bindMcpTools } from '../src/main/bootstrap';
import { ConfigStore } from '../src/config/store';
import type { AppConfig } from '../src/config/store';
import { McpClientManager } from '../src/mcp/client';

let mainWindow: BrowserWindow | null = null;
let pipeline: ReturnType<typeof createAgentPipeline> | null = null;
let configStore: ConfigStore | null = null;
let mcp: McpClientManager | null = null;
let mcpBound = false;

function setup() {
  const cfgPath = join(app.getPath('userData'), 'config.json');
  configStore = new ConfigStore(cfgPath);
  const cfg = configStore.all();
  // SessionStore appends "sessions" internally — pass userData ROOT, not a pre-appended subdir.
  pipeline = createAgentPipeline(cfg, { sessionsRoot: app.getPath('userData') });

  mcp = new McpClientManager();

  ipcMain.handle('config:get', () => configStore!.all());
  ipcMain.handle('config:set', (_e, key: string, value: unknown) => {
    configStore!.set(key as keyof AppConfig, value as never);
    return true;
  });
  ipcMain.handle('permission:toggle', (_e, enabled: boolean) => {
    pipeline!.permission.setDangerMode(enabled);
    return pipeline!.permission.getDangerMode();
  });
  ipcMain.handle('permission:audit', () => pipeline!.permission.getAuditLog());
  ipcMain.handle('models:list', () => pipeline!.getModelConfigs());
  ipcMain.handle('sessions:list', () => pipeline!.sessionStore.listSessions());
  ipcMain.handle('sessions:create', (_e, title?: string) => pipeline!.sessionStore.createSession({ title }));
  ipcMain.handle('chat:send', async (_e, text: string, sessionId?: string) => {
    if (!pipeline) throw new Error('pipeline not ready');
    return pipeline.chat(text, sessionId);
  });
  ipcMain.handle('mcp:connect', async () => {
    if (!mcp) throw new Error('mcp not ready');
    await mcp.connectAll();
    if (!mcpBound) {
      bindMcpTools(mcp, pipeline!.registry);
      mcpBound = true;
    }
    return mcp.listServers().map((s) => ({ name: s.name, connected: mcp!.getConnectionState(s.name) }));
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  setup();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('before-quit', async () => {
  if (mcp) await mcp.disconnectAll();
});