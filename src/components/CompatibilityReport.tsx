// src/components/CompatibilityReport.tsx
import type { NormalizedResponse } from '@/lib/types';

interface Props {
  result: NormalizedResponse | null;
  streamRequested: boolean;
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className={`flex items-center gap-2 text-xs ${ok ? 'text-emerald-700' : 'text-red-700'}`}>
      <span>{ok ? '✅' : '❌'}</span>
      <span>{label}</span>
    </div>
  );
}

export default function CompatibilityReport({ result, streamRequested }: Props) {
  if (!result) return null;
  const httpOk = result.status >= 200 && result.status < 300;
  const streamOk =
    result.events?.some((e) => e.type === 'output_delta' || e.type === 'done') ?? false;
  const items = [
    { label: '协议连通性（200 OK）', ok: httpOk },
    { label: '基础文本生成', ok: result.outputText.length > 0 },
    {
      label: streamRequested ? 'SSE 流式输出（Stream）' : 'SSE 流式输出（未开启流式）',
      ok: streamRequested ? streamOk : false,
    },
    { label: 'Reasoning / 思维链拆分解析', ok: result.thinking.length > 0 },
    { label: '工具 / 函数调用（Tool Calling）', ok: (result.toolCalls?.length ?? 0) > 0 },
  ];
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="mb-2 text-xs font-semibold text-gray-700">📋 兼容性诊断报告</div>
      <div className="space-y-1">
        {items.map((it) => (
          <Check key={it.label} ok={it.ok} label={it.label} />
        ))}
      </div>
      <div className="mt-2 text-[10px] text-gray-400">
        依据最近一次响应自动生成，仅供参考；字段静默忽略需结合 Raw Response 人工核对。
      </div>
    </div>
  );
}
