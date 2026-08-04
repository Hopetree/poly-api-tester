// src/lib/diagnosis.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { probeText, probeStream, probeReasoning, probeTools, runDiagnosis } from './diagnosis';
import { chatCompletionsAdapter } from './protocols/chatCompletions';
import type { ProtocolConfig } from './types';

const base: ProtocolConfig = {
  baseUrl: 'https://example.com',
  apiKey: 'sk-x',
  model: 'm',
  stream: false,
};

function mockFetchResponse(init: {
  ok?: boolean;
  status?: number;
  bodyText?: string;
  streamChunks?: string[];
}) {
  // 真实 fetch 的 resp.body 永远是 ReadableStream，这里保持一致
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      if (init.streamChunks) {
        for (const ch of init.streamChunks) c.enqueue(encoder.encode(ch));
      } else {
        c.enqueue(encoder.encode(init.bodyText ?? ''));
      }
      c.close();
    },
  });
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    statusText: (init.status ?? 200) === 200 ? 'OK' : 'Error',
    headers: new Headers(),
    body,
    text: async () => init.bodyText ?? '',
  } as unknown as Response;
}

function stubFetch(init: Parameters<typeof mockFetchResponse>[0]) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockFetchResponse(init)));
}

const textOK = { bodyText: JSON.stringify({ choices: [{ message: { content: 'hi' } }] }) };

describe('diagnosis probes', () => {
  it('文本生成：200 且有文本 → pass', async () => {
    stubFetch(textOK);
    const r = await probeText(chatCompletionsAdapter, base);
    expect(r.status).toBe('pass');
    expect(r.label).toBe('基础文本生成');
  });

  it('文本生成：500 → fail', async () => {
    stubFetch({ ok: false, status: 500, bodyText: JSON.stringify({ error: { message: 'boom' } }) });
    const r = await probeText(chatCompletionsAdapter, base);
    expect(r.status).toBe('fail');
    expect(r.detail).toContain('500');
  });

  it('SSE 流式：收到 output_delta → pass', async () => {
    stubFetch({
      streamChunks: [
        'data: ' + JSON.stringify({ choices: [{ delta: { content: 'he' } }] }) + '\n\n',
        'data: [DONE]\n\n',
      ],
    });
    const r = await probeStream(chatCompletionsAdapter, base);
    expect(r.status).toBe('pass');
  });

  it('SSE 流式：请求成功但未收到事件 → warn', async () => {
    stubFetch(textOK); // 服务端未开流，返回 JSON
    const r = await probeStream(chatCompletionsAdapter, base);
    expect(r.status).toBe('warn');
  });

  it('思维链：返回 reasoning_content → pass', async () => {
    stubFetch({
      bodyText: JSON.stringify({
        choices: [{ message: { content: 'answer', reasoning_content: 'think step by step' } }],
      }),
    });
    const r = await probeReasoning(chatCompletionsAdapter, base);
    expect(r.status).toBe('pass');
  });

  it('思维链：未返回 → warn', async () => {
    stubFetch(textOK);
    const r = await probeReasoning(chatCompletionsAdapter, base);
    expect(r.status).toBe('warn');
  });

  it('工具调用：返回 tool_calls → pass', async () => {
    stubFetch({
      bodyText: JSON.stringify({
        choices: [{ message: { content: null, tool_calls: [{ id: 'c1', function: { name: 'get_weather', arguments: '{}' } }] } }],
      }),
    });
    const r = await probeTools(chatCompletionsAdapter, base);
    expect(r.status).toBe('pass');
  });

  it('工具调用：未返回 → warn', async () => {
    stubFetch(textOK);
    const r = await probeTools(chatCompletionsAdapter, base);
    expect(r.status).toBe('warn');
  });

  it('runDiagnosis：网络异常时该项为 fail，且不阻断其它探测', async () => {
    const mock = vi
      .fn()
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockResolvedValue(mockFetchResponse(textOK));
    vi.stubGlobal('fetch', mock);
    const r = await runDiagnosis(chatCompletionsAdapter, base);
    expect(r.items).toHaveLength(4);
    expect(r.failed).toBe(1); // 恰好一个探测命中了网络错误
    expect(r.items.find((i) => i.status === 'fail')?.detail).toContain('fetch failed');
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
