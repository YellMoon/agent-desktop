import { AgentTool } from './types';

export class ToolRegistry {
  private tools = new Map<string, AgentTool>();

  register(tool: AgentTool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`tool "${tool.name}" already registered`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  list(): AgentTool[] {
    return Array.from(this.tools.values());
  }

  schemas(): Array<{ name: string; description: string; parameters: unknown }> {
    return this.list().map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }));
  }
}