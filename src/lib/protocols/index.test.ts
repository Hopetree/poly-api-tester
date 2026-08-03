// src/lib/protocols/index.test.ts
import { describe, it, expect } from 'vitest';
import { getAdapter, adapters } from './index';

describe('protocol registry', () => {
  it('三个协议齐全', () => {
    expect(adapters.map((a) => a.id)).toEqual(['chat', 'responses', 'messages']);
  });

  it('getAdapter 返回对应适配器', () => {
    expect(getAdapter('responses')?.id).toBe('responses');
    expect(getAdapter('nope' as never)).toBeUndefined();
  });

  it('每个适配器都有标签与端点', () => {
    for (const a of adapters) {
      expect(a.label.length).toBeGreaterThan(0);
      expect(a.endpoint.startsWith('/v1/')).toBe(true);
    }
  });
});
