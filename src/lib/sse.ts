// src/lib/sse.ts

/** 从 SSE 块中提取 data: 行的值；无 data 行返回 null */
export function parseDataLine(block: string): string | null {
  const lines = block.split('\n');
  const dataLine = lines.find((l) => l.startsWith('data:'));
  if (!dataLine) return null;
  return dataLine.slice(5).trimStart();
}

/**
 * 将 ReadableStream 的字节流逐块解码，按 \n\n 切分 SSE 事件块，
 * 逐个 yield 出 data: 行的原始字符串。
 */
export async function* iterSSEStream(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const data = parseDataLine(block);
        if (data !== null) yield data;
      }
    }
    // 冲刷剩余缓冲（无尾换行）
    if (buffer.trim()) {
      const data = parseDataLine(buffer);
      if (data !== null) yield data;
    }
  } finally {
    reader.releaseLock();
  }
}

/** 尝试把 data 字符串解析为 JSON；失败返回 null */
export function tryParseJSON(data: string): unknown | null {
  if (data === '[DONE]') return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}
