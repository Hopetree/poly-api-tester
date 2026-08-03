// src/lib/types.ts

export type ProtocolId = 'chat' | 'responses' | 'messages';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ToolDef {
  type: 'function';
  name: string;
  description: string;
  parameters?: Record<string, unknown>; // JSON Schema
}

export interface ProtocolConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  stream: boolean;
  // Chat Completions
  system?: string;
  temperature?: number;
  // Chat + Messages 共享的会话消息（system 单独字段）
  messages?: ChatMessage[];
  // Chat Completions 工具
  tools?: ToolDef[];
  // Responses API
  instructions?: string;
  input?: string | Record<string, unknown>[];
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
  webSearch?: boolean;
  // Messages API
  thinking?: boolean;
  thinkingBudget?: number;
  anthropicVersion?: string;
  maxTokens?: number;
  // Chat Completions 的简化输入
  prompt?: string;
}

export interface BuildResult {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  body: unknown;
}

export type StreamEventType =
  | 'reasoning_delta'
  | 'output_delta'
  | 'tool_call_delta'
  | 'tool_call_start'
  | 'done'
  | 'error'
  | 'raw';

export interface StreamEvent {
  type: StreamEventType;
  delta?: string;
  payload?: unknown;
}

export interface NormalizedResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  rawBody: string; // 流式：拼接的原始 data: 行；非流式：原始 JSON 文本
  outputText: string;
  thinking: string[];
  total?: number; // 总耗时 ms（request.ts 填充）
  ttft?: number; // 首字节/首事件耗时 ms（request.ts 填充）
  usage?: Record<string, unknown>;
  toolCalls?: unknown[];
  events?: StreamEvent[]; // 仅流式
  errorMessage?: string; // 提取的 provider error message
}

export interface ProtocolAdapter {
  id: ProtocolId;
  label: string;
  endpoint: string; // 相对路径，如 '/v1/chat/completions'
  buildRequest(cfg: ProtocolConfig): BuildResult;
  parseNonStreaming(
    body: unknown,
  ): Omit<NormalizedResponse, 'status' | 'statusText' | 'headers' | 'rawBody'>;
  parseStreamEvent(raw: unknown): StreamEvent[];
  // 从非 2xx body 提取可读错误信息；返回 null 表示无法识别
  extractError(body: unknown): string | null;
}
