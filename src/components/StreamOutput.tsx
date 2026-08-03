// src/components/StreamOutput.tsx
import { useEffect, useRef } from 'react';
import type { StreamEvent } from '@/lib/types';

interface Props {
  events: StreamEvent[];
}

function EventBadge({ ev }: { ev: StreamEvent }) {
  if (ev.type === 'reasoning_delta') {
    return <span className="text-xs text-amber-600">🧠 {ev.delta}</span>;
  }
  if (ev.type === 'output_delta') {
    return <span className="text-sm text-gray-800">{ev.delta}</span>;
  }
  if (ev.type === 'tool_call_delta') {
    return <span className="text-xs text-blue-600">🔧 {ev.delta}</span>;
  }
  if (ev.type === 'tool_call_start') {
    return <span className="text-xs text-blue-600">🔧 工具调用开始</span>;
  }
  if (ev.type === 'error') {
    return <span className="text-xs text-red-600">⚠️ {ev.delta}</span>;
  }
  if (ev.type === 'done') {
    return <span className="text-xs text-gray-400">■ 完成</span>;
  }
  return null;
}

export default function StreamOutput({ events }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [events.length]);

  return (
    <div className="max-h-64 overflow-y-auto rounded-md border border-gray-200 bg-gray-50 p-2 font-mono text-sm leading-relaxed">
      {events.map((ev, i) => (
        <EventBadge key={i} ev={ev} />
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
