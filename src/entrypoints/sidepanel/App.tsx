// src/entrypoints/sidepanel/App.tsx
import { useEffect, useMemo, useState } from 'react';
import ConfigPanel, { type Config } from '@/components/ConfigPanel';
import ProtocolSelector from '@/components/ProtocolSelector';
import PromptForm from '@/components/PromptForm';
import ResultViewer from '@/components/ResultViewer';
import RawInspector from '@/components/RawInspector';
import DiagnosisPanel from '@/components/DiagnosisPanel';
import { loadPresets, addPreset, updatePreset, deletePreset, type Preset } from '@/lib/presets';
import { getAdapter } from '@/lib/protocols';
import { validateResponsesConfig } from '@/lib/protocols/responses';
import { executeRequest } from '@/lib/request';
import { buildCurlCommand } from '@/lib/curl';
import { runDiagnosis } from '@/lib/diagnosis';
import type {
  BuildResult,
  NormalizedResponse,
  ProtocolConfig,
  ProtocolId,
  StreamEvent,
} from '@/lib/types';

export default function App() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [config, setConfig] = useState<Config>({
    presetId: 'default_deepseek',
    name: 'DeepSeek Official',
    baseUrl: 'https://api.deepseek.com',
    apiKey: '',
    model: 'deepseek-v4-flash',
  });
  const [protocol, setProtocol] = useState<ProtocolId>('chat');
  const [cfg, setCfg] = useState<ProtocolConfig>({
    baseUrl: '',
    apiKey: '',
    model: '',
    stream: true,
    system: '你是一个严谨的代码助手。',
    prompt: '写一段 Python 快速排序代码，并附带推理过程。',
    // Responses API 专用字段，默认值与 system/prompt 对齐，避免直接发送空 payload
    instructions: '你是一个严谨的代码助手。',
    input: '写一段 Python 快速排序代码，并附带推理过程。',
    temperature: 0.7,
    reasoningEffort: 'medium',
    thinking: true,
    anthropicVersion: '2023-06-01',
    // 默认带一个示例工具，方便直接验证工具调用兼容性；留空可取消
    tools: [
      {
        type: 'function',
        name: 'get_weather',
        description: '查询指定城市的实时天气',
        parameters: {
          type: 'object',
          properties: { city: { type: 'string', description: '城市名，如北京' } },
          required: ['city'],
        },
      },
    ],
  });
  const [result, setResult] = useState<NormalizedResponse | null>(null);
  const [build, setBuild] = useState<BuildResult | null>(null);
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [maskKey, setMaskKey] = useState(true);
  const adapter = useMemo(() => getAdapter(protocol)!, [protocol]);

  useEffect(() => {
    loadPresets().then((p) => {
      setPresets(p);
      const first = p[0];
      if (first) {
        setConfig({
          presetId: first.id,
          name: first.name,
          baseUrl: first.baseUrl,
          apiKey: first.apiKey,
          model: first.model,
        });
      }
    });
  }, []);

  // 配置 → ProtocolConfig 同步
  useEffect(() => {
    setCfg((c) => ({
      ...c,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
    }));
  }, [config]);

  function handlePresetSelect(id: string) {
    const p = presets.find((x) => x.id === id);
    if (p) {
      setConfig({
        presetId: p.id,
        name: p.name,
        baseUrl: p.baseUrl,
        apiKey: p.apiKey,
        model: p.model,
      });
    }
  }

  function handleNewPreset() {
    // 进入新建草稿：清空表单，保存时创建新预设
    setConfig({ presetId: '', name: '', baseUrl: '', apiKey: '', model: '' });
  }

  async function handleDuplicatePreset() {
    if (!config.presetId) return;
    // 复制当前配置为一条新预设（含当前未保存的修改），并选中副本供编辑
    const baseName = config.name || config.baseUrl || 'Untitled';
    const next = await addPreset({
      name: `${baseName} 副本`,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
    });
    setPresets(next);
    const created = next[next.length - 1];
    if (created) {
      setConfig({
        presetId: created.id,
        name: created.name,
        baseUrl: created.baseUrl,
        apiKey: created.apiKey,
        model: created.model,
      });
    }
  }

  async function handleSavePreset() {
    const input = {
      name: config.name || config.baseUrl,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
    };
    if (!config.presetId) {
      // 新建草稿 → 创建新预设，并选中它
      const next = await addPreset(input);
      setPresets(next);
      const created = next[next.length - 1];
      if (created) {
        setConfig({
          presetId: created.id,
          name: created.name,
          baseUrl: created.baseUrl,
          apiKey: created.apiKey,
          model: created.model,
        });
      }
    } else {
      // 已有预设 → 原地更新
      const next = await updatePreset(config.presetId, input);
      setPresets(next);
      setConfig({ presetId: config.presetId, ...input });
    }
  }

  async function handleDeletePreset(id: string) {
    const next = await deletePreset(id);
    setPresets(next);
    // 删除的正好是当前选中的预设时，回退到剩余列表的第一个
    if (id === config.presetId && next.length) {
      const first = next[0];
      setConfig({
        presetId: first.id,
        name: first.name,
        baseUrl: first.baseUrl,
        apiKey: first.apiKey,
        model: first.model,
      });
    }
  }

  async function handleCopyCurl(): Promise<boolean> {
    if (!config.baseUrl.trim()) return false;
    const buildResult = adapter.buildRequest(cfg);
    const curl = buildCurlCommand(buildResult, { stream: cfg.stream });
    try {
      await navigator.clipboard.writeText(curl);
      return true;
    } catch {
      return false;
    }
  }

  async function handleSend() {
    if (!config.baseUrl.trim() || isStreaming) return;
    // 客户端前置校验：Responses API 要求 input 与 instructions 至少其一
    if (protocol === 'responses') {
      const validationError = validateResponsesConfig(cfg);
      if (validationError) {
        setResult({
          status: 0,
          statusText: 'Validation Error',
          headers: {},
          rawBody: '',
          outputText: '',
          thinking: [],
          errorMessage: validationError,
          total: 0,
        });
        return;
      }
    }
    const buildResult = adapter.buildRequest(cfg);
    setBuild(buildResult);
    setResult(null);
    setEvents([]);
    setIsStreaming(true);
    try {
      const res = await executeRequest(buildResult, adapter, cfg.stream, (ev) => {
        setEvents((prev) => [...prev, ev]);
      });
      setResult(res);
    } catch (err) {
      setResult({
        status: 0,
        statusText: 'Network Error',
        headers: {},
        rawBody: '',
        outputText: '',
        thinking: [],
        errorMessage:
          err instanceof Error ? `${err.message}（请检查 CORS / 网络 / 地址）` : String(err),
        total: 0,
      });
    } finally {
      setIsStreaming(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col gap-3 bg-gray-50 p-3 text-gray-900">
      <header className="flex items-center justify-between">
        <h1 className="text-base font-bold">🚀 LLM API Multi-Protocol Tester</h1>
        <label className="flex items-center gap-1 text-[10px] text-gray-500">
          <input type="checkbox" checked={maskKey} onChange={(e) => setMaskKey(e.target.checked)} />
          打码 Key
        </label>
      </header>

      <ConfigPanel
        config={config}
        presets={presets}
        onConfigChange={setConfig}
        onPresetSelect={handlePresetSelect}
        onSavePreset={handleSavePreset}
        onNewPreset={handleNewPreset}
        onDuplicatePreset={handleDuplicatePreset}
        onDeletePreset={handleDeletePreset}
      />

      <ProtocolSelector
        value={protocol}
        onChange={(id) => {
          setProtocol(id);
          setResult(null);
          setEvents([]);
        }}
      />

      <PromptForm
        protocol={protocol}
        cfg={cfg}
        onChange={setCfg}
        streaming={isStreaming}
        onSend={handleSend}
        onCopyCurl={handleCopyCurl}
      />

      <ResultViewer result={result} streamingEvents={events} isStreaming={isStreaming} />

      <DiagnosisPanel onRun={() => runDiagnosis(adapter, cfg)} />

      <RawInspector build={build} result={result} maskKey={maskKey} />
    </div>
  );
}
