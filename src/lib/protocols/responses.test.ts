// src/lib/protocols/responses.test.ts
import { describe, it, expect } from 'vitest';
import { responsesAdapter, validateResponsesConfig } from './responses';

const cfg = {
  baseUrl: 'https://api.openai.com',
  apiKey: 'sk-x',
  model: 'gpt-4o',
  stream: false,
  instructions: '你是助手',
  input: 'hello',
  reasoningEffort: 'medium' as const,
  webSearch: true,
};

describe('responses buildRequest', () => {
  it('构造 body 含 instructions / input / reasoning / web_search', () => {
    const r = responsesAdapter.buildRequest(cfg);
    expect(r.url).toBe('https://api.openai.com/v1/responses');
    expect(r.body).toMatchObject({
      model: 'gpt-4o',
      stream: false,
      instructions: '你是助手',
      input: 'hello',
      reasoning: { effort: 'medium' },
      tools: [{ type: 'web_search_preview' }],
    });
  });

  it('reasoningEffort=none 时不携带 reasoning 字段', () => {
    const r = responsesAdapter.buildRequest({ ...cfg, reasoningEffort: 'none' });
    expect((r.body as Record<string, unknown>).reasoning).toBeUndefined();
  });

  it('custom 工具转为 function 定义', () => {
    const r = responsesAdapter.buildRequest({
      ...cfg,
      webSearch: false,
      tools: [
        {
          type: 'function',
          name: 'apply_patch',
          description: '应用补丁',
          parameters: { type: 'object' },
        },
      ],
    });
    const tools = (r.body as { tools: unknown[] }).tools;
    expect(tools[0]).toMatchObject({ type: 'function', name: 'apply_patch' });
  });

  it('input 为数组时原样传递', () => {
    const r = responsesAdapter.buildRequest({
      ...cfg,
      input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }],
    });
    expect(r.body).toMatchObject({ input: [{ type: 'message' }] });
  });
});

describe('responses parseNonStreaming', () => {
  it('聚合 reasoning 与 output_text', () => {
    const body = {
      output: [
        { type: 'reasoning', summary: [{ type: 'summary_text', text: 'think A' }] },
        { type: 'message', content: [{ type: 'output_text', text: 'answer' }] },
      ],
      usage: { total_tokens: 5 },
    };
    const r = responsesAdapter.parseNonStreaming(body);
    expect(r.outputText).toBe('answer');
    expect(r.thinking).toEqual(['think A']);
    expect(r.usage).toEqual({ total_tokens: 5 });
  });

  it('解析 function_call 到 toolCalls', () => {
    const body = {
      output: [{ type: 'function_call', name: 'apply_patch', arguments: '{}', call_id: 'c1' }],
    };
    const r = responsesAdapter.parseNonStreaming(body);
    expect(r.toolCalls).toHaveLength(1);
  });

  it('解析 reasoning.content[].reasoning_text（DeepSeek 风格）', () => {
    const body = {
      output: [
        {
          type: 'reasoning',
          summary: [],
          content: [{ type: 'reasoning_text', text: 'think inside content' }],
        },
      ],
    };
    const r = responsesAdapter.parseNonStreaming(body);
    expect(r.thinking).toEqual(['think inside content']);
  });
});

describe('responses parseStreamEvent', () => {
  it('归一化 reasoning / output / function_call / done', () => {
    expect(
      responsesAdapter.parseStreamEvent({ type: 'response.reasoning_text.delta', delta: 'th' }),
    ).toEqual([{ type: 'reasoning_delta', delta: 'th' }]);
    expect(
      responsesAdapter.parseStreamEvent({ type: 'response.output_text.delta', delta: 'he' }),
    ).toEqual([{ type: 'output_delta', delta: 'he' }]);
    expect(
      responsesAdapter.parseStreamEvent({
        type: 'response.function_call_arguments.delta',
        delta: '{}',
      }),
    ).toEqual([{ type: 'tool_call_delta', delta: '{}' }]);
    expect(
      responsesAdapter.parseStreamEvent({
        type: 'response.output_item.added',
        output_index: 0,
        item: { type: 'function_call', name: 'x' },
      }),
    ).toEqual([{ type: 'tool_call_start', payload: { type: 'function_call', name: 'x' } }]);
    expect(
      responsesAdapter.parseStreamEvent({
        type: 'response.output_item.added',
        item: { type: 'message', content: [] },
      }),
    ).toEqual([]); // message item 不应产生 tool_call_start
    expect(responsesAdapter.parseStreamEvent({ type: 'response.completed' })).toEqual([
      { type: 'done' },
    ]);
    expect(
      responsesAdapter.parseStreamEvent({
        type: 'response.failed',
        response: { error: { message: 'boom' } },
      }),
    ).toEqual([{ type: 'error', delta: 'boom' }]);
  });

  it('未知事件类型不产生事件', () => {
    expect(responsesAdapter.parseStreamEvent({ type: 'response.created' })).toEqual([]);
  });
});

describe('responses extractError', () => {
  it('提取 error.message', () => {
    expect(responsesAdapter.extractError({ error: { message: 'bad' } })).toBe('bad');
  });
});

describe('validateResponsesConfig', () => {
  const base = { baseUrl: 'https://api.deepseek.com', apiKey: 'k', model: 'm', stream: false };

  it('input 与 instructions 都缺失时返回错误', () => {
    expect(validateResponsesConfig({ ...base })).toContain('Input');
  });

  it('仅提供 instructions 时通过', () => {
    expect(validateResponsesConfig({ ...base, instructions: '你是助手' })).toBeNull();
  });

  it('仅提供 input 字符串时通过', () => {
    expect(validateResponsesConfig({ ...base, input: '你好' })).toBeNull();
  });

  it('input 为数组时通过', () => {
    expect(validateResponsesConfig({ ...base, input: [{ type: 'message' }] })).toBeNull();
  });
});
