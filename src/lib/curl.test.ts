// src/lib/curl.test.ts
import { describe, it, expect } from 'vitest';
import { buildCurlCommand } from './curl';

describe('buildCurlCommand', () => {
  it('生成完整 curl 命令（URL / headers / body）', () => {
    const cmd = buildCurlCommand({
      url: 'https://api.deepseek.com/v1/chat/completions',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sk-x' },
      body: { model: 'm', stream: false },
    });
    expect(cmd).toContain("curl -X POST 'https://api.deepseek.com/v1/chat/completions'");
    expect(cmd).toContain("-H 'Authorization: Bearer sk-x'");
    expect(cmd).toContain("-d '{\"model\":\"m\",\"stream\":false}'");
  });

  it('流式时加 -N 禁用缓冲', () => {
    const cmd = buildCurlCommand(
      { url: 'u', method: 'POST', headers: {}, body: {} },
      { stream: true },
    );
    expect(cmd.startsWith('curl -N -X POST')).toBe(true);
  });

  it('body 中的单引号被转义', () => {
    const cmd = buildCurlCommand({
      url: 'u',
      method: 'POST',
      headers: {},
      body: { prompt: "it's" },
    });
    expect(cmd).toContain("'\\''");
  });
});
