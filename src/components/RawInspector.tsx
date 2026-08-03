// src/components/RawInspector.tsx
import { useState } from 'react';
import type { BuildResult, NormalizedResponse } from '@/lib/types';

interface Props {
  build: BuildResult | null;
  result: NormalizedResponse | null;
  maskKey: boolean;
}

function prettyJSON(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export default function RawInspector({ build, result, maskKey }: Props) {
  const [tab, setTab] = useState<'request' | 'response'>('request');
  if (!build && !result) return null;

  const maskHeaders = (headers: Record<string, string>): Record<string, string> => {
    if (!maskKey) return headers;
    const out = { ...headers };
    for (const k of Object.keys(out)) {
      if (/authorization|x-api-key/i.test(k)) out[k] = 'sk-****' + (out[k].slice(-4) || '');
    }
    return out;
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white">
      <div className="flex border-b border-gray-100">
        {(['request', 'response'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 py-2 text-xs font-medium ${
              tab === t ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-500'
            }`}
          >
            {t === 'request' ? 'Request' : 'Response'}
          </button>
        ))}
      </div>
      <div className="p-3">
        {tab === 'request' ? (
          build ? (
            <div className="space-y-2 font-mono text-xs">
              <div className="text-gray-500">
                {build.method} {build.url}
              </div>
              <div className="space-y-0.5 text-gray-600">
                {Object.entries(maskHeaders(build.headers)).map(([k, v]) => (
                  <div key={k}>
                    <span className="text-gray-400">{k}:</span> {v}
                  </div>
                ))}
              </div>
              <pre className="mt-2 overflow-x-auto rounded bg-gray-50 p-2 text-gray-800">
                {prettyJSON(build.body)}
              </pre>
            </div>
          ) : (
            <div className="text-xs text-gray-400">暂无请求数据</div>
          )
        ) : result ? (
          <div className="space-y-2 font-mono text-xs">
            <div className="text-gray-500">
              HTTP {result.status} {result.statusText}
            </div>
            <div className="space-y-0.5 text-gray-600">
              {Object.entries(maskHeaders(result.headers)).map(([k, v]) => (
                <div key={k}>
                  <span className="text-gray-400">{k}:</span> {v}
                </div>
              ))}
            </div>
            <pre className="mt-2 max-h-64 overflow-auto rounded bg-gray-50 p-2 text-gray-800">
              {result.rawBody}
            </pre>
          </div>
        ) : (
          <div className="text-xs text-gray-400">暂无响应数据</div>
        )}
      </div>
    </div>
  );
}
