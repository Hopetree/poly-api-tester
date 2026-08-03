// src/entrypoints/popup/App.tsx
import { PanelRightOpen } from 'lucide-react';

export default function App() {
  async function openPanel() {
    const win = await chrome.windows.getCurrent();
    const windowId = win.id ?? (await chrome.windows.getLastFocused()).id;
    if (windowId === undefined) return;
    await chrome.sidePanel.open({ windowId });
    window.close();
  }

  return (
    <div className="w-72 p-4">
      <div className="flex items-center gap-2">
        <PanelRightOpen className="h-5 w-5 text-blue-600" />
        <h1 className="text-sm font-semibold text-gray-900">LLM API Multi-Protocol Tester</h1>
      </div>
      <p className="mt-2 text-xs text-gray-500">
        在侧边栏中测试 Chat / Responses / Messages 三种协议。
      </p>
      <button
        type="button"
        onClick={openPanel}
        className="mt-3 w-full rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
      >
        打开侧边栏测试器
      </button>
    </div>
  );
}
