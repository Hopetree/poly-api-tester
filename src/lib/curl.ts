// src/lib/curl.ts
import type { BuildResult } from './types';

/** 转义为 shell 单引号字符串（对内部单引号做 `'\''` 处理） */
function sq(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/**
 * 从 BuildResult 生成可执行的 curl 命令。
 * - stream 为 true 时加 -N 禁用缓冲，便于 SSE 实时输出。
 */
export function buildCurlCommand(build: BuildResult, opts: { stream?: boolean } = {}): string {
  const methodLine = `${opts.stream ? '-N ' : ''}-X POST ${sq(build.url)}`;
  const lines = [`curl ${methodLine}`];
  for (const [k, v] of Object.entries(build.headers)) {
    lines.push(`  -H ${sq(`${k}: ${v}`)}`);
  }
  lines.push(`  -d ${sq(JSON.stringify(build.body))}`);
  return lines.join(' \\\n');
}
