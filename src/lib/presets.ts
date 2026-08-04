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
const OVERRIDES_KEY = 'presetOverrides'; // { [defaultId]: Preset } — 内置预设被编辑后的覆盖值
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

async function getOverrides(): Promise<Record<string, Preset>> {
  return (await storageGet<Record<string, Preset>>(OVERRIDES_KEY)) ?? {};
}

/**
 * 返回当前可见的预设列表：
 * - 内置预设（id 以 default_ 开头）以代码当前值为基础，叠加用户编辑保存的覆盖值；
 *   被删除过的（记入 hiddenDefaultPresets）不再显示
 * - 存储中仅持久化用户自定义预设
 */
export async function loadPresets(): Promise<Preset[]> {
  const custom = (await storageGet<Preset[]>(STORAGE_KEY)) ?? [];
  const hidden = await getHiddenDefaults();
  const overrides = await getOverrides();
  const visibleDefaults = DEFAULT_PRESETS.map((d) => overrides[d.id] ?? d).filter(
    (d) => !hidden.includes(d.id),
  );
  return [...visibleDefaults, ...custom.filter((p) => !p.id.startsWith('default_'))];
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

/** 新增一条自定义预设（新建流程） */
export async function addPreset(input: PresetInput): Promise<Preset[]> {
  const custom = (await storageGet<Preset[]>(STORAGE_KEY)) ?? [];
  await storageSet(STORAGE_KEY, [...custom, { id: genId(), ...input }]);
  return loadPresets();
}

/** 原地更新已有预设：内置 → 写 override；自定义 → 更新存储中的对应记录 */
export async function updatePreset(id: string, input: PresetInput): Promise<Preset[]> {
  if (id.startsWith('default_')) {
    const overrides = await getOverrides();
    await storageSet(OVERRIDES_KEY, { ...overrides, [id]: { id, ...input } });
    return loadPresets();
  }
  const custom = (await storageGet<Preset[]>(STORAGE_KEY)) ?? [];
  await storageSet(
    STORAGE_KEY,
    custom.map((p) => (p.id === id ? { id, ...input } : p)),
  );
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
