import { mkdirSync, writeFileSync, appendFileSync, readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { AgentMessage } from '../core/types';

export interface SessionMeta {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

export class SessionStore {
  private sessionsDir: string;

  constructor(private rootDir: string) {
    this.sessionsDir = join(rootDir, 'sessions');
    mkdirSync(this.sessionsDir, { recursive: true });
  }

  createSession(meta: Partial<SessionMeta> = {}): string {
    const id = randomUUID();
    const now = Date.now();
    const full: SessionMeta = {
      id,
      title: meta.title ?? '新会话',
      createdAt: meta.createdAt ?? now,
      updatedAt: now
    };
    this.writeMeta(full);
    return id;
  }

  append(sessionId: string, message: AgentMessage): void {
    const meta = this.metaFile(sessionId);
    if (!existsSync(meta)) {
      throw new Error(`session not found: ${sessionId}`);
    }
    const file = this.sessionFile(sessionId);
    appendFileSync(file, JSON.stringify(message) + '\n', 'utf-8');
    this.touchMeta(sessionId);
  }

  listSessions(): SessionMeta[] {
    if (!existsSync(this.sessionsDir)) return [];
    const metas: SessionMeta[] = [];
    for (const f of readdirSync(this.sessionsDir)) {
      if (!f.endsWith('.meta.json')) continue;
      try {
        metas.push(JSON.parse(readFileSync(join(this.sessionsDir, f), 'utf-8')));
      } catch {
        // skip corrupted meta files so one bad file doesn't crash the whole list
      }
    }
    return metas.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  loadMessages(sessionId: string): AgentMessage[] {
    const file = this.sessionFile(sessionId);
    if (!existsSync(file)) return [];
    const messages: AgentMessage[] = [];
    for (const line of readFileSync(file, 'utf-8').split('\n')) {
      if (!line.trim()) continue;
      try {
        messages.push(JSON.parse(line));
      } catch {
        // skip corrupted/truncated lines
      }
    }
    return messages;
  }

  private sessionFile(id: string): string {
    return join(this.sessionsDir, `${id}.jsonl`);
  }

  private metaFile(id: string): string {
    return join(this.sessionsDir, `${id}.meta.json`);
  }

  private writeMeta(m: SessionMeta): void {
    writeFileSync(this.metaFile(m.id), JSON.stringify(m, null, 2), 'utf-8');
  }

  private touchMeta(id: string): void {
    const f = this.metaFile(id);
    if (!existsSync(f)) return;
    const meta = JSON.parse(readFileSync(f, 'utf-8'));
    meta.updatedAt = Date.now();
    this.writeMeta(meta);
  }
}
