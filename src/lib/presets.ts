// src/lib/presets.ts
import { storageGet, storageSet } from './storage';

export interface Preset {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const STORAGE_KEY = 'presets';
let idCounter = 1;

function genId(): string {
  return `preset_${Date.now()}_${idCounter++}`;
}

export const DEFAULT_PRESETS: Preset[] = [
  {
    id: 'default_deepseek',
    name: 'DeepSeek Official',
    baseUrl: 'https://api.deepseek.com',
    apiKey: '',
    model: 'deepseek-v4-flash',
  },
  {
    id: 'default_deepseek_anthropic',
    name: 'DeepSeek Anthropic',
    baseUrl: 'https://api.deepseek.com/anthropic',
    apiKey: '',
    model: 'deepseek-v4-flash',
  },
];

export async function loadPresets(): Promise<Preset[]> {
  const saved = await storageGet<Preset[]>(STORAGE_KEY);
  if (!saved || !saved.length) return DEFAULT_PRESETS;
  // 内置预设以代码当前值为准（id 以 default_ 开头）；仅持久化保留用户自定义预设，
  // 避免旧版本的内置预设（如 Local vLLM / Claude）从存储里“复活”。
  const custom = saved.filter((p) => !p.id.startsWith('default_'));
  return [...DEFAULT_PRESETS, ...custom];
}

export async function savePresets(presets: Preset[]): Promise<void> {
  await storageSet(STORAGE_KEY, presets);
}

export interface PresetInput {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export async function addPreset(input: PresetInput): Promise<Preset[]> {
  const presets = await loadPresets();
  const next: Preset[] = [...presets, { id: genId(), ...input }];
  await savePresets(next);
  return next;
}

export async function deletePreset(id: string): Promise<Preset[]> {
  const presets = await loadPresets();
  const next = presets.filter((p) => p.id !== id);
  await savePresets(next);
  return next;
}
