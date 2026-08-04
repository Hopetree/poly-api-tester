// src/lib/protocols/messages.test.ts
import { describe, it, expect } from 'vitest';
import { messagesAdapter } from './messages';

const cfg = {
  baseUrl: 'https://api.anthropic.com',
  apiKey: 'sk-ant-x',
  model: 'claude-sonnet-5',
  stream: false,
  system: '你是助手',
  prompt: 'hello',
  thinking: true,
};

describe('messages buildRequest', () => {
  it('构造 anthropic-version 头与 body', () => {
    const r = messagesAdapter.buildRequest(cfg);
    expect(r.url).toBe('https://api.anthropic.com/v1/messages');
    expect(r.headers['x-api-key']).toBe('sk-ant-x');
    expect(r.headers['anthropic-version']).toBe('2023-06-01');
    expect(r.body).toMatchObject({
      model: 'claude-sonnet-5',
      max_tokens: 4096,
      system: '你是助手',
      stream: false,
      messages: [{ role: 'user', content: 'hello' }],
      thinking: { type: 'enabled', budget_tokens: 2048 },
    });
  });

  it('自定义 anthropic-version 与 thinkingBudget 生效', () => {
    const r = messagesAdapter.buildRequest({
      ...cfg,
      anthropicVersion: '2024-10-22',
      thinkingBudget: 4096,
    });
    expect(r.headers['anthropic-version']).toBe('2024-10-22');
    expect(r.body).toMatchObject({ thinking: { type: 'enabled', budget_tokens: 4096 } });
  });

  it('关闭 thinking 时不含 thinking 字段', () => {
    const r = messagesAdapter.buildRequest({ ...cfg, thinking: false });
    expect((r.body as Record<string, unknown>).thinking).toBeUndefined();
  });

  it('显式 messages 时直接使用且仅允许 user/assistant', () => {
    const r = messagesAdapter.buildRequest({
      ...cfg,
      system: undefined,
      messages: [{ role: 'assistant' as const, content: 'hi' }],
    });
    expect(r.body).toMatchObject({ messages: [{ role: 'assistant', content: 'hi' }] });
  });

  it('带 tools 时转为 Anthropic 格式（name/description/input_schema）', () => {
    const r = messagesAdapter.buildRequest({
      ...cfg,
      tools: [
        { type: 'function', name: 'get_weather', description: '查询天气', parameters: { type: 'object' } },
      ],
    });
    const tools = (r.body as { tools: unknown[] }).tools;
    expect(tools[0]).toMatchObject({
      name: 'get_weather',
      description: '查询天气',
      input_schema: { type: 'object' },
    });
  });
});

describe('messages parseNonStreaming', () => {
  it('聚合 text 与 thinking 内容块', () => {
    const body = {
      content: [
        { type: 'thinking', thinking: 'think X' },
        { type: 'text', text: 'answer' },
      ],
      usage: { input_tokens: 1, output_tokens: 2 },
    };
    const r = messagesAdapter.parseNonStreaming(body);
    expect(r.outputText).toBe('answer');
    expect(r.thinking).toEqual(['think X']);
    expect(r.usage).toEqual({ input_tokens: 1, output_tokens: 2 });
  });

  it('解析 tool_use 内容块', () => {
    const r = messagesAdapter.parseNonStreaming({
      content: [{ type: 'tool_use', name: 'get_weather', input: {} }],
    });
    expect(r.toolCalls).toHaveLength(1);
  });
});

describe('messages parseStreamEvent', () => {
  it('归一化 thinking_delta / text_delta / tool_use / stop', () => {
    expect(
      messagesAdapter.parseStreamEvent({
        type: 'content_block_delta',
        delta: { type: 'thinking_delta', thinking: 'th' },
      }),
    ).toEqual([{ type: 'reasoning_delta', delta: 'th' }]);
    expect(
      messagesAdapter.parseStreamEvent({
        type: 'content_block_delta',
        delta: { type: 'text_delta', text: 'he' },
      }),
    ).toEqual([{ type: 'output_delta', delta: 'he' }]);
    expect(
      messagesAdapter.parseStreamEvent({
        type: 'content_block_start',
        content_block: { type: 'tool_use', name: 'x' },
      }),
    ).toEqual([{ type: 'tool_call_start', payload: { type: 'tool_use', name: 'x' } }]);
    expect(messagesAdapter.parseStreamEvent({ type: 'message_stop' })).toEqual([{ type: 'done' }]);
  });

  it('error 事件提取 message', () => {
    expect(
      messagesAdapter.parseStreamEvent({
        type: 'error',
        error: { type: 'error', message: 'boom' },
      }),
    ).toEqual([{ type: 'error', delta: 'boom' }]);
  });
});

describe('messages extractError', () => {
  it('提取 error.message', () => {
    expect(messagesAdapter.extractError({ error: { message: 'bad' } })).toBe('bad');
  });
});
