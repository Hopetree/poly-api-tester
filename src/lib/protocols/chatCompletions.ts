// src/lib/protocols/chatCompletions.ts
import type {
  BuildResult,
  ChatMessage,
  ProtocolAdapter,
  ProtocolConfig,
  StreamEvent,
} from '../types';

const ENDPOINT = '/v1/chat/completions';

export const chatCompletionsAdapter: ProtocolAdapter = {
  id: 'chat',
  label: 'Chat Completions',
  endpoint: ENDPOINT,

  buildRequest(cfg: ProtocolConfig): BuildResult {
    const base = cfg.baseUrl.replace(/\/+$/, '');
    // 显式提供 messages 时原样使用（用户自行包含 system）；否则由 system + prompt 组装
    const messages: ChatMessage[] = cfg.messages?.length
      ? [...cfg.messages]
      : (() => {
          const list: ChatMessage[] = [];
          if (cfg.system?.trim()) list.push({ role: 'system', content: cfg.system });
          if (cfg.prompt?.trim()) list.push({ role: 'user', content: cfg.prompt });
          return list;
        })();
    const body: Record<string, unknown> = {
      model: cfg.model,
      messages,
      stream: cfg.stream,
    };
    if (cfg.temperature != null) body.temperature = cfg.temperature;
    if (cfg.tools?.length) {
      body.tools = cfg.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }
    return {
      url: `${base}${ENDPOINT}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body,
    };
  },

  parseNonStreaming(body: unknown) {
    const b = body as {
      choices?: {
        message?: { content?: string | null; reasoning_content?: string; tool_calls?: unknown[] };
      }[];
      usage?: Record<string, unknown>;
    };
    const message = b.choices?.[0]?.message;
    const outputText = typeof message?.content === 'string' ? message.content : '';
    const thinking = message?.reasoning_content ? [String(message.reasoning_content)] : [];
    return {
      outputText,
      thinking,
      usage: b.usage,
      toolCalls: message?.tool_calls,
    };
  },

  parseStreamEvent(raw: unknown): StreamEvent[] {
    const b = raw as {
      choices?: {
        delta?: { content?: string; reasoning_content?: string; tool_calls?: unknown[] };
        finish_reason?: string | null;
      }[];
    };
    const choice = b.choices?.[0];
    if (!choice) return [];
    const delta = choice.delta ?? {};
    const events: StreamEvent[] = [];
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      events.push({ type: 'reasoning_delta', delta: delta.reasoning_content });
    }
    if (typeof delta.content === 'string' && delta.content) {
      events.push({ type: 'output_delta', delta: delta.content });
    }
    if (Array.isArray(delta.tool_calls) && delta.tool_calls.length) {
      events.push({ type: 'tool_call_delta', delta: '', payload: delta.tool_calls });
    }
    if (choice.finish_reason) events.push({ type: 'done' });
    return events;
  },

  extractError(body: unknown): string | null {
    if (body && typeof body === 'object' && 'error' in body) {
      const err = (body as { error: { message?: string } }).error;
      return err?.message ?? JSON.stringify(err) ?? null;
    }
    return null;
  },
};
