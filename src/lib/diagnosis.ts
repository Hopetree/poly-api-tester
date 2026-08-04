// src/lib/diagnosis.ts
// 主动探测：对每个特性发送专门设计的请求，验证服务端是否支持。
// 状态语义：
//   pass — 探测到该特性（支持）
//   warn — 请求成功但未观察到该特性（可能是模型未触发，不判定为不兼容）
//   fail — 请求本身失败（非 2xx / 网络 / 协议错误），真实的兼容性风险
import type { ProtocolAdapter, ProtocolConfig } from './types';
import { executeRequest } from './request';

export type ProbeStatus = 'pass' | 'warn' | 'fail';

export interface ProbeResult {
  id: string;
  label: string;
  status: ProbeStatus;
  detail: string;
}

export interface DiagnosisResult {
  protocol: string;
  items: ProbeResult[];
  passed: number;
  warned: number;
  failed: number;
}

const GET_WEATHER = {
  type: 'function',
  name: 'get_weather',
  description: '查询指定城市的实时天气',
  parameters: {
    type: 'object',
    properties: { city: { type: 'string', description: '城市名，如北京' } },
    required: ['city'],
  },
} as const;

/** 构造探测请求配置：填充各协议通用的 system/instructions/input/prompt 字段 */
function withProbe(
  base: ProtocolConfig,
  prompt: string,
  extra: Partial<ProtocolConfig> = {},
): ProtocolConfig {
  return {
    ...base,
    system: '你是一个严谨的助手。',
    instructions: '你是一个严谨的助手。',
    prompt,
    input: prompt,
    tools: undefined,
    ...extra,
  };
}

function httpFail(id: string, label: string, status: number, err?: string): ProbeResult {
  return { id, label, status: 'fail', detail: `HTTP ${status} ${err ?? ''}` };
}

export async function probeText(
  adapter: ProtocolAdapter,
  base: ProtocolConfig,
): Promise<ProbeResult> {
  // 非流式探测必须强制 stream:false，避免继承 base 的 stream:true 导致 SSE 响应无法按 JSON 解析
  const cfg = withProbe(base, '请回复一句话：你好。', { stream: false });
  const r = await executeRequest(adapter.buildRequest(cfg), adapter, false);
  if (r.status < 200 || r.status >= 300) return httpFail('text', '基础文本生成', r.status, r.errorMessage);
  if (r.outputText.length > 0) {
    return { id: 'text', label: '基础文本生成', status: 'pass', detail: `返回文本 ${r.outputText.length} 字` };
  }
  return { id: 'text', label: '基础文本生成', status: 'warn', detail: '请求成功但未返回文本' };
}

export async function probeStream(
  adapter: ProtocolAdapter,
  base: ProtocolConfig,
): Promise<ProbeResult> {
  const cfg = withProbe(base, '请回复一句话：你好。', { stream: true });
  const r = await executeRequest(adapter.buildRequest(cfg), adapter, true);
  if (r.status < 200 || r.status >= 300) return httpFail('stream', 'SSE 流式输出', r.status, r.errorMessage);
  const hasStream = r.events?.some((e) => e.type === 'output_delta') ?? false;
  if (hasStream) {
    return { id: 'stream', label: 'SSE 流式输出', status: 'pass', detail: '收到 SSE output_delta 事件' };
  }
  return { id: 'stream', label: 'SSE 流式输出', status: 'warn', detail: '请求成功但未收到 SSE 事件（服务端可能未开启流式）' };
}

export async function probeReasoning(
  adapter: ProtocolAdapter,
  base: ProtocolConfig,
): Promise<ProbeResult> {
  // 同 probeText：强制非流式，避免 stream:true 时 SSE 文本无法按 JSON 解析
  const cfg = withProbe(base, '请一步步推理：23 × 47 = ？，先展示推理过程再给答案。', {
    stream: false,
  });
  const r = await executeRequest(adapter.buildRequest(cfg), adapter, false);
  if (r.status < 200 || r.status >= 300) return httpFail('reasoning', 'Reasoning / 思维链', r.status, r.errorMessage);
  const len = r.thinking.join('').length;
  if (len > 0) {
    return { id: 'reasoning', label: 'Reasoning / 思维链', status: 'pass', detail: `提取到思维链 ${len} 字` };
  }
  return { id: 'reasoning', label: 'Reasoning / 思维链', status: 'warn', detail: '请求成功但未返回思维链（可能模型不支持 CoT，非协议不兼容）' };
}

export async function probeTools(
  adapter: ProtocolAdapter,
  base: ProtocolConfig,
): Promise<ProbeResult> {
  const cfg = withProbe(base, '请调用 get_weather 查询北京的天气，不要直接回答。', {
    stream: false,
    tools: [GET_WEATHER],
  });
  const r = await executeRequest(adapter.buildRequest(cfg), adapter, false);
  if (r.status < 200 || r.status >= 300) {
    return httpFail('tools', '工具 / 函数调用', r.status, r.errorMessage);
  }
  if (r.toolCalls?.length) {
    return { id: 'tools', label: '工具 / 函数调用', status: 'pass', detail: '服务端返回了工具调用' };
  }
  return { id: 'tools', label: '工具 / 函数调用', status: 'warn', detail: '已发送 tools 并强制提示，但未返回工具调用（可能模型未触发或忽略 tools）' };
}

/** 运行一键兼容性诊断（4 个探测请求，并行执行；单个失败不影响其它） */
export async function runDiagnosis(
  adapter: ProtocolAdapter,
  base: ProtocolConfig,
): Promise<DiagnosisResult> {
  const jobs: Array<() => Promise<ProbeResult>> = [
    () => probeText(adapter, base),
    () => probeStream(adapter, base),
    () => probeReasoning(adapter, base),
    () => probeTools(adapter, base),
  ];
  const items = await Promise.all(
    jobs.map(async (job) => {
      try {
        return await job();
      } catch (err) {
        return {
          id: 'network',
          label: '网络 / 请求错误',
          status: 'fail' as const,
          detail: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );
  return {
    protocol: adapter.id,
    items,
    passed: items.filter((i) => i.status === 'pass').length,
    warned: items.filter((i) => i.status === 'warn').length,
    failed: items.filter((i) => i.status === 'fail').length,
  };
}
