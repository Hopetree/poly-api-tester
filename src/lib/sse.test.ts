// src/lib/sse.test.ts
import { describe, it, expect } from 'vitest';
import { iterSSEStream, parseDataLine } from './sse';

function toStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      chunks.forEach((c) => controller.enqueue(encoder.encode(c)));
      controller.close();
    },
  });
}

async function collect(chunks: string[]): Promise<string[]> {
  const out: string[] = [];
  for await (const d of iterSSEStream(toStream(chunks))) out.push(d);
  return out;
}

describe('parseDataLine', () => {
  it('提取 data: 前缀内容', () => {
    expect(parseDataLine('data: {"a":1}')).toBe('{"a":1}');
    expect(parseDataLine('event: x\ndata: hello')).toBe('hello');
    expect(parseDataLine('data:  {"a":1}')).toBe('{"a":1}'); // 前导空格
    expect(parseDataLine(': comment\ndata: x')).toBe('x');
    expect(parseDataLine('data: [DONE]')).toBe('[DONE]');
  });
});

describe('iterSSEStream', () => {
  it('逐条产出完整 data 块', async () => {
    const out = await collect(['data: {"a":1}\n\ndata: {"b":2}\n\n']);
    expect(out).toEqual(['{"a":1}', '{"b":2}']);
  });

  it('处理跨块粘连（同一事件被分到多个 chunk）', async () => {
    const out = await collect(['data: {"a":', '1}\n\ndata: {"b"', ':2}\n\n']);
    expect(out).toEqual(['{"a":1}', '{"b":2}']);
  });

  it('处理无尾换行的事件', async () => {
    const out = await collect(['data: {"a":1}\n\n']);
    expect(out).toEqual(['{"a":1}']);
  });

  it('忽略非 data 行', async () => {
    const out = await collect(['event: delta\ndata: x\n\n']);
    expect(out).toEqual(['x']);
  });
});
