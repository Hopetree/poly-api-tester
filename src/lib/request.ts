// src/lib/request.ts
import type { BuildResult, NormalizedResponse, ProtocolAdapter, StreamEvent } from './types';
import { iterSSEStream, tryParseJSON } from './sse';

/**
 * 执行一次请求。
 * - 非流式：等待完整 body 后解析；ttft ≈ total（收到完整响应的时间）。
 * - 流式：逐条 SSE 解析事件，实时回调 onEvent，ttft = 首个事件时间。
 * 返回归一化 NormalizedResponse（含耗时指标）。
 */
export async function executeRequest(
  build: BuildResult,
  adapter: ProtocolAdapter,
  stream: boolean,
  onEvent?: (e: StreamEvent) => void,
): Promise<NormalizedResponse> {
  const start = performance.now();
  let ttft = 0;
  const resp = await fetch(build.url, {
    method: build.method,
    headers: build.headers,
    body: JSON.stringify(build.body),
  });
  const headers: Record<string, string> = {};
  resp.headers.forEach((v, k) => (headers[k] = v));

  const status = resp.status;
  const statusText = resp.statusText;
  let rawBody = '';
  let errorMessage: string | undefined;

  if (!resp.ok) {
    // 非 2xx：无论流式与否，body 通常是 JSON 错误，直接读全文并返回错误结果
    rawBody = await resp.text();
    errorMessage =
      adapter.extractError(tryParseJSON(rawBody) ?? {}) ?? `HTTP ${status} ${statusText}`;
    return {
      status,
      statusText,
      headers,
      rawBody,
      outputText: '',
      thinking: [],
      errorMessage,
      total: performance.now() - start,
      ttft: performance.now() - start,
    };
  }

  if (!stream || !resp.body) {
    // 非流式成功：等待完整 body 后解析；ttft ≈ total
    ttft = performance.now() - start;
    rawBody = await resp.text();
    const parsed = tryParseJSON(rawBody);
    const partial = parsed ? adapter.parseNonStreaming(parsed) : {};
    return {
      status,
      statusText,
      headers,
      rawBody,
      outputText: '',
      thinking: [],
      ...partial,
      total: performance.now() - start,
      ttft,
    };
  }

  // 流式成功
  const outputText: string[] = [];
  const thinking: string[] = [];
  const toolCalls: unknown[] = [];
  const dataLines: string[] = [];
  const eventList: StreamEvent[] = [];
  for await (const data of iterSSEStream(resp.body)) {
    dataLines.push(data);
    if (!ttft) ttft = performance.now() - start;
    if (data === '[DONE]') {
      eventList.push({ type: 'done' });
      onEvent?.({ type: 'done' });
      continue;
    }
    const parsed = tryParseJSON(data);
    if (parsed === null) continue;
    for (const ev of adapter.parseStreamEvent(parsed)) {
      if (ev.type === 'output_delta' && ev.delta) outputText.push(ev.delta);
      if (ev.type === 'reasoning_delta' && ev.delta) thinking.push(ev.delta);
      if (ev.type === 'error' && ev.delta) errorMessage = ev.delta;
      // 流式下同样累积工具调用（各协议 tool_call_start / tool_call_delta），
      // 否则兼容性报告在流式请求时永远检测不到工具调用
      if (ev.type === 'tool_call_start' || ev.type === 'tool_call_delta') {
        toolCalls.push(ev.payload ?? ev.delta);
      }
      eventList.push(ev);
      onEvent?.(ev);
    }
  }
  rawBody = dataLines.join('\n');
  if (!ttft) ttft = performance.now() - start;

  return {
    status,
    statusText,
    headers,
    rawBody,
    outputText: outputText.join(''),
    thinking,
    toolCalls: toolCalls.length ? toolCalls : undefined,
    errorMessage,
    events: eventList,
    total: performance.now() - start,
    ttft,
  };
}
