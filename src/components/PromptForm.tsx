// src/components/PromptForm.tsx
import { useState } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import type { ChatMessage, ProtocolConfig, ProtocolId } from '@/lib/types';

interface Props {
  protocol: ProtocolId;
  cfg: ProtocolConfig;
  onChange: (cfg: ProtocolConfig) => void;
  streaming: boolean;
  onSend: () => void;
  onCopyCurl: () => Promise<boolean>;
}

const inputCls =
  'w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-sm focus:border-blue-500 focus:outline-none';
const textareaCls = `${inputCls} min-h-[72px] resize-y font-mono`;

export default function PromptForm({
  protocol,
  cfg,
  onChange,
  streaming,
  onSend,
  onCopyCurl,
}: Props) {
  const set = <K extends keyof ProtocolConfig>(key: K, value: ProtocolConfig[K]) =>
    onChange({ ...cfg, [key]: value });

  const [copied, setCopied] = useState(false);

  async function handleCopyCurl() {
    const ok = await onCopyCurl();
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  const [toolsJson, setToolsJson] = useState(() =>
    cfg.tools?.length ? JSON.stringify(cfg.tools, null, 2) : '',
  );

  function handleToolsChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const v = e.target.value;
    setToolsJson(v);
    try {
      const parsed: unknown = JSON.parse(v);
      if (Array.isArray(parsed)) set('tools', parsed as ProtocolConfig['tools']);
      else set('tools', undefined);
    } catch {
      set('tools', undefined); // 无效 JSON 时不发送 tools
    }
  }

  // tools 状态：null=空；>=0=已解析的工具数；-1=无效 JSON 或不是数组
  const toolsCount = (() => {
    const t = toolsJson.trim();
    if (!t) return null;
    try {
      const parsed: unknown = JSON.parse(t);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed.length : -1;
    } catch {
      return -1;
    }
  })();

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-3">
      {protocol === 'chat' && (
        <>
          <label className="block text-xs text-gray-500">
            System Prompt
            <textarea
              className={textareaCls}
              value={cfg.system ?? ''}
              onChange={(e) => set('system', e.target.value)}
              placeholder="你是一个严谨的代码助手。"
            />
          </label>
          <div>
            <label className="block text-xs text-gray-500">Messages</label>
            <div className="space-y-2">
              {(cfg.messages ?? [{ role: 'user', content: '' }]).map((m, i) => (
                <div key={i} className="flex gap-2">
                  <select
                    className="w-28 shrink-0 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
                    value={m.role}
                    onChange={(e) => {
                      const next = [...(cfg.messages ?? [])];
                      next[i] = { ...next[i], role: e.target.value as ChatMessage['role'] };
                      set('messages', next);
                    }}
                  >
                    <option value="user">user</option>
                    <option value="assistant">assistant</option>
                  </select>
                  <input
                    className={inputCls}
                    value={m.content}
                    placeholder="消息内容"
                    onChange={(e) => {
                      const next = [...(cfg.messages ?? [])];
                      next[i] = { ...next[i], content: e.target.value };
                      set('messages', next);
                    }}
                  />
                  <button
                    type="button"
                    className="shrink-0 text-gray-400 hover:text-red-500"
                    onClick={() => {
                      const next = (cfg.messages ?? []).filter((_, idx) => idx !== i);
                      set('messages', next.length ? next : [{ role: 'user', content: '' }]);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700"
                onClick={() =>
                  set('messages', [...(cfg.messages ?? []), { role: 'user', content: '' }])
                }
              >
                <Plus className="h-3 w-3" /> 添加消息
              </button>
            </div>
          </div>
        </>
      )}

      {protocol === 'responses' && (
        <>
          <label className="block text-xs text-gray-500">
            Instructions
            <textarea
              className={textareaCls}
              value={cfg.instructions ?? ''}
              onChange={(e) => set('instructions', e.target.value)}
              placeholder="你是一个严谨的代码助手。"
            />
          </label>
          <label className="block text-xs text-gray-500">
            Input
            <textarea
              className={textareaCls}
              value={typeof cfg.input === 'string' ? cfg.input : ''}
              onChange={(e) => set('input', e.target.value)}
              placeholder="写一段 Python 快速排序代码，并附带推理过程。"
            />
          </label>
          <div className="flex items-center gap-4">
            <label className="text-xs text-gray-500">
              Reasoning Effort
              <select
                className={inputCls}
                value={cfg.reasoningEffort ?? 'medium'}
                onChange={(e) =>
                  set('reasoningEffort', e.target.value as ProtocolConfig['reasoningEffort'])
                }
              >
                <option value="none">none</option>
                <option value="low">low</option>
                <option value="medium">medium</option>
                <option value="high">high</option>
              </select>
            </label>
            <label className="flex items-center gap-1 text-xs text-gray-500">
              <input
                type="checkbox"
                checked={!!cfg.webSearch}
                onChange={(e) => set('webSearch', e.target.checked)}
              />
              web_search
            </label>
          </div>
        </>
      )}

      {protocol === 'messages' && (
        <>
          <label className="block text-xs text-gray-500">
            System
            <textarea
              className={textareaCls}
              value={cfg.system ?? ''}
              onChange={(e) => set('system', e.target.value)}
              placeholder="你是一个严谨的代码助手。"
            />
          </label>
          <label className="block text-xs text-gray-500">
            User Prompt
            <textarea
              className={textareaCls}
              value={cfg.prompt ?? ''}
              onChange={(e) => set('prompt', e.target.value)}
              placeholder="写一段 Python 快速排序代码，并附带推理过程。"
            />
          </label>
          <div className="flex items-center gap-4">
            <label className="text-xs text-gray-500">
              anthropic-version
              <input
                className="w-36 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm font-mono focus:border-blue-500 focus:outline-none"
                value={cfg.anthropicVersion ?? '2023-06-01'}
                onChange={(e) => set('anthropicVersion', e.target.value)}
                placeholder="2023-06-01"
                title="Anthropic Messages API 版本协商头，默认稳定版本 2023-06-01"
              />
            </label>
          </div>
        </>
      )}

      {protocol === 'chat' && (
        <div className="flex items-center gap-4">
          <label className="text-xs text-gray-500">
            Temperature
            <input
              type="number"
              step="0.1"
              min="0"
              max="2"
              className="w-24 rounded-md border border-gray-300 bg-white px-2 py-1 text-sm focus:border-blue-500 focus:outline-none"
              value={cfg.temperature ?? 0.7}
              onChange={(e) => set('temperature', Number(e.target.value))}
            />
          </label>
        </div>
      )}

      {protocol !== 'messages' && (
        <label className="block text-xs text-gray-500">
          Tools (Function Calling, JSON)
          <textarea
            className={`${textareaCls} min-h-[64px]`}
            value={toolsJson}
            onChange={handleToolsChange}
            placeholder='[{"type":"function","name":"get_weather","description":"查询天气","parameters":{"type":"object"}}]'
          />
          {toolsCount === null ? (
            <span className="text-gray-400">留空则请求不带 tools</span>
          ) : toolsCount >= 0 ? (
            <span className="text-emerald-600">✓ 已解析 {toolsCount} 个工具，将随请求发送</span>
          ) : (
            <span className="text-red-500">⚠️ JSON 无效或不是数组，tools 不会发送</span>
          )}
        </label>
      )}

      <div className="flex items-center gap-4">
        <label className="flex items-center gap-1 text-xs text-gray-500">
          <input
            type="checkbox"
            checked={cfg.stream}
            onChange={(e) => set('stream', e.target.checked)}
          />
          流式输出 (Stream)
        </label>
        {protocol === 'messages' && (
          <label className="flex items-center gap-1 text-xs text-gray-500">
            <input
              type="checkbox"
              checked={!!cfg.thinking}
              onChange={(e) => set('thinking', e.target.checked)}
            />
            包含思考链 (Thinking)
          </label>
        )}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onSend}
          disabled={streaming}
          className="flex flex-1 items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {streaming ? '发送中…' : '🚀 发送测试请求'}
        </button>
        <button
          type="button"
          onClick={handleCopyCurl}
          className="flex shrink-0 items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 hover:bg-gray-50"
          title="复制 curl 命令到剪贴板"
        >
          {copied ? (
            <span className="text-emerald-600">✓ 已复制</span>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" /> curl
            </>
          )}
        </button>
      </div>
    </div>
  );
}
