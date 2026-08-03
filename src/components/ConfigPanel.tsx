// src/components/ConfigPanel.tsx
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Preset } from '@/lib/presets';

export interface Config {
  presetId: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

interface Props {
  config: Config;
  presets: Preset[];
  onConfigChange: (c: Config) => void;
  onPresetSelect: (id: string) => void;
  onSavePreset: () => void;
  onDeletePreset: (id: string) => void;
}

export default function ConfigPanel({
  config,
  presets,
  onConfigChange,
  onPresetSelect,
  onSavePreset,
  onDeletePreset,
}: Props) {
  const [showKey, setShowKey] = useState(false);

  const inputCls =
    'w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-sm focus:border-blue-500 focus:outline-none';

  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <select
          className={inputCls}
          value={config.presetId}
          onChange={(e) => onPresetSelect(e.target.value)}
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onSavePreset}
          className="shrink-0 rounded-md bg-gray-800 px-2 py-1 text-xs text-white hover:bg-gray-700"
          title="保存为预设"
        >
          保存
        </button>
        {config.presetId && !config.presetId.startsWith('default_') && (
          <button
            type="button"
            onClick={() => onDeletePreset(config.presetId)}
            className="shrink-0 rounded-md px-2 py-1 text-xs text-red-600 hover:bg-red-50"
            title="删除预设"
          >
            删除
          </button>
        )}
      </div>

      <div>
        <label className="text-xs text-gray-500">Base URL</label>
        <input
          className={inputCls}
          value={config.baseUrl}
          placeholder="https://api.deepseek.com"
          onChange={(e) => onConfigChange({ ...config, baseUrl: e.target.value })}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-gray-500">API Key</label>
          <div className="relative">
            <input
              className={`${inputCls} pr-8`}
              type={showKey ? 'text' : 'password'}
              value={config.apiKey}
              placeholder="sk-..."
              onChange={(e) => onConfigChange({ ...config, apiKey: e.target.value })}
            />
            <button
              type="button"
              className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400"
              onClick={() => setShowKey((v) => !v)}
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div>
          <label className="text-xs text-gray-500">Model</label>
          <input
            className={inputCls}
            value={config.model}
            placeholder="deepseek-v4-flash"
            onChange={(e) => onConfigChange({ ...config, model: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
}
