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
    id: 'default_vllm',
    name: 'Local vLLM',
    baseUrl: 'http://localhost:8000',
    apiKey: '',
    model: 'Qwen/Qwen2.5-7B-Instruct',
  },
  {
    id: 'default_claude',
    name: 'Claude Official',
    baseUrl: 'https://api.anthropic.com',
    apiKey: '',
    model: 'claude-sonnet-5',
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
  return saved && saved.length ? saved : DEFAULT_PRESETS;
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
