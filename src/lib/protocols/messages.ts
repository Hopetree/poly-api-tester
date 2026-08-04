// src/lib/protocols/messages.ts
import type { BuildResult, ProtocolAdapter, ProtocolConfig, StreamEvent } from '../types';

const ENDPOINT = '/v1/messages';

export const messagesAdapter: ProtocolAdapter = {
  id: 'messages',
  label: 'Messages API',
  endpoint: ENDPOINT,

  buildRequest(cfg: ProtocolConfig): BuildResult {
    const base = cfg.baseUrl.replace(/\/+$/, '');
    const messages = (
      cfg.messages?.length ? cfg.messages : [{ role: 'user' as const, content: cfg.prompt ?? '' }]
    ).filter((m) => m.role === 'user' || m.role === 'assistant');
    const body: Record<string, unknown> = {
      model: cfg.model,
      max_tokens: cfg.maxTokens ?? 4096,
      messages,
      stream: cfg.stream,
    };
    if (cfg.system) body.system = cfg.system;
    if (cfg.temperature != null) body.temperature = cfg.temperature;
    if (cfg.tools?.length) {
      // Anthropic Messages 工具格式：name / description / input_schema
      body.tools = cfg.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters ?? { type: 'object' },
      }));
    }
    if (cfg.thinking) {
      body.thinking = {
        type: 'enabled',
        budget_tokens: Math.max(1024, cfg.thinkingBudget ?? 2048),
      };
    }
    return {
      url: `${base}${ENDPOINT}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': cfg.anthropicVersion ?? '2023-06-01',
      },
      body,
    };
  },

  parseNonStreaming(body: unknown) {
    const b = body as {
      content?: Array<{
        type?: string;
        text?: string;
        thinking?: string;
        input?: unknown;
        name?: string;
      }>;
      usage?: Record<string, unknown>;
    };
    const outputText: string[] = [];
    const thinking: string[] = [];
    const toolCalls: unknown[] = [];
    for (const block of b.content ?? []) {
      if (block.type === 'text' && typeof block.text === 'string') outputText.push(block.text);
      else if (block.type === 'thinking' && typeof block.thinking === 'string')
        thinking.push(block.thinking);
      else if (block.type === 'tool_use') toolCalls.push(block);
    }
    return { outputText: outputText.join(''), thinking, usage: b.usage, toolCalls };
  },

  parseStreamEvent(raw: unknown): StreamEvent[] {
    const ev = raw as {
      type?: string;
      delta?: { type?: string; thinking?: string; text?: string; partial_json?: string };
      content_block?: Record<string, unknown>;
      error?: { message?: string };
    };
    switch (ev.type) {
      case 'content_block_delta':
        if (ev.delta?.type === 'thinking_delta' && ev.delta.thinking) {
          return [{ type: 'reasoning_delta', delta: ev.delta.thinking }];
        }
        if (ev.delta?.type === 'text_delta' && ev.delta.text) {
          return [{ type: 'output_delta', delta: ev.delta.text }];
        }
        if (ev.delta?.type === 'input_json_delta' && ev.delta.partial_json) {
          return [{ type: 'tool_call_delta', delta: ev.delta.partial_json }];
        }
        return [];
      case 'content_block_start':
        return ev.content_block && ev.content_block.type === 'tool_use'
          ? [{ type: 'tool_call_start', payload: ev.content_block }]
          : [];
      case 'message_stop':
        return [{ type: 'done' }];
      case 'error':
        return [{ type: 'error', delta: ev.error?.message ?? 'messages error' }];
      default:
        return [];
    }
  },

  extractError(body: unknown): string | null {
    if (body && typeof body === 'object' && 'error' in body) {
      const err = (body as { error: { message?: string } }).error;
      return err?.message ?? JSON.stringify(err) ?? null;
    }
    return null;
  },
};
