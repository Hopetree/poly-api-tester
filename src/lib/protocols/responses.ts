// src/lib/protocols/responses.ts
import type { BuildResult, ProtocolAdapter, ProtocolConfig, StreamEvent } from '../types';

const ENDPOINT = '/v1/responses';

/**
 * 校验 Responses API 请求体必需字段：input 与 instructions 至少提供其一。
 * 返回错误信息或 null（通过）。
 */
export function validateResponsesConfig(cfg: ProtocolConfig): string | null {
  const hasInstructions = Boolean(cfg.instructions?.trim());
  const hasInput = Array.isArray(cfg.input)
    ? cfg.input.length > 0
    : typeof cfg.input === 'string' && cfg.input.trim().length > 0;
  if (!hasInstructions && !hasInput) {
    return 'Responses API 需要至少提供 Input 或 Instructions 之一';
  }
  return null;
}

export const responsesAdapter: ProtocolAdapter = {
  id: 'responses',
  label: 'Responses API',
  endpoint: ENDPOINT,

  buildRequest(cfg: ProtocolConfig): BuildResult {
    const base = cfg.baseUrl.replace(/\/+$/, '');
    const body: Record<string, unknown> = {
      model: cfg.model,
      stream: cfg.stream,
    };
    if (cfg.instructions) body.instructions = cfg.instructions;
    if (cfg.input !== undefined && cfg.input !== '') body.input = cfg.input;
    if (cfg.reasoningEffort && cfg.reasoningEffort !== 'none') {
      body.reasoning = { effort: cfg.reasoningEffort };
    }
    const tools: unknown[] = [];
    if (cfg.webSearch) tools.push({ type: 'web_search_preview' });
    if (cfg.tools?.length) {
      tools.push(
        ...cfg.tools.map((t) => ({
          type: 'function',
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        })),
      );
    }
    if (tools.length) body.tools = tools;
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
      output?: Array<Record<string, unknown>>;
      usage?: Record<string, unknown>;
    };
    const outputText: string[] = [];
    const thinking: string[] = [];
    const toolCalls: unknown[] = [];
    for (const item of b.output ?? []) {
      if (item.type === 'reasoning') {
        // DeepSeek 等实现把推理放在 content[].reasoning_text（summary 为空），两者都读
        if (Array.isArray(item.summary)) {
          for (const s of item.summary as Array<{ text?: string }>) {
            if (typeof s.text === 'string') thinking.push(s.text);
          }
        }
        if (Array.isArray(item.content)) {
          for (const c of item.content as Array<{ type?: string; text?: string }>) {
            if (c.type === 'reasoning_text' && typeof c.text === 'string') thinking.push(c.text);
          }
        }
      } else if (item.type === 'message' && Array.isArray(item.content)) {
        for (const c of item.content as Array<{ type?: string; text?: string }>) {
          if (c.type === 'output_text' && typeof c.text === 'string') outputText.push(c.text);
        }
      } else if (item.type === 'function_call') {
        toolCalls.push(item);
      }
    }
    return { outputText: outputText.join(''), thinking, usage: b.usage, toolCalls };
  },

  parseStreamEvent(raw: unknown): StreamEvent[] {
    const ev = raw as {
      type?: string;
      delta?: string;
      item?: Record<string, unknown>;
      response?: { error?: { message?: string } };
    };
    switch (ev.type) {
      case 'response.reasoning_text.delta':
        return ev.delta ? [{ type: 'reasoning_delta', delta: ev.delta }] : [];
      case 'response.output_text.delta':
        return ev.delta ? [{ type: 'output_delta', delta: ev.delta }] : [];
      case 'response.function_call_arguments.delta':
        return ev.delta ? [{ type: 'tool_call_delta', delta: ev.delta }] : [];
      case 'response.output_item.added':
        // 仅 function_call item 才视为工具调用开始；reasoning / message 等 item 也会触发该事件
        return ev.item?.type === 'function_call'
          ? [{ type: 'tool_call_start', payload: ev.item }]
          : [];
      case 'response.completed':
        return [{ type: 'done' }];
      case 'response.failed':
        return [{ type: 'error', delta: ev.response?.error?.message ?? 'response failed' }];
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
