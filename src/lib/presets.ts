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
const HIDDEN_DEFAULTS_KEY = 'hiddenDefaultPresets';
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

async function getHiddenDefaults(): Promise<string[]> {
  return (await storageGet<string[]>(HIDDEN_DEFAULTS_KEY)) ?? [];
}

/**
 * 返回当前可见的预设列表：
 * - 内置预设（id 以 default_ 开头）始终以代码当前值为准，但用户删除过的会被隐藏
 * - 存储中仅持久化用户自定义预设
 */
export async function loadPresets(): Promise<Preset[]> {
  const saved = await storageGet<Preset[]>(STORAGE_KEY);
  const hidden = await getHiddenDefaults();
  const custom = (saved ?? []).filter((p) => !p.id.startsWith('default_'));
  const visibleDefaults = DEFAULT_PRESETS.filter((d) => !hidden.includes(d.id));
  return [...visibleDefaults, ...custom];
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
  const current = await loadPresets();
  const custom = current.filter((p) => !p.id.startsWith('default_'));
  await savePresets([...custom, { id: genId(), ...input }]);
  return loadPresets();
}

export async function deletePreset(id: string): Promise<Preset[]> {
  if (id.startsWith('default_')) {
    // 删除内置预设 = 持久化记录其 id 为「已隐藏」
    const hidden = await getHiddenDefaults();
    if (!hidden.includes(id)) {
      await storageSet(HIDDEN_DEFAULTS_KEY, [...hidden, id]);
    }
    return loadPresets();
  }
  const saved = (await storageGet<Preset[]>(STORAGE_KEY)) ?? [];
  await savePresets(saved.filter((p) => p.id !== id));
  return loadPresets();
}
