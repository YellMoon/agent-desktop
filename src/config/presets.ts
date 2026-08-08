import { ModelConfig, ProtocolType } from '../protocol/types';

export interface ProviderPreset {
  id: string;
  label: string;
  protocol: ProtocolType;
  baseUrl: string;
  apiKeyLabel: string;
  apiKeyHint?: string;
  models: Array<{ id: string; label: string; contextWindow: number }>;
}

export const PRESETS: ProviderPreset[] = [
  { id: 'deepseek', label: 'DeepSeek', protocol: ProtocolType.OpenAI, baseUrl: 'https://api.deepseek.com', apiKeyLabel: 'DeepSeek API Key', apiKeyHint: 'https://platform.deepseek.com', models: [
    { id: 'deepseek-chat', label: 'DeepSeek V3', contextWindow: 64000 },
    { id: 'deepseek-reasoner', label: 'DeepSeek R1', contextWindow: 64000 }
  ]},
  { id: 'qwen', label: '通义千问', protocol: ProtocolType.OpenAI, baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', apiKeyLabel: 'DashScope API Key', apiKeyHint: 'https://bailian.console.aliyun.com', models: [
    { id: 'qwen-turbo', label: 'Qwen Turbo', contextWindow: 1000000 },
    { id: 'qwen-plus', label: 'Qwen Plus', contextWindow: 1000000 },
    { id: 'qwen-max', label: 'Qwen Max', contextWindow: 32768 },
    { id: 'qwen3-max', label: 'Qwen3 Max', contextWindow: 262000 }
  ]},
  { id: 'kimi', label: 'Kimi / Moonshot', protocol: ProtocolType.OpenAI, baseUrl: 'https://api.moonshot.cn/v1', apiKeyLabel: 'Moonshot API Key', apiKeyHint: 'https://platform.moonshot.cn', models: [
    { id: 'kimi-k2-0711-preview', label: 'Kimi K2', contextWindow: 128000 },
    { id: 'moonshot-v1-32k', label: 'Moonshot 32k', contextWindow: 32768 }
  ]},
  { id: 'glm', label: '智谱 GLM', protocol: ProtocolType.OpenAI, baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKeyLabel: 'Zhipu API Key', apiKeyHint: 'https://open.bigmodel.cn', models: [
    { id: 'glm-4.6', label: 'GLM-4.6', contextWindow: 128000 },
    { id: 'glm-4-plus', label: 'GLM-4-Plus', contextWindow: 128000 }
  ]},
  { id: 'doubao', label: '豆包 (火山引擎)', protocol: ProtocolType.OpenAI, baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', apiKeyLabel: '火山方舟 API Key', apiKeyHint: 'https://console.volcengine.com/ark', models: [
    { id: 'doubao-1-5-pro-256k', label: 'Doubao 1.5 Pro 256K', contextWindow: 256000 },
    { id: 'doubao-1-5-lite-64k', label: 'Doubao 1.5 Lite 64K', contextWindow: 64000 }
  ]},
  { id: 'openai', label: 'OpenAI', protocol: ProtocolType.OpenAI, baseUrl: 'https://api.openai.com/v1', apiKeyLabel: 'OpenAI API Key', apiKeyHint: 'https://platform.openai.com', models: [
    { id: 'gpt-4o', label: 'GPT-4o', contextWindow: 128000 },
    { id: 'gpt-4.1', label: 'GPT-4.1', contextWindow: 1000000 },
    { id: 'o1', label: 'o1', contextWindow: 200000 }
  ]},
  { id: 'anthropic', label: 'Anthropic Claude', protocol: ProtocolType.Anthropic, baseUrl: 'https://api.anthropic.com/v1', apiKeyLabel: 'Anthropic API Key', apiKeyHint: 'https://console.anthropic.com', models: [
    { id: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet', contextWindow: 200000 },
    { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', contextWindow: 200000 },
    { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', contextWindow: 200000 },
    { id: 'claude-opus-4-20250514', label: 'Claude Opus 4', contextWindow: 200000 }
  ]},
  { id: 'gemini', label: 'Google Gemini', protocol: ProtocolType.OpenAI, baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', apiKeyLabel: 'Gemini API Key', apiKeyHint: 'https://aistudio.google.com', models: [
    { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash', contextWindow: 1000000 },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', contextWindow: 1000000 },
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', contextWindow: 1000000 }
  ]},
  { id: 'ollama', label: 'Ollama (本地)', protocol: ProtocolType.OpenAI, baseUrl: 'http://localhost:11434/v1', apiKeyLabel: '可留空', apiKeyHint: 'https://ollama.com', models: [
    { id: 'qwen2.5:14b', label: 'Qwen2.5 14B', contextWindow: 32768 },
    { id: 'llama3.3:70b', label: 'Llama 3.3 70B', contextWindow: 32768 }
  ]},
  { id: 'vllm', label: 'vLLM / 兼容网关', protocol: ProtocolType.OpenAI, baseUrl: 'http://localhost:8000/v1', apiKeyLabel: '可留空', apiKeyHint: '', models: [
    { id: 'custom', label: '自定义模型名', contextWindow: 32768 }
  ]}
];

export function listProviderPresets(): ProviderPreset[] {
  return PRESETS;
}

export function parsePresets(providerId: string): ModelConfig[] {
  const p = PRESETS.find((x) => x.id === providerId);
  if (!p) return [];
  return p.models.map((m) => ({
    id: `${p.id}-${m.id}`,
    label: m.label,
    provider: p.id,
    protocol: p.protocol,
    baseUrl: p.baseUrl,
    model: m.id,
    apiKey: '',
    contextWindow: m.contextWindow,
    backupModelIds: [],
    enabled: false
  }));
}