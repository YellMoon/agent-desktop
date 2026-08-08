import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import type { AgentTool, ToolResult } from './types';

function errMsg(err: unknown): string {
  return String(err instanceof Error ? err.message : String(err));
}

function fail(error: string): ToolResult {
  return { ok: false, output: '', error };
}

export function readFileTool(): AgentTool {
  return {
    name: 'read_file',
    description: '读取指定路径文件的内容',
    parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    async run(input: Record<string, unknown>) {
      try {
        const p = String(input.path);
        const content = readFileSync(p, 'utf-8');
        return { ok: true, output: content };
      } catch (err) {
        return fail(errMsg(err));
      }
    }
  };
}

export function writeFileTool(): AgentTool {
  return {
    name: 'write_file',
    description: '写入或覆盖文件的完整内容',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content']
    },
    async run(input: Record<string, unknown>) {
      try {
        const p = String(input.path);
        const dir = dirname(p);
        if (dir) {
          mkdirSync(dir, { recursive: true });
        }
        writeFileSync(p, String(input.content), 'utf-8');
        return { ok: true, output: `written ${p}` };
      } catch (err) {
        return fail(errMsg(err));
      }
    }
  };
}

export function listFilesTool(): AgentTool {
  return {
    name: 'list_files',
    description: '列出目录下的文件与子目录',
    parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    async run(input: Record<string, unknown>) {
      try {
        const p = String(input.path);
        const entries = readdirSync(p);
        const lines = entries.map((e) => {
          const full = join(p, e);
          return statSync(full).isDirectory() ? `${e}/` : e;
        });
        return { ok: true, output: lines.join('\n') };
      } catch (err) {
        return fail(errMsg(err));
      }
    }
  };
}

export function editFileTool(): AgentTool {
  return {
    name: 'edit_file',
    description: '在文件中替换第一处精确字符串',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' }, find: { type: 'string' }, replace: { type: 'string' } },
      required: ['path', 'find', 'replace']
    },
    async run(input: Record<string, unknown>) {
      try {
        const p = String(input.path);
        const find = String(input.find);
        const replace = String(input.replace);
        const old = readFileSync(p, 'utf-8');
        if (!old.includes(find)) {
          return fail('replace string not found');
        }
        writeFileSync(p, old.replace(find, replace), 'utf-8');
        return { ok: true, output: `edited ${p}` };
      } catch (err) {
        return fail(errMsg(err));
      }
    }
  };
}

export function runCommandTool(): AgentTool {
  return {
    name: 'run_command',
    description: '在 shell 中执行命令并返回输出',
    parameters: {
      type: 'object',
      properties: { command: { type: 'string' }, cwd: { type: 'string' } },
      required: ['command']
    },
    async run(input: Record<string, unknown>) {
      try {
        const { exec } = await import('child_process');
        const util = await import('util');
        const execP = util.promisify(exec);
        const cwd = String(input.cwd || process.cwd());
        const { stdout, stderr } = await execP(String(input.command), {
          cwd,
          timeout: 120000,
          maxBuffer: 10 * 1024 * 1024
        });
        return { ok: true, output: (stdout + stderr).slice(0, 50000) };
      } catch (err) {
        return fail(errMsg(err));
      }
    }
  };
}