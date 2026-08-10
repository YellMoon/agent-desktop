import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { ModelConfig } from '../protocol/types';

export interface GatewayConfig {
  enabled: boolean;
  serverUrl: string;
  deviceId: string;
  secret: string;
}

export interface AppConfig {
  models: ModelConfig[];
  permissions: { dangerModeEnabled: boolean };
  compactionRatio: number;
  theme: 'light' | 'dark';
  gateway: GatewayConfig;
}

const DEFAULTS: AppConfig = {
  models: [],
  permissions: { dangerModeEnabled: false },
  compactionRatio: 0.7,
  theme: 'dark',
  gateway: { enabled: false, serverUrl: '', deviceId: '', secret: '' }
};

export class ConfigStore {
  private data: AppConfig;

  constructor(private filePath: string) {
    if (existsSync(filePath)) {
      let loaded: Partial<AppConfig> = {};
      let corrupted = false;
      try {
        loaded = JSON.parse(readFileSync(filePath, 'utf-8'));
      } catch {
        corrupted = true;
        console.error(`[config] ${filePath} 已损坏，重置为默认配置`);
      }
      this.data = { ...structuredClone(DEFAULTS), ...loaded };
      const perms = this.data.permissions ?? {};
      this.data.permissions = { ...perms, dangerModeEnabled: perms.dangerModeEnabled ?? false };
      const gw = (this.data.gateway ?? {}) as Partial<GatewayConfig>;
      this.data.gateway = { enabled: false, serverUrl: '', deviceId: '', secret: '', ...gw };
      if (corrupted) {
        this.save();
      }
    } else {
      this.data = structuredClone(DEFAULTS);
      this.save();
    }
  }

  get<T extends keyof AppConfig>(key: T): AppConfig[T] {
    return structuredClone(this.data[key]);
  }

  set<T extends keyof AppConfig>(key: T, value: AppConfig[T]): void {
    this.data[key] = value;
    this.save();
  }

  all(): AppConfig {
    return structuredClone(this.data);
  }

  private save(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
  }
}
