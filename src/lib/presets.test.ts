// src/lib/presets.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  DEFAULT_PRESETS,
  loadPresets,
  savePresets,
  addPreset,
  updatePreset,
  deletePreset,
} from './presets';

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

  it('存储中的旧内置预设不复活，自定义预设保留', async () => {
    mockStorage({
      presets: [
        { id: 'default_vllm', name: 'Local vLLM', baseUrl: 'http://x', apiKey: '', model: 'm' },
        {
          id: 'default_claude',
          name: 'Claude Official',
          baseUrl: 'https://x',
          apiKey: '',
          model: 'm',
        },
        { id: 'preset_1', name: 'My Preset', baseUrl: 'http://y', apiKey: 'k', model: 'm' },
      ],
    });
    const presets = await loadPresets();
    expect(presets.map((p) => p.id)).toEqual([...DEFAULT_PRESETS.map((p) => p.id), 'preset_1']);
    expect(presets.some((p) => p.id === 'default_vllm')).toBe(false);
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

  it('删除内置预设后持久隐藏，且不误删其它内置预设', async () => {
    const target = DEFAULT_PRESETS[1]; // DeepSeek Anthropic
    const after = await deletePreset(target.id);
    expect(after.find((p) => p.id === target.id)).toBeUndefined();
    expect(after.find((p) => p.id === DEFAULT_PRESETS[0].id)).toBeTruthy();
    // 持久化验证：重新加载仍隐藏
    const reloaded = await loadPresets();
    expect(reloaded.find((p) => p.id === target.id)).toBeUndefined();
  });

  it('updatePreset 自定义预设原地更新，不新建记录', async () => {
    const list = await addPreset({ name: 'My', baseUrl: 'http://x', apiKey: 'k', model: 'm' });
    const target = list.find((p) => p.name === 'My')!;
    const after = await updatePreset(target.id, {
      name: 'My2',
      baseUrl: 'http://y',
      apiKey: '',
      model: 'm2',
    });
    expect(after.length).toBe(list.length); // 数量不变
    const updated = after.find((p) => p.id === target.id)!;
    expect(updated).toMatchObject({ name: 'My2', baseUrl: 'http://y', model: 'm2' });
  });

  it('updatePreset 内置预设写 override，重载后仍生效', async () => {
    const target = DEFAULT_PRESETS[0];
    const after = await updatePreset(target.id, {
      name: 'DS Custom',
      baseUrl: 'https://ds-custom',
      apiKey: 'sk-1',
      model: 'deepseek-custom',
    });
    expect(after.length).toBe(DEFAULT_PRESETS.length); // 没有新增
    expect(after.find((p) => p.id === target.id)).toMatchObject({
      baseUrl: 'https://ds-custom',
      apiKey: 'sk-1',
    });
    // 持久化验证
    const reloaded = await loadPresets();
    expect(reloaded.find((p) => p.id === target.id)?.baseUrl).toBe('https://ds-custom');
  });
});

describe('storage 保存/读取', () => {
  it('savePresets 后 loadPresets 保留自定义预设', async () => {
    await savePresets([{ id: 'a', name: 'A', baseUrl: 'u', apiKey: '', model: 'm' }]);
    const loaded = await loadPresets();
    expect(loaded.find((p) => p.id === 'a')?.name).toBe('A');
    expect(loaded.length).toBe(DEFAULT_PRESETS.length + 1);
  });
});
