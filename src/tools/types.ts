export interface PropertySchema {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'null';
  description?: string;
  enum?: unknown[];
  items?: unknown;
  default?: unknown;
}

export interface ToolParameterSchema {
  type: 'object';
  properties: Record<string, PropertySchema>;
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

// Neutral tool schema shape. The registry does not wrap these for any specific
// model provider; e.g. OpenAI requires mapping to { type: 'function', function: {...} },
// which is the adapter's job (Task 5), not the registry's.
export interface ToolSchema {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
}

// `output` is always the model-facing text: on failure the error string is
// surfaced to the model instead of being silently dropped.
export function toolOutput(r: ToolResult): string {
  return r.ok ? r.output : (r.error ?? r.output);
}