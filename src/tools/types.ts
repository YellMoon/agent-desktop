export interface ToolParameterSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
}

export interface AgentTool {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
  run: (input: Record<string, unknown>) => Promise<ToolResult>;
}

export interface ToolResult {
  ok: boolean;
  output: string;
  error?: string;
}