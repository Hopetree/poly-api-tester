// src/lib/request.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { executeRequest } from './request';
import { chatCompletionsAdapter } from './protocols/chatCompletions';
import type { ProtocolAdapter } from './types';

const build = {
  url: 'https://example.com/v1/chat/completions',
  method: 'POST' as const,
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer x' },
  body: { model: 'm', messages: [], stream: true },
};

function mockFetchResponse(init: {
  ok?: boolean;
  status?: number;
  statusText?: string;
  headers?: Record<string, string>;
  bodyText?: string; // 非流式 body
  streamChunks?: string[]; // 流式 chunks
}) {
  const headers = new Headers(init.headers ?? {});
  const body = init.streamChunks
    ? new ReadableStream<Uint8Array>({
        start(c) {
          const enc = new TextEncoder();
          for (const ch of init.streamChunks!) c.enqueue(enc.encode(ch));
          c.close();
        },
      })
    : (init.bodyText ?? '');
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    statusText: init.statusText ?? 'OK',
    headers,
    body,
    text: async () => (typeof body === 'string' ? body : ''),
  } as unknown as Response;
}

const adapter: ProtocolAdapter = chatCompletionsAdapter;

describe('executeRequest 非流式', () => {
  it('返回 200 与解析结果', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockFetchResponse({
          headers: { 'content-type': 'application/json' },
          bodyText: JSON.stringify({ choices: [{ message: { content: 'hi' } }] }),
        }),
      ),
    );
    const r = await executeRequest(build, adapter, false);
    expect(r.status).toBe(200);
    expect(r.outputText).toBe('hi');
    expect(r.total).toBeGreaterThanOrEqual(0);
    expect(r.rawBody).toContain('"hi"');
  });

  it('非 2xx 时提取 error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockFetchResponse({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          bodyText: JSON.stringify({ error: { message: 'invalid model' } }),
        }),
      ),
    );
    const r = await executeRequest(build, adapter, false);
    expect(r.status).toBe(400);
    expect(r.errorMessage).toContain('invalid model');
  });
});

describe('executeRequest 流式', () => {
  it('收集事件、原始行与 done', async () => {
    const chunks = [
      'data: ' + JSON.stringify({ choices: [{ delta: { reasoning_content: 'th' } }] }) + '\n\n',
      'data: ' + JSON.stringify({ choices: [{ delta: { content: 'he' } }] }) + '\n\n',
      'data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + '\n\n',
      'data: [DONE]\n\n',
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockFetchResponse({ streamChunks: chunks })));
    const events: string[] = [];
    const r = await executeRequest(build, adapter, true, (e) => events.push(e.type));
    expect(events).toContain('reasoning_delta');
    expect(events).toContain('output_delta');
    expect(events.at(-1)).toBe('done');
    expect(r.outputText).toBe('he');
    expect(r.thinking).toEqual(['th']);
    expect(r.events?.at(-1)?.type).toBe('done');
    expect(r.rawBody).toContain('[DONE]');
  });

  it('流式下累积工具调用，兼容性报告可检测到', async () => {
    const chunks = [
      'data: ' +
        JSON.stringify({
          choices: [
            {
              delta: {
                tool_calls: [{ id: 'call_1', function: { name: 'get_weather', arguments: '{}' } }],
              },
              finish_reason: null,
            },
          ],
        }) +
        '\n\n',
      'data: [DONE]\n\n',
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockFetchResponse({ streamChunks: chunks })));
    const r = await executeRequest(build, adapter, true);
    expect(r.toolCalls?.length).toBeGreaterThan(0);
    expect(r.events?.some((e) => e.type === 'tool_call_delta')).toBe(true);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
