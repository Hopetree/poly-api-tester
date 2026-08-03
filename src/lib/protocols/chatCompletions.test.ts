// src/lib/protocols/chatCompletions.test.ts
import { describe, it, expect } from 'vitest';
import { chatCompletionsAdapter } from './chatCompletions';

const cfg = {
  baseUrl: 'https://api.deepseek.com',
  apiKey: 'sk-test',
  model: 'deepseek-v4-flash',
  stream: false,
  system: '你是一个严谨的代码助手。',
  prompt: '写一段快排',
  temperature: 0.7,
};

describe('chatCompletions buildRequest', () => {
  it('构造正确的 URL / headers / body', () => {
    const r = chatCompletionsAdapter.buildRequest(cfg);
    expect(r.url).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(r.headers.Authorization).toBe('Bearer sk-test');
    expect(r.headers['Content-Type']).toBe('application/json');
    expect(r.body).toMatchObject({
      model: 'deepseek-v4-flash',
      stream: false,
      temperature: 0.7,
    });
    const msgs = (r.body as { messages: { role: string }[] }).messages;
    expect(msgs).toHaveLength(2);
    expect(msgs[0].role).toBe('system');
    expect(msgs[1].role).toBe('user');
  });

  it('去除 baseUrl 末尾斜杠；支持显式 messages', () => {
    const r = chatCompletionsAdapter.buildRequest({
      ...cfg,
      baseUrl: 'http://localhost:8000/',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(r.url).toBe('http://localhost:8000/v1/chat/completions');
    const msgs = (r.body as { messages: { role: string }[] }).messages;
    expect(msgs).toHaveLength(1);
    expect(msgs[0].role).toBe('user');
  });

  it('带 tools 时转换为 function 定义', () => {
    const r = chatCompletionsAdapter.buildRequest({
      ...cfg,
      tools: [{ type: 'function', name: 'get_weather', description: '查询天气' }],
    });
    const tools = (r.body as { tools: { type: string }[] }).tools;
    expect(tools[0]).toMatchObject({
      type: 'function',
      function: { name: 'get_weather', description: '查询天气' },
    });
  });
});

describe('chatCompletions parseNonStreaming', () => {
  it('解析正常文本 + usage', () => {
    const body = {
      choices: [{ message: { content: 'hello', role: 'assistant' }, finish_reason: 'stop' }],
      usage: { total_tokens: 10 },
    };
    const r = chatCompletionsAdapter.parseNonStreaming(body);
    expect(r.outputText).toBe('hello');
    expect(r.usage).toEqual({ total_tokens: 10 });
    expect(r.toolCalls).toBeUndefined();
  });

  it('解析 reasoning_content 为思维链', () => {
    const body = {
      choices: [
        {
          message: { content: 'result', reasoning_content: 'let me think' },
          finish_reason: 'stop',
        },
      ],
    };
    const r = chatCompletionsAdapter.parseNonStreaming(body);
    expect(r.outputText).toBe('result');
    expect(r.thinking).toEqual(['let me think']);
  });

  it('解析 tool_calls', () => {
    const body = {
      choices: [
        {
          message: {
            content: null,
            tool_calls: [{ id: 'call_1', function: { name: 'get_weather', arguments: '{}' } }],
          },
          finish_reason: 'tool_calls',
        },
      ],
    };
    const r = chatCompletionsAdapter.parseNonStreaming(body);
    expect(r.toolCalls).toHaveLength(1);
    expect(r.outputText).toBe('');
  });
});

describe('chatCompletions parseStreamEvent', () => {
  it('归一化 reasoning / content / done', () => {
    const events = chatCompletionsAdapter.parseStreamEvent({
      choices: [{ delta: { reasoning_content: 'th' }, finish_reason: null }],
    });
    expect(events).toEqual([{ type: 'reasoning_delta', delta: 'th' }]);
    const out = chatCompletionsAdapter.parseStreamEvent({
      choices: [{ delta: { content: 'he' }, finish_reason: null }],
    });
    expect(out[0]).toEqual({ type: 'output_delta', delta: 'he' });
    const done = chatCompletionsAdapter.parseStreamEvent({
      choices: [{ delta: {}, finish_reason: 'stop' }],
    });
    expect(done).toEqual([{ type: 'done' }]);
  });
});

describe('chatCompletions extractError', () => {
  it('提取 error.message', () => {
    expect(chatCompletionsAdapter.extractError({ error: { message: 'bad' } })).toBe('bad');
    expect(chatCompletionsAdapter.extractError({})).toBeNull();
  });
});
