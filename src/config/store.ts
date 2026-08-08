import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { ModelConfig } from '../protocol/types';

export interface AppConfig {
  models: ModelConfig[];
  permissions: { dangerModeEnabled: boolean };
  compactionRatio: number;
  theme: 'light' | 'dark';
}

const DEFAULTS: AppConfig = {
  models: [],
  permissions: { dangerModeEnabled: false },
  compactionRatio: 0.7,
  theme: 'dark'
};

export class ConfigStore {
  private data: AppConfig;

  constructor(private filePath: string) {
    if (existsSync(filePath)) {
      this.data = { ...DEFAULTS, ...JSON.parse(readFileSync(filePath, 'utf-8')) };
    } else {
      this.data = { ...DEFAULTS };
      this.save();
    }
  }

  get<T extends keyof AppConfig>(key: T): AppConfig[T] {
    return this.data[key];
  }

  set<T extends keyof AppConfig>(key: T, value: AppConfig[T]): void {
    this.data[key] = value;
    this.save();
  }

  all(): AppConfig {
    return this.data;
  }

  private save(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
  }
}