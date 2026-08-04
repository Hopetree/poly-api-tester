// src/components/DiagnosisPanel.tsx
import { useState } from 'react';
import { Search } from 'lucide-react';
import type { DiagnosisResult, ProbeResult } from '@/lib/diagnosis';

interface Props {
  onRun: () => Promise<DiagnosisResult | null>;
}

const STATUS_META: Record<ProbeResult['status'], { icon: string; cls: string }> = {
  pass: { icon: '✅', cls: 'text-emerald-700' },
  warn: { icon: '⚠️', cls: 'text-amber-700' },
  fail: { icon: '❌', cls: 'text-red-700' },
};

export default function DiagnosisPanel({ onRun }: Props) {
  const [result, setResult] = useState<DiagnosisResult | null>(null);
  const [running, setRunning] = useState(false);

  async function handleRun() {
    setRunning(true);
    try {
      const r = await onRun();
      setResult(r);
    } catch (err) {
      setResult({
        protocol: '',
        items: [
          {
            id: 'run',
            label: '诊断执行',
            status: 'fail',
            detail: err instanceof Error ? err.message : String(err),
          },
        ],
        passed: 0,
        warned: 0,
        failed: 1,
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold text-gray-700">🔍 一键兼容性诊断</div>
        <button
          type="button"
          onClick={handleRun}
          disabled={running}
          className="flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          title="自动发送针对性请求，验证文本生成 / 流式 / 思维链 / 工具调用"
        >
          <Search className="h-3 w-3" /> {running ? '诊断中…' : '一键诊断'}
        </button>
      </div>

      {!result && !running && (
        <div className="mt-2 text-[11px] text-gray-400">
          自动发送 4 个针对性请求，逐项探测服务端兼容性。绿色=支持，黄色=未观察到（不判定不兼容），红色=请求失败。
        </div>
      )}
      {running && <div className="mt-2 text-[11px] text-gray-400">正在探测…（约 4 个请求）</div>}

      {result && (
        <div className="mt-2 space-y-1">
          {result.items.map((it) => {
            const meta = STATUS_META[it.status];
            return (
              <div key={it.id} className={`flex items-start gap-2 text-xs ${meta.cls}`}>
                <span className="shrink-0">{meta.icon}</span>
                <span>
                  <span className="font-medium">{it.label}</span>
                  <span className="block text-[11px] opacity-80">{it.detail}</span>
                </span>
              </div>
            );
          })}
          <div className="mt-1 border-t border-gray-100 pt-1 text-[11px] text-gray-500">
            通过 {result.passed} · 未观察到 {result.warned} · 失败 {result.failed}
          </div>
        </div>
      )}
    </div>
  );
}
