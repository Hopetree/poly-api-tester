// src/components/ResultViewer.tsx
import { useState } from 'react';
import { ChevronDown, ChevronRight, Clock, Gauge } from 'lucide-react';
import type { NormalizedResponse, StreamEvent } from '@/lib/types';
import StreamOutput from './StreamOutput';

interface Props {
  result: NormalizedResponse | null;
  streamingEvents: StreamEvent[];
  isStreaming: boolean;
}

function StatusChip({ status }: { status: number }) {
  const ok = status >= 200 && status < 300;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
        ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
      }`}
    >
      {ok ? '🟢' : '🔴'} {status} {ok ? 'OK' : 'Error'}
    </span>
  );
}

export default function ResultViewer({ result, streamingEvents, isStreaming }: Props) {
  const [showThinking, setShowThinking] = useState(true);
  const [showOutput, setShowOutput] = useState(true);

  if (!result && !isStreaming) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-400">
        尚未发送请求
      </div>
    );
  }

  const thinking = result?.thinking ?? [];
  const output = result?.outputText ?? '';

  return (
    <div className="space-y-3">
      {result && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
          <StatusChip status={result.status} />
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> 耗时 {result.total?.toFixed(0) ?? '-'}ms
          </span>
          <span className="inline-flex items-center gap-1">
            <Gauge className="h-3 w-3" /> TTFT {result.ttft?.toFixed(0) ?? '-'}ms
          </span>
        </div>
      )}

      {thinking.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50">
          <button
            type="button"
            className="flex w-full items-center gap-1 px-3 py-2 text-xs font-semibold text-amber-800"
            onClick={() => setShowThinking((v) => !v)}
          >
            {showThinking ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            🧠 思维链 (Reasoning)
          </button>
          {showThinking && (
            <div className="border-t border-amber-200 px-3 py-2 font-mono text-xs leading-relaxed text-amber-900">
              {thinking.join('')}
            </div>
          )}
        </div>
      )}

      <div className="rounded-lg border border-gray-200 bg-white">
        <button
          type="button"
          className="flex w-full items-center gap-1 border-b border-gray-100 px-3 py-2 text-xs font-semibold text-gray-700"
          onClick={() => setShowOutput((v) => !v)}
        >
          {showOutput ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          💬 最终输出 (Output Text)
        </button>
        {showOutput && (
          <div className="whitespace-pre-wrap px-3 py-2 font-mono text-sm leading-relaxed text-gray-800">
            {output || (isStreaming ? '…' : (result?.errorMessage ?? '（空）'))}
          </div>
        )}
      </div>

      {isStreaming && <StreamOutput events={streamingEvents} />}

      {result?.errorMessage && (
        <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          ⚠️ {result.errorMessage}
        </div>
      )}
    </div>
  );
}
