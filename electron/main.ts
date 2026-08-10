import { app, BrowserWindow, ipcMain } from 'electron';
import * as path from 'path';
import { join } from 'path';
import { createAgentPipeline, bindMcpTools } from '../src/main/bootstrap';
import { ConfigStore } from '../src/config/store';
import type { AppConfig } from '../src/config/store';
import { McpClientManager } from '../src/mcp/client';
import { EventBus } from '../src/main/bus';
import { GatewayClient } from '../src/gateway/client';

let mainWindow: BrowserWindow | null = null;
let pipeline: ReturnType<typeof createAgentPipeline> | null = null;
let configStore: ConfigStore | null = null;
let mcp: McpClientManager | null = null;
let mcpBound = false;
let bus: EventBus | null = null;
let gateway: GatewayClient | null = null;

function setup() {
  const cfgPath = join(app.getPath('userData'), 'config.json');
  configStore = new ConfigStore(cfgPath);
  const cfg = configStore.all();
  // SessionStore appends "sessions" internally — pass userData ROOT, not a pre-appended subdir.
  pipeline = createAgentPipeline(cfg, { sessionsRoot: app.getPath('userData') });

  bus = new EventBus();
  bus.subscribe('ui', (e) => mainWindow?.webContents.send('agent:event', e));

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
    return pipeline.chat(text, sessionId, (ev) => bus!.publish({ ...ev, requestId: 'local' }));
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

  ipcMain.handle('gateway:connect', async () => {
    if (!pipeline || !bus) throw new Error('not ready');
    const gw = configStore!.get('gateway');
    if (!gw.enabled || !gw.serverUrl || !gw.deviceId || !gw.secret) {
      return { ok: false, error: 'gateway 未配置' };
    }
    gateway?.disconnect();
    gateway = new GatewayClient({
      getDialToken: async () => {
        const res = await fetch(`${httpify(gw.serverUrl)}/api/device/dial`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ deviceId: gw.deviceId, secret: gw.secret })
        });
        const js = (await res.json()) as { dialToken?: string };
        return js.dialToken ?? '';
      }
    });
    gateway.onStatusChange((status) => bus!.publish({ event: 'status', requestId: '', data: { state: status } }));
    await gateway.connect(gw.serverUrl, gw.deviceId);
    return { ok: true, status: gateway.getStatus() };
  });

  ipcMain.handle('gateway:status', () => gateway?.getStatus() ?? 'offline');

  ipcMain.handle('gateway:disconnect', () => {
    gateway?.disconnect();
    gateway = null;
    return true;
  });
}

function httpify(wsUrl: string): string {
  return wsUrl.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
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
  gateway?.disconnect();
  if (mcp) await mcp.disconnectAll();
});