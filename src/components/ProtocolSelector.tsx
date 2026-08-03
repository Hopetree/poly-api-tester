// src/components/ProtocolSelector.tsx
import type { ProtocolId } from '@/lib/types';
import { adapters } from '@/lib/protocols';

interface Props {
  value: ProtocolId;
  onChange: (id: ProtocolId) => void;
}

const COLORS: Record<ProtocolId, string> = {
  chat: 'border-sky-400 bg-sky-50',
  responses: 'border-emerald-400 bg-emerald-50',
  messages: 'border-violet-400 bg-violet-50',
};

export default function ProtocolSelector({ value, onChange }: Props) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {adapters.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => onChange(a.id)}
          className={`rounded-lg border-2 p-2 text-xs font-medium transition-colors ${
            value === a.id
              ? `${COLORS[a.id]} ring-2 ring-offset-1`
              : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300'
          }`}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}
