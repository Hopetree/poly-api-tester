// src/lib/presets.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DEFAULT_PRESETS, loadPresets, savePresets, addPreset, deletePreset } from './presets';

function mockStorage(initial: Record<string, unknown>) {
  const store: Record<string, unknown> = { ...initial };
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: vi.fn(async (keys?: string | string[]) => {
          if (keys === undefined) return { ...store };
          const keysArr = Array.isArray(keys) ? keys : [keys];
          const out: Record<string, unknown> = {};
          for (const k of keysArr) if (k in store) out[k] = store[k];
          return out;
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          Object.assign(store, items);
        }),
        remove: vi.fn(async (keys: string | string[]) => {
          const keysArr = Array.isArray(keys) ? keys : [keys];
          for (const k of keysArr) delete store[k];
        }),
      },
    },
  });
}

beforeEach(() => mockStorage({}));

describe('presets', () => {
  it('内置预设包含两个 DeepSeek 服务', () => {
    const names = DEFAULT_PRESETS.map((p) => p.name);
    expect(names).toEqual(['DeepSeek Official', 'DeepSeek Anthropic']);
    const anthropic = DEFAULT_PRESETS.find((p) => p.name === 'DeepSeek Anthropic');
    expect(anthropic?.baseUrl).toBe('https://api.deepseek.com/anthropic');
  });

  it('loadPresets 无数据时返回内置预设', async () => {
    const presets = await loadPresets();
    expect(presets.length).toBe(DEFAULT_PRESETS.length);
  });

  it('addPreset 持久化并返回新列表', async () => {
    const list = await addPreset({ name: 'My', baseUrl: 'http://x', apiKey: 'k', model: 'm' });
    expect(list.at(-1)?.name).toBe('My');
    expect(list.at(-1)?.id).toBeTruthy();
    const reloaded = await loadPresets();
    expect(reloaded.length).toBe(DEFAULT_PRESETS.length + 1);
  });

  it('deletePreset 删除指定 id', async () => {
    const list = await addPreset({ name: 'Temp', baseUrl: 'http://x', apiKey: 'k', model: 'm' });
    const target = list.find((p) => p.name === 'Temp')!;
    const after = await deletePreset(target.id);
    expect(after.find((p) => p.id === target.id)).toBeUndefined();
  });
});

describe('storage 保存/读取', () => {
  it('savePresets 后 loadPresets 一致', async () => {
    await savePresets([{ id: 'a', name: 'A', baseUrl: 'u', apiKey: '', model: 'm' }]);
    const loaded = await loadPresets();
    expect(loaded[0].name).toBe('A');
  });
});
