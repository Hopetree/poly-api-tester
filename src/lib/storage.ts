// src/lib/storage.ts
/** 基于 chrome.storage.local 的通用读写包装（测试中可注入 mock chrome） */
export async function storageGet<T>(key: string): Promise<T | undefined> {
  const result = await chrome.storage.local.get(key);
  return result[key] as T | undefined;
}

export async function storageSet<T>(key: string, value: T): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}
