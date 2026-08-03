# LLM API Multi-Protocol Tester 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个 Chrome 扩展，用于测试 Chat Completions / Responses / Messages 三种 LLM API 协议的兼容性，含流式输出、思维链展示、原始报文 Inspector 与兼容性报告。

**Architecture:** WXT + React + TS + Tailwind。三种协议各自实现 `ProtocolAdapter` 接口（buildRequest / parseNonStreaming / parseStreamEvent），UI 完全复用；请求在 sidepanel 页面直接 `fetch`（`<all_urls>` host 权限免 CORS）；SSE 由 `sse.ts` 解析为归一化 `StreamEvent`。

**Tech Stack:** WXT ^0.19, React 18, TypeScript 5.5, Tailwind 3.4, Vitest 2, lucide-react。

**参考设计文档:** `docs/superpowers/specs/2026-08-03-llm-api-tester-design.md`

**约定:** 所有请求头/模型名等在 `src/lib/protocols/` 三个文件中各自定义；`src/lib/types.ts` 提供统一类型；`@/*` 别名指向 `./src/*`（template 已配置）。

---

## 文件结构总览

```
src/
├── entrypoints/
│   ├── background.ts          # (模板已有，改造) 安装时 setPanelBehavior
│   ├── popup/                 # (模板已有，改造) 迷你入口 → 打开侧边栏
│   └── sidepanel/             # (新建) 主界面
│       ├── index.html
│       ├── main.tsx
│       └── App.tsx
├── styles/globals.css         # (模板已有，微调)
├── components/
│   ├── ConfigPanel.tsx
│   ├── ProtocolSelector.tsx
│   ├── PromptForm.tsx
│   ├── ResultViewer.tsx
│   ├── StreamOutput.tsx
│   ├── RawInspector.tsx
│   └── CompatibilityReport.tsx
└── lib/
    ├── types.ts
    ├── sse.ts
    ├── request.ts
    ├── storage.ts
    ├── presets.ts
    └── protocols/
        ├── index.ts
        ├── chatCompletions.ts
        ├── responses.ts
        └── messages.ts
```

---

## Task 0: 脚手架项目（bootstrapping-extension）

**Files:** 全项目

- [ ] **Step 1: 复制模板并变量替换**

```bash
# 从技能模板复制到项目根目录（目标目录已是空项目目录）
cp -r /Users/leizhu/.claude/skills/bootstrapping-extension/assets/template/. \
      /Users/leizhu/Documents/Develop/github/poly-api-tester/

# 替换占位符
# {{PACKAGE_NAME}}        → poly-api-tester
# {{EXTENSION_VERSION}}   → 0.0.1
# {{EXTENSION_DESCRIPTION}} → 验证 Chat Completions / Responses / Messages 三种 LLM API 的兼容性
# {{EXTENSION_NAME}}      → LLM API Multi-Protocol Tester
# {{ICON_MODE}}           → lucide
```

用 sed 批量替换 package.json / wxt.config.ts / README.md / popup/App.tsx / popup/index.html 中的占位符；删除 App.tsx 中 `{{#if emoji}}` 分支，保留 Lucide 分支（`{{else}}` 与 `{{/if}}` 标记本身也要删掉）。

- [ ] **Step 2: 安装依赖**

```bash
cd /Users/leizhu/Documents/Develop/github/poly-api-tester
npm install
```
Expected: `npm install` 成功，`postinstall` 触发 `wxt prepare`。

- [ ] **Step 3: 生成图标** — 设计 `public/icons/icon.svg`（API 测试器：圆角方块背景 + 高对比「闪电/请求箭头」图形），运行 `node scripts/generate-icons.mjs`。

- [ ] **Step 4: 初始化 git 与 husky**

```bash
git init
git add -A
git commit -m "chore(init): initialize browser extension LLM API Multi-Protocol Tester

WXT + React + Tailwind CSS
Icon strategy: lucide"
npx husky init
```

- [ ] **Step 5: 验证脚手架可构建**

```bash
npm run build
npm run type-check
npm run test
```
Expected: 三条均成功，`dist/poly-api-tester/` 生成。

---

## Task 1: 统一类型定义

**Files:**
- Create: `src/lib/types.ts`

- [ ] **Step 1: 创建 `src/lib/types.ts`**（纯类型，无测试）

```ts
export type ProtocolId = 'chat' | 'responses' | 'messages';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ToolDef {
  type: 'function';
  name: string;
  description: string;
  parameters?: Record<string, unknown>; // JSON Schema
}

export interface ProtocolConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  stream: boolean;
  // Chat Completions
  system?: string;
  temperature?: number;
  // Chat + Messages 共享的会话消息（仅 user/assistant，system 单独字段）
  messages?: ChatMessage[];
  // Chat Completions 工具
  tools?: ToolDef[];
  // Responses API
  instructions?: string;
  input?: string | Record<string, unknown>[];
  reasoningEffort?: 'none' | 'low' | 'medium' | 'high';
  webSearch?: boolean;
  // Messages API
  thinking?: boolean;
  thinkingBudget?: number;
  anthropicVersion?: string;
  maxTokens?: number;
}

export interface BuildResult {
  url: string;
  method: 'POST';
  headers: Record<string, string>;
  body: unknown;
}

export type StreamEventType =
  | 'reasoning_delta'
  | 'output_delta'
  | 'tool_call_delta'
  | 'tool_call_start'
  | 'done'
  | 'error'
  | 'raw';

export interface StreamEvent {
  type: StreamEventType;
  delta?: string;
  payload?: unknown;
}

export interface NormalizedResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  rawBody: string; // 流式：拼接的原始 data: 行；非流式：原始 JSON 文本
  outputText: string;
  thinking: string[];
  total?: number; // 总耗时 ms（request.ts 填充）
  ttft?: number; // 首字节/首事件耗时 ms（request.ts 填充）
  usage?: Record<string, unknown>;
  toolCalls?: unknown[];
  events?: StreamEvent[]; // 仅流式
  errorMessage?: string; // 提取的 provider error message
}

export interface ProtocolAdapter {
  id: ProtocolId;
  label: string;
  endpoint: string; // 相对路径，如 '/v1/chat/completions'
  buildRequest(cfg: ProtocolConfig): BuildResult;
  parseNonStreaming(body: unknown): Omit<
    NormalizedResponse,
    'status' | 'statusText' | 'headers' | 'rawBody'
  >;
  parseStreamEvent(raw: unknown): StreamEvent[];
  // 从非 2xx body 提取可读错误信息；返回 null 表示无法识别
  extractError(body: unknown): string | null;
}
```

- [ ] **Step 2: 运行 type-check 确认无错误**

```bash
npm run type-check
```
Expected: 通过。

- [ ] **Step 3: Commit**

```bash
git add src/lib/types.ts
git commit -m "feat(lib): define unified protocol types"
```

---

## Task 2: SSE 流解析器

**Files:**
- Create: `src/lib/sse.ts`
- Test: `src/lib/sse.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/lib/sse.test.ts
import { describe, it, expect } from 'vitest';
import { iterSSEStream, parseDataLine } from './sse';

function toStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      chunks.forEach((c) => controller.enqueue(encoder.encode(c)));
      controller.close();
    },
  });
}

async function collect(chunks: string[]): Promise<string[]> {
  const out: string[] = [];
  for await (const d of iterSSEStream(toStream(chunks))) out.push(d);
  return out;
}

describe('parseDataLine', () => {
  it('提取 data: 前缀内容', () => {
    expect(parseDataLine('data: {"a":1}')).toBe('{"a":1}');
    expect(parseDataLine('event: x\ndata: hello')).toBe('hello');
    expect(parseDataLine('data:  {"a":1}')).toBe('{"a":1}'); // 前导空格
    expect(parseDataLine(': comment\ndata: x')).toBe('x');
    expect(parseDataLine('data: [DONE]')).toBe('[DONE]');
  });
});

describe('iterSSEStream', () => {
  it('逐条产出完整 data 块', async () => {
    const out = await collect(['data: {"a":1}\n\ndata: {"b":2}\n\n']);
    expect(out).toEqual(['{"a":1}', '{"b":2}']);
  });

  it('处理跨块粘连（同一事件被分到多个 chunk）', async () => {
    const out = await collect([
      'data: {"a":',
      '1}\n\ndata: {"b"',
      ':2}\n\n',
    ]);
    expect(out).toEqual(['{"a":1}', '{"b":2}']);
  });

  it('处理无尾换行的事件', async () => {
    const out = await collect(['data: {"a":1}\n\n']);
    expect(out).toEqual(['{"a":1}']);
  });

  it('忽略非 data 行', async () => {
    const out = await collect(['event: delta\ndata: x\n\n']);
    expect(out).toEqual(['x']);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lib/sse.test.ts`
Expected: FAIL — `Cannot find module './sse'`.

- [ ] **Step 3: 实现 `src/lib/sse.ts`**

```ts
// src/lib/sse.ts

/** 从 SSE 块中提取 data: 行的值；无 data 行返回 null */
export function parseDataLine(block: string): string | null {
  const lines = block.split('\n');
  const dataLine = lines.find((l) => l.startsWith('data:'));
  if (!dataLine) return null;
  return dataLine.slice(5).trimStart();
}

/**
 * 将 ReadableStream 的字节流逐块解码，按 \n\n 切分 SSE 事件块，
 * 逐个 yield 出 data: 行的原始字符串。
 */
export async function* iterSSEStream(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const data = parseDataLine(block);
        if (data !== null) yield data;
      }
    }
    // 冲刷剩余缓冲（无尾换行）
    if (buffer.trim()) {
      const data = parseDataLine(buffer);
      if (data !== null) yield data;
    }
  } finally {
    reader.releaseLock();
  }
}

/** 尝试把 data 字符串解析为 JSON；失败返回 null */
export function tryParseJSON(data: string): unknown | null {
  if (data === '[DONE]') return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/lib/sse.test.ts`
Expected: PASS（4 组）。

- [ ] **Step 5: Commit**

```bash
git add src/lib/sse.ts src/lib/sse.test.ts
git commit -m "feat(lib): add SSE stream parser"
```

---

## Task 3: Chat Completions 协议适配器

**Files:**
- Create: `src/lib/protocols/chatCompletions.ts`
- Test: `src/lib/protocols/chatCompletions.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/lib/protocols/chatCompletions.test.ts
import { describe, it, expect } from 'vitest';
import { chatCompletionsAdapter } from './chatCompletions';

const cfg = {
  baseUrl: 'https://api.deepseek.com',
  apiKey: 'sk-test',
  model: 'deepseek-v4-flash',
  stream: false,
  system: '你是一个严谨的代码助手。',
  prompt: '写一段快排',
  temperature: 0.7,
};

describe('chatCompletions buildRequest', () => {
  it('构造正确的 URL / headers / body', () => {
    const r = chatCompletionsAdapter.buildRequest(cfg);
    expect(r.url).toBe('https://api.deepseek.com/v1/chat/completions');
    expect(r.headers.Authorization).toBe('Bearer sk-test');
    expect(r.headers['Content-Type']).toBe('application/json');
    expect(r.body).toMatchObject({
      model: 'deepseek-v4-flash',
      stream: false,
      temperature: 0.7,
    });
    const msgs = (r.body as { messages: { role: string }[] }).messages;
    expect(msgs).toHaveLength(2);
    expect(msgs[0].role).toBe('system');
    expect(msgs[1].role).toBe('user');
  });

  it('去除 baseUrl 末尾斜杠；支持显式 messages', () => {
    const r = chatCompletionsAdapter.buildRequest({
      ...cfg,
      baseUrl: 'http://localhost:8000/',
      messages: [{ role: 'user', content: 'hi' }],
    });
    expect(r.url).toBe('http://localhost:8000/v1/chat/completions');
    const msgs = (r.body as { messages: { role: string }[] }).messages;
    expect(msgs).toHaveLength(1);
    expect(msgs[0].role).toBe('user');
  });

  it('带 tools 时转换为 function 定义', () => {
    const r = chatCompletionsAdapter.buildRequest({
      ...cfg,
      tools: [{ type: 'function', name: 'get_weather', description: '查询天气' }],
    });
    const tools = (r.body as { tools: { type: string }[] }).tools;
    expect(tools[0]).toMatchObject({
      type: 'function',
      function: { name: 'get_weather', description: '查询天气' },
    });
  });
});

describe('chatCompletions parseNonStreaming', () => {
  it('解析正常文本 + usage', () => {
    const body = {
      choices: [{ message: { content: 'hello', role: 'assistant' }, finish_reason: 'stop' }],
      usage: { total_tokens: 10 },
    };
    const r = chatCompletionsAdapter.parseNonStreaming(body);
    expect(r.outputText).toBe('hello');
    expect(r.usage).toEqual({ total_tokens: 10 });
    expect(r.toolCalls).toBeUndefined();
  });

  it('解析 reasoning_content 为思维链', () => {
    const body = {
      choices: [
        { message: { content: 'result', reasoning_content: 'let me think' }, finish_reason: 'stop' },
      ],
    };
    const r = chatCompletionsAdapter.parseNonStreaming(body);
    expect(r.outputText).toBe('result');
    expect(r.thinking).toEqual(['let me think']);
  });

  it('解析 tool_calls', () => {
    const body = {
      choices: [
        {
          message: {
            content: null,
            tool_calls: [{ id: 'call_1', function: { name: 'get_weather', arguments: '{}' } }],
          },
          finish_reason: 'tool_calls',
        },
      ],
    };
    const r = chatCompletionsAdapter.parseNonStreaming(body);
    expect(r.toolCalls).toHaveLength(1);
    expect(r.outputText).toBe('');
  });
});

describe('chatCompletions parseStreamEvent', () => {
  it('归一化 reasoning / content / done', () => {
    const events = chatCompletionsAdapter.parseStreamEvent({
      choices: [{ delta: { reasoning_content: 'th' }, finish_reason: null }],
    });
    expect(events).toEqual([
      { type: 'reasoning_delta', delta: 'th' },
    ]);
    const out = chatCompletionsAdapter.parseStreamEvent({
      choices: [{ delta: { content: 'he' }, finish_reason: null }],
    });
    expect(out[0]).toEqual({ type: 'output_delta', delta: 'he' });
    const done = chatCompletionsAdapter.parseStreamEvent({
      choices: [{ delta: {}, finish_reason: 'stop' }],
    });
    expect(done).toEqual([{ type: 'done' }]);
  });
});

describe('chatCompletions extractError', () => {
  it('提取 error.message', () => {
    expect(chatCompletionsAdapter.extractError({ error: { message: 'bad' } })).toBe('bad');
    expect(chatCompletionsAdapter.extractError({})).toBeNull();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lib/protocols/chatCompletions.test.ts`
Expected: FAIL — module not found。

- [ ] **Step 3: 实现 `src/lib/protocols/chatCompletions.ts`**

```ts
// src/lib/protocols/chatCompletions.ts
import type {
  BuildResult,
  ChatMessage,
  ProtocolAdapter,
  ProtocolConfig,
  StreamEvent,
} from '../types';

const ENDPOINT = '/v1/chat/completions';

export const chatCompletionsAdapter: ProtocolAdapter = {
  id: 'chat',
  label: 'Chat Completions',
  endpoint: ENDPOINT,

  buildRequest(cfg: ProtocolConfig): BuildResult {
    const base = cfg.baseUrl.replace(/\/+$/, '');
    // 显式提供 messages 时原样使用（用户自行包含 system）；否则由 system + prompt 组装
    const messages: ChatMessage[] = cfg.messages?.length
      ? [...cfg.messages]
      : [
          ...(cfg.system?.trim() ? [{ role: 'system', content: cfg.system }] : []),
          ...(cfg.prompt?.trim() ? [{ role: 'user', content: cfg.prompt }] : []),
        ];
    const body: Record<string, unknown> = {
      model: cfg.model,
      messages,
      stream: cfg.stream,
    };
    if (cfg.temperature != null) body.temperature = cfg.temperature;
    if (cfg.tools?.length) {
      body.tools = cfg.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }
    return {
      url: `${base}${ENDPOINT}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body,
    };
  },

  parseNonStreaming(body: unknown) {
    const b = body as {
      choices?: { message?: { content?: string | null; reasoning_content?: string; tool_calls?: unknown[] } }[];
      usage?: Record<string, unknown>;
    };
    const message = b.choices?.[0]?.message;
    const outputText = typeof message?.content === 'string' ? message.content : '';
    const thinking = message?.reasoning_content ? [String(message.reasoning_content)] : [];
    return {
      outputText,
      thinking,
      usage: b.usage,
      toolCalls: message?.tool_calls,
    };
  },

  parseStreamEvent(raw: unknown): StreamEvent[] {
    const b = raw as {
      choices?: { delta?: { content?: string; reasoning_content?: string; tool_calls?: unknown[] }; finish_reason?: string | null }[];
    };
    const choice = b.choices?.[0];
    if (!choice) return [];
    const delta = choice.delta ?? {};
    const events: StreamEvent[] = [];
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      events.push({ type: 'reasoning_delta', delta: delta.reasoning_content });
    }
    if (typeof delta.content === 'string' && delta.content) {
      events.push({ type: 'output_delta', delta: delta.content });
    }
    if (Array.isArray(delta.tool_calls) && delta.tool_calls.length) {
      events.push({ type: 'tool_call_delta', delta: '', payload: delta.tool_calls });
    }
    if (choice.finish_reason) events.push({ type: 'done' });
    return events;
  },

  extractError(body: unknown): string | null {
    if (body && typeof body === 'object' && 'error' in body) {
      const err = (body as { error: { message?: string } }).error;
      return err?.message ?? JSON.stringify(err) ?? null;
    }
    return null;
  },
};
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/lib/protocols/chatCompletions.test.ts`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add src/lib/protocols/chatCompletions.ts src/lib/protocols/chatCompletions.test.ts
git commit -m "feat(lib): add chat completions protocol adapter"
```

---

## Task 4: Responses API 协议适配器

**Files:**
- Create: `src/lib/protocols/responses.ts`
- Test: `src/lib/protocols/responses.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/lib/protocols/responses.test.ts
import { describe, it, expect } from 'vitest';
import { responsesAdapter } from './responses';

const cfg = {
  baseUrl: 'https://api.openai.com',
  apiKey: 'sk-x',
  model: 'gpt-4o',
  stream: false,
  instructions: '你是助手',
  input: 'hello',
  reasoningEffort: 'medium' as const,
  webSearch: true,
};

describe('responses buildRequest', () => {
  it('构造 body 含 instructions / input / reasoning / web_search', () => {
    const r = responsesAdapter.buildRequest(cfg);
    expect(r.url).toBe('https://api.openai.com/v1/responses');
    expect(r.body).toMatchObject({
      model: 'gpt-4o',
      stream: false,
      instructions: '你是助手',
      input: 'hello',
      reasoning: { effort: 'medium' },
      tools: [{ type: 'web_search_preview' }],
    });
  });

  it('reasoningEffort=none 时不携带 reasoning 字段', () => {
    const r = responsesAdapter.buildRequest({ ...cfg, reasoningEffort: 'none' });
    expect((r.body as Record<string, unknown>).reasoning).toBeUndefined();
  });

  it('custom 工具转为 function 定义', () => {
    const r = responsesAdapter.buildRequest({
      ...cfg,
      webSearch: false,
      tools: [{ type: 'function', name: 'apply_patch', description: '应用补丁', parameters: { type: 'object' } }],
    });
    const tools = (r.body as { tools: unknown[] }).tools;
    expect(tools[0]).toMatchObject({ type: 'function', name: 'apply_patch' });
  });

  it('input 为数组时原样传递', () => {
    const r = responsesAdapter.buildRequest({ ...cfg, input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }] });
    expect(r.body).toMatchObject({ input: [{ type: 'message' }] });
  });
});

describe('responses parseNonStreaming', () => {
  it('聚合 reasoning 与 output_text', () => {
    const body = {
      output: [
        { type: 'reasoning', summary: [{ type: 'summary_text', text: 'think A' }] },
        { type: 'message', content: [{ type: 'output_text', text: 'answer' }] },
      ],
      usage: { total_tokens: 5 },
    };
    const r = responsesAdapter.parseNonStreaming(body);
    expect(r.outputText).toBe('answer');
    expect(r.thinking).toEqual(['think A']);
    expect(r.usage).toEqual({ total_tokens: 5 });
  });

  it('解析 function_call 到 toolCalls', () => {
    const body = {
      output: [
        { type: 'function_call', name: 'apply_patch', arguments: '{}', call_id: 'c1' },
      ],
    };
    const r = responsesAdapter.parseNonStreaming(body);
    expect(r.toolCalls).toHaveLength(1);
  });
});

describe('responses parseStreamEvent', () => {
  it('归一化 reasoning / output / function_call / done', () => {
    expect(
      responsesAdapter.parseStreamEvent({ type: 'response.reasoning_text.delta', delta: 'th' }),
    ).toEqual([{ type: 'reasoning_delta', delta: 'th' }]);
    expect(
      responsesAdapter.parseStreamEvent({ type: 'response.output_text.delta', delta: 'he' }),
    ).toEqual([{ type: 'output_delta', delta: 'he' }]);
    expect(
      responsesAdapter.parseStreamEvent({ type: 'response.function_call_arguments.delta', delta: '{}' }),
    ).toEqual([{ type: 'tool_call_delta', delta: '{}' }]);
    expect(
      responsesAdapter.parseStreamEvent({ type: 'response.output_item.added', output_index: 0, item: { type: 'function_call', name: 'x' } }),
    ).toEqual([{ type: 'tool_call_start', payload: { type: 'function_call', name: 'x' } }]);
    expect(
      responsesAdapter.parseStreamEvent({ type: 'response.completed' }),
    ).toEqual([{ type: 'done' }]);
    expect(
      responsesAdapter.parseStreamEvent({ type: 'response.failed', response: { error: { message: 'boom' } } }),
    ).toEqual([{ type: 'error', delta: 'boom' }]);
  });

  it('未知事件类型不产生事件', () => {
    expect(responsesAdapter.parseStreamEvent({ type: 'response.created' })).toEqual([]);
  });
});

describe('responses extractError', () => {
  it('提取 error.message', () => {
    expect(responsesAdapter.extractError({ error: { message: 'bad' } })).toBe('bad');
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lib/protocols/responses.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 `src/lib/protocols/responses.ts`**

```ts
// src/lib/protocols/responses.ts
import type {
  BuildResult,
  ProtocolAdapter,
  ProtocolConfig,
  StreamEvent,
} from '../types';

const ENDPOINT = '/v1/responses';

export const responsesAdapter: ProtocolAdapter = {
  id: 'responses',
  label: 'Responses API',
  endpoint: ENDPOINT,

  buildRequest(cfg: ProtocolConfig): BuildResult {
    const base = cfg.baseUrl.replace(/\/+$/, '');
    const body: Record<string, unknown> = {
      model: cfg.model,
      stream: cfg.stream,
    };
    if (cfg.instructions) body.instructions = cfg.instructions;
    if (cfg.input !== undefined && cfg.input !== '') body.input = cfg.input;
    if (cfg.reasoningEffort && cfg.reasoningEffort !== 'none') {
      body.reasoning = { effort: cfg.reasoningEffort };
    }
    const tools: unknown[] = [];
    if (cfg.webSearch) tools.push({ type: 'web_search_preview' });
    if (cfg.tools?.length) {
      tools.push(
        ...cfg.tools.map((t) => ({
          type: 'function',
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        })),
      );
    }
    if (tools.length) body.tools = tools;
    return {
      url: `${base}${ENDPOINT}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body,
    };
  },

  parseNonStreaming(body: unknown) {
    const b = body as {
      output?: Array<Record<string, unknown>>;
      usage?: Record<string, unknown>;
    };
    const outputText: string[] = [];
    const thinking: string[] = [];
    const toolCalls: unknown[] = [];
    for (const item of b.output ?? []) {
      if (item.type === 'reasoning' && Array.isArray(item.summary)) {
        for (const s of item.summary as Array<{ text?: string }>) {
          if (typeof s.text === 'string') thinking.push(s.text);
        }
      } else if (item.type === 'message' && Array.isArray(item.content)) {
        for (const c of item.content as Array<{ type?: string; text?: string }>) {
          if (c.type === 'output_text' && typeof c.text === 'string') outputText.push(c.text);
        }
      } else if (item.type === 'function_call') {
        toolCalls.push(item);
      }
    }
    return { outputText: outputText.join(''), thinking, usage: b.usage, toolCalls };
  },

  parseStreamEvent(raw: unknown): StreamEvent[] {
    const ev = raw as { type?: string; delta?: string; item?: Record<string, unknown>; response?: { error?: { message?: string } } };
    switch (ev.type) {
      case 'response.reasoning_text.delta':
        return ev.delta ? [{ type: 'reasoning_delta', delta: ev.delta }] : [];
      case 'response.output_text.delta':
        return ev.delta ? [{ type: 'output_delta', delta: ev.delta }] : [];
      case 'response.function_call_arguments.delta':
        return ev.delta ? [{ type: 'tool_call_delta', delta: ev.delta }] : [];
      case 'response.output_item.added':
        return [{ type: 'tool_call_start', payload: ev.item }];
      case 'response.completed':
        return [{ type: 'done' }];
      case 'response.failed':
        return [{ type: 'error', delta: ev.response?.error?.message ?? 'response failed' }];
      default:
        return [];
    }
  },

  extractError(body: unknown): string | null {
    if (body && typeof body === 'object' && 'error' in body) {
      const err = (body as { error: { message?: string } }).error;
      return err?.message ?? JSON.stringify(err) ?? null;
    }
    return null;
  },
};
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/lib/protocols/responses.test.ts`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add src/lib/protocols/responses.ts src/lib/protocols/responses.test.ts
git commit -m "feat(lib): add responses protocol adapter"
```

---

## Task 5: Messages API 协议适配器

**Files:**
- Create: `src/lib/protocols/messages.ts`
- Test: `src/lib/protocols/messages.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/lib/protocols/messages.test.ts
import { describe, it, expect } from 'vitest';
import { messagesAdapter } from './messages';

const cfg = {
  baseUrl: 'https://api.anthropic.com',
  apiKey: 'sk-ant-x',
  model: 'claude-sonnet-5',
  stream: false,
  system: '你是助手',
  prompt: 'hello',
  thinking: true,
};

describe('messages buildRequest', () => {
  it('构造 anthropic-version 头与 body', () => {
    const r = messagesAdapter.buildRequest(cfg);
    expect(r.url).toBe('https://api.anthropic.com/v1/messages');
    expect(r.headers['x-api-key']).toBe('sk-ant-x');
    expect(r.headers['anthropic-version']).toBe('2023-06-01');
    expect(r.body).toMatchObject({
      model: 'claude-sonnet-5',
      max_tokens: 4096,
      system: '你是助手',
      stream: false,
      messages: [{ role: 'user', content: 'hello' }],
      thinking: { type: 'enabled', budget_tokens: 2048 },
    });
  });

  it('自定义 anthropic-version 与 thinkingBudget 生效', () => {
    const r = messagesAdapter.buildRequest({ ...cfg, anthropicVersion: '2024-10-22', thinkingBudget: 4096 });
    expect(r.headers['anthropic-version']).toBe('2024-10-22');
    expect(r.body).toMatchObject({ thinking: { type: 'enabled', budget_tokens: 4096 } });
  });

  it('关闭 thinking 时不含 thinking 字段', () => {
    const r = messagesAdapter.buildRequest({ ...cfg, thinking: false });
    expect((r.body as Record<string, unknown>).thinking).toBeUndefined();
  });

  it('显式 messages 时直接使用且仅允许 user/assistant', () => {
    const r = messagesAdapter.buildRequest({
      ...cfg,
      system: undefined,
      messages: [{ role: 'assistant' as const, content: 'hi' }],
    });
    expect(r.body).toMatchObject({ messages: [{ role: 'assistant', content: 'hi' }] });
  });
});

describe('messages parseNonStreaming', () => {
  it('聚合 text 与 thinking 内容块', () => {
    const body = {
      content: [
        { type: 'thinking', thinking: 'think X' },
        { type: 'text', text: 'answer' },
      ],
      usage: { input_tokens: 1, output_tokens: 2 },
    };
    const r = messagesAdapter.parseNonStreaming(body);
    expect(r.outputText).toBe('answer');
    expect(r.thinking).toEqual(['think X']);
    expect(r.usage).toEqual({ input_tokens: 1, output_tokens: 2 });
  });

  it('解析 tool_use 内容块', () => {
    const r = messagesAdapter.parseNonStreaming({
      content: [{ type: 'tool_use', name: 'get_weather', input: {} }],
    });
    expect(r.toolCalls).toHaveLength(1);
  });
});

describe('messages parseStreamEvent', () => {
  it('归一化 thinking_delta / text_delta / tool_use / stop', () => {
    expect(
      messagesAdapter.parseStreamEvent({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'th' } }),
    ).toEqual([{ type: 'reasoning_delta', delta: 'th' }]);
    expect(
      messagesAdapter.parseStreamEvent({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'he' } }),
    ).toEqual([{ type: 'output_delta', delta: 'he' }]);
    expect(
      messagesAdapter.parseStreamEvent({ type: 'content_block_start', content_block: { type: 'tool_use', name: 'x' } }),
    ).toEqual([{ type: 'tool_call_start', payload: { type: 'tool_use', name: 'x' } }]);
    expect(
      messagesAdapter.parseStreamEvent({ type: 'message_stop' }),
    ).toEqual([{ type: 'done' }]);
  });

  it('error 事件提取 message', () => {
    expect(
      messagesAdapter.parseStreamEvent({ type: 'error', error: { type: 'error', message: 'boom' } }),
    ).toEqual([{ type: 'error', delta: 'boom' }]);
  });
});

describe('messages extractError', () => {
  it('提取 error.message', () => {
    expect(messagesAdapter.extractError({ error: { message: 'bad' } })).toBe('bad');
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lib/protocols/messages.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 `src/lib/protocols/messages.ts`**

```ts
// src/lib/protocols/messages.ts
import type {
  BuildResult,
  ProtocolAdapter,
  ProtocolConfig,
  StreamEvent,
} from '../types';

const ENDPOINT = '/v1/messages';

export const messagesAdapter: ProtocolAdapter = {
  id: 'messages',
  label: 'Messages API',
  endpoint: ENDPOINT,

  buildRequest(cfg: ProtocolConfig): BuildResult {
    const base = cfg.baseUrl.replace(/\/+$/, '');
    const messages = (cfg.messages?.length
      ? cfg.messages
      : [{ role: 'user' as const, content: cfg.prompt ?? '' }]
    ).filter((m) => m.role === 'user' || m.role === 'assistant');
    const body: Record<string, unknown> = {
      model: cfg.model,
      max_tokens: cfg.maxTokens ?? 4096,
      messages,
      stream: cfg.stream,
    };
    if (cfg.system) body.system = cfg.system;
    if (cfg.temperature != null) body.temperature = cfg.temperature;
    if (cfg.thinking) {
      body.thinking = {
        type: 'enabled',
        budget_tokens: Math.max(1024, cfg.thinkingBudget ?? 2048),
      };
    }
    return {
      url: `${base}${ENDPOINT}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': cfg.anthropicVersion ?? '2023-06-01',
      },
      body,
    };
  },

  parseNonStreaming(body: unknown) {
    const b = body as {
      content?: Array<{ type?: string; text?: string; thinking?: string; input?: unknown; name?: string }>;
      usage?: Record<string, unknown>;
    };
    const outputText: string[] = [];
    const thinking: string[] = [];
    const toolCalls: unknown[] = [];
    for (const block of b.content ?? []) {
      if (block.type === 'text' && typeof block.text === 'string') outputText.push(block.text);
      else if (block.type === 'thinking' && typeof block.thinking === 'string') thinking.push(block.thinking);
      else if (block.type === 'tool_use') toolCalls.push(block);
    }
    return { outputText: outputText.join(''), thinking, usage: b.usage, toolCalls };
  },

  parseStreamEvent(raw: unknown): StreamEvent[] {
    const ev = raw as {
      type?: string;
      delta?: { type?: string; thinking?: string; text?: string; partial_json?: string };
      content_block?: Record<string, unknown>;
      error?: { message?: string };
    };
    switch (ev.type) {
      case 'content_block_delta':
        if (ev.delta?.type === 'thinking_delta' && ev.delta.thinking) {
          return [{ type: 'reasoning_delta', delta: ev.delta.thinking }];
        }
        if (ev.delta?.type === 'text_delta' && ev.delta.text) {
          return [{ type: 'output_delta', delta: ev.delta.text }];
        }
        if (ev.delta?.type === 'input_json_delta' && ev.delta.partial_json) {
          return [{ type: 'tool_call_delta', delta: ev.delta.partial_json }];
        }
        return [];
      case 'content_block_start':
        return ev.content_block && ev.content_block.type === 'tool_use'
          ? [{ type: 'tool_call_start', payload: ev.content_block }]
          : [];
      case 'message_stop':
        return [{ type: 'done' }];
      case 'error':
        return [{ type: 'error', delta: ev.error?.message ?? 'messages error' }];
      default:
        return [];
    }
  },

  extractError(body: unknown): string | null {
    if (body && typeof body === 'object' && 'error' in body) {
      const err = (body as { error: { message?: string } }).error;
      return err?.message ?? JSON.stringify(err) ?? null;
    }
    return null;
  },
};
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/lib/protocols/messages.test.ts`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add src/lib/protocols/messages.ts src/lib/protocols/messages.test.ts
git commit -m "feat(lib): add messages protocol adapter"
```

---

## Task 6: 协议注册表

**Files:**
- Create: `src/lib/protocols/index.ts`
- Test: `src/lib/protocols/index.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/lib/protocols/index.test.ts
import { describe, it, expect } from 'vitest';
import { getAdapter, adapters } from './index';

describe('protocol registry', () => {
  it('三个协议齐全', () => {
    expect(adapters.map((a) => a.id)).toEqual(['chat', 'responses', 'messages']);
  });

  it('getAdapter 返回对应适配器', () => {
    expect(getAdapter('responses')?.id).toBe('responses');
    expect(getAdapter('nope')).toBeUndefined();
  });

  it('每个适配器都有标签与端点', () => {
    for (const a of adapters) {
      expect(a.label.length).toBeGreaterThan(0);
      expect(a.endpoint.startsWith('/v1/')).toBe(true);
    }
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lib/protocols/index.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 `src/lib/protocols/index.ts`**

```ts
// src/lib/protocols/index.ts
import type { ProtocolAdapter, ProtocolId } from '../types';
import { chatCompletionsAdapter } from './chatCompletions';
import { responsesAdapter } from './responses';
import { messagesAdapter } from './messages';

export { chatCompletionsAdapter } from './chatCompletions';
export { responsesAdapter } from './responses';
export { messagesAdapter } from './messages';

export const adapters: ProtocolAdapter[] = [
  chatCompletionsAdapter,
  responsesAdapter,
  messagesAdapter,
];

export function getAdapter(id: ProtocolId): ProtocolAdapter | undefined {
  return adapters.find((a) => a.id === id);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/lib/protocols/index.test.ts`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add src/lib/protocols/index.ts src/lib/protocols/index.test.ts
git commit -m "feat(lib): add protocol registry"
```

---

## Task 7: 请求执行器（含计时与错误归一化）

**Files:**
- Create: `src/lib/request.ts`
- Test: `src/lib/request.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// src/lib/request.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { executeRequest } from './request';
import { chatCompletionsAdapter } from './protocols/chatCompletions';
import type { ProtocolAdapter } from './types';

const build = {
  url: 'https://example.com/v1/chat/completions',
  method: 'POST' as const,
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer x' },
  body: { model: 'm', messages: [], stream: true },
};

function mockFetchResponse(init: {
  ok?: boolean;
  status?: number;
  statusText?: string;
  headers?: Record<string, string>;
  bodyText?: string; // 非流式 body
  streamChunks?: string[]; // 流式 chunks
}) {
  const headers = new Headers(init.headers ?? {});
  const body = init.streamChunks
    ? new ReadableStream<Uint8Array>({
        start(c) {
          const enc = new TextEncoder();
          for (const ch of init.streamChunks!) c.enqueue(enc.encode(ch));
          c.close();
        },
      })
    : init.bodyText ?? '';
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    statusText: init.statusText ?? 'OK',
    headers,
    body,
    text: async () => (typeof body === 'string' ? body : ''),
  } as unknown as Response;
}

const adapter: ProtocolAdapter = chatCompletionsAdapter;

describe('executeRequest 非流式', () => {
  it('返回 200 与解析结果', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockFetchResponse({
          headers: { 'content-type': 'application/json' },
          bodyText: JSON.stringify({ choices: [{ message: { content: 'hi' } }] }),
        }),
      ),
    );
    const r = await executeRequest(build, adapter, false);
    expect(r.status).toBe(200);
    expect(r.outputText).toBe('hi');
    expect(r.total).toBeGreaterThanOrEqual(0);
    expect(r.rawBody).toContain('"hi"');
  });

  it('非 2xx 时提取 error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        mockFetchResponse({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          bodyText: JSON.stringify({ error: { message: 'invalid model' } }),
        }),
      ),
    );
    const r = await executeRequest(build, adapter, false);
    expect(r.status).toBe(400);
    expect(r.errorMessage).toContain('invalid model');
  });
});

describe('executeRequest 流式', () => {
  it('收集事件、原始行与 done', async () => {
    const chunks = [
      'data: ' + JSON.stringify({ choices: [{ delta: { reasoning_content: 'th' } }] }) + '\n\n',
      'data: ' + JSON.stringify({ choices: [{ delta: { content: 'he' } }] }) + '\n\n',
      'data: ' + JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + '\n\n',
      'data: [DONE]\n\n',
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(mockFetchResponse({ streamChunks: chunks })),
    );
    const events: string[] = [];
    const r = await executeRequest(build, adapter, true, (e) => events.push(e.type));
    expect(events).toContain('reasoning_delta');
    expect(events).toContain('output_delta');
    expect(events.at(-1)).toBe('done');
    expect(r.outputText).toBe('he');
    expect(r.thinking).toEqual(['th']);
    expect(r.events?.at(-1)?.type).toBe('done');
    expect(r.rawBody).toContain('[DONE]');
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lib/request.test.ts`
Expected: FAIL — module not found。

- [ ] **Step 3: 实现 `src/lib/request.ts`**

```ts
// src/lib/request.ts
import type {
  BuildResult,
  NormalizedResponse,
  ProtocolAdapter,
  StreamEvent,
} from './types';
import { iterSSEStream, tryParseJSON } from './sse';

/**
 * 执行一次请求。
 * - 非流式：等待完整 body 后解析；ttft ≈ total（收到完整响应的时间）。
 * - 流式：逐条 SSE 解析事件，实时回调 onEvent，ttft = 首个事件时间。
 * 返回归一化 NormalizedResponse（含耗时指标）。
 */
export async function executeRequest(
  build: BuildResult,
  adapter: ProtocolAdapter,
  stream: boolean,
  onEvent?: (e: StreamEvent) => void,
): Promise<NormalizedResponse> {
  const start = performance.now();
  let ttft = 0;
  const resp = await fetch(build.url, {
    method: build.method,
    headers: build.headers,
    body: JSON.stringify(build.body),
  });
  const headers: Record<string, string> = {};
  resp.headers.forEach((v, k) => (headers[k] = v));

  const status = resp.status;
  const statusText = resp.statusText;
  let rawBody = '';
  let errorMessage: string | undefined;

  if (!resp.ok) {
    // 非 2xx：无论流式与否，body 通常是 JSON 错误，直接读全文并返回错误结果
    rawBody = await resp.text();
    errorMessage =
      adapter.extractError(tryParseJSON(rawBody) ?? {}) ?? `HTTP ${status} ${statusText}`;
    return {
      status,
      statusText,
      headers,
      rawBody,
      outputText: '',
      thinking: [],
      errorMessage,
      total: performance.now() - start,
      ttft: performance.now() - start,
    };
  }

  if (!stream || !resp.body) {
    // 非流式成功：等待完整 body 后解析；ttft ≈ total
    ttft = performance.now() - start;
    rawBody = await resp.text();
    const parsed = tryParseJSON(rawBody);
    const partial = parsed ? adapter.parseNonStreaming(parsed) : {};
    return {
      status,
      statusText,
      headers,
      rawBody,
      outputText: '',
      thinking: [],
      ...partial,
      total: performance.now() - start,
      ttft,
    };
  }

  // 流式
  const outputText: string[] = [];
  const thinking: string[] = [];
  const dataLines: string[] = [];
  const eventList: StreamEvent[] = [];
  for await (const data of iterSSEStream(resp.body)) {
    dataLines.push(data);
    if (!ttft) ttft = performance.now() - start;
    if (data === '[DONE]') {
      eventList.push({ type: 'done' });
      onEvent?.({ type: 'done' });
      continue;
    }
    const parsed = tryParseJSON(data);
    if (parsed === null) continue;
    for (const ev of adapter.parseStreamEvent(parsed)) {
      if (ev.type === 'output_delta' && ev.delta) outputText.push(ev.delta);
      if (ev.type === 'reasoning_delta' && ev.delta) thinking.push(ev.delta);
      if (ev.type === 'error' && ev.delta) errorMessage = ev.delta;
      eventList.push(ev);
      onEvent?.(ev);
    }
  }
  rawBody = dataLines.join('\n');
  if (!ttft) ttft = performance.now() - start;

  return {
    status,
    statusText,
    headers,
    rawBody,
    outputText: outputText.join(''),
    thinking,
    errorMessage,
    events: eventList,
    total: performance.now() - start,
    ttft,
  };
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/lib/request.test.ts`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add src/lib/request.ts src/lib/request.test.ts
git commit -m "feat(lib): add request executor with timing and error normalization"
```

---

## Task 8: 预设与存储

**Files:**
- Create: `src/lib/storage.ts`, `src/lib/presets.ts`
- Test: `src/lib/presets.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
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
  it('内置预设包含三个默认服务', () => {
    const names = DEFAULT_PRESETS.map((p) => p.name);
    expect(names).toContain('DeepSeek Official');
    expect(names).toContain('Local vLLM');
    expect(names).toContain('Claude Official');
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/lib/presets.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 `src/lib/storage.ts`**

```ts
// src/lib/storage.ts
/** 基于 chrome.storage.local 的通用读写包装（测试中可注入 mock chrome） */
export async function storageGet<T>(key: string): Promise<T | undefined> {
  const result = await chrome.storage.local.get(key);
  return result[key] as T | undefined;
}

export async function storageSet<T>(key: string, value: T): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}
```

- [ ] **Step 4: 实现 `src/lib/presets.ts`**

```ts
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
  { id: 'default_deepseek', name: 'DeepSeek Official', baseUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-v4-flash' },
  { id: 'default_vllm', name: 'Local vLLM', baseUrl: 'http://localhost:8000', apiKey: '', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { id: 'default_claude', name: 'Claude Official', baseUrl: 'https://api.anthropic.com', apiKey: '', model: 'claude-sonnet-5' },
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
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/lib/presets.test.ts`
Expected: PASS。

- [ ] **Step 6: Commit**

```bash
git add src/lib/storage.ts src/lib/presets.ts src/lib/presets.test.ts
git commit -m "feat(lib): add presets with chrome.storage.local persistence"
```

---

## Task 9: 侧边栏入口与主 App 骨架

**Files:**
- Create: `src/entrypoints/sidepanel/index.html`, `src/entrypoints/sidepanel/main.tsx`, `src/entrypoints/sidepanel/App.tsx`
- Modify: `wxt.config.ts`, `src/entrypoints/background.ts`

- [ ] **Step 1: 修改 `wxt.config.ts`** 添加权限与侧边栏声明

```ts
import { defineConfig } from 'wxt';

export default defineConfig({
  outDir: 'dist',
  outDirTemplate: 'poly-api-tester',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'LLM API Multi-Protocol Tester',
    description: '验证 Chat Completions / Responses / Messages 三种 LLM API 的兼容性',
    permissions: ['storage', 'sidePanel'],
    host_permissions: ['<all_urls>'],
    action: {
      default_title: 'LLM API Multi-Protocol Tester',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
    icons: {
      16: 'icons/icon-16.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
  },
});
```

- [ ] **Step 2: 改造 `src/entrypoints/background.ts`**

```ts
/**
 * Background: 安装时将 action 点击绑定到侧边栏。
 * popup 已作为默认 action 界面，因此这里仅做一次性侧边栏行为设置兜底。
 */
export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
      // popup 已绑定 action，忽略；用户通过 popup 按钮打开侧边栏
    });
  });
});
```

- [ ] **Step 3: 创建 `src/entrypoints/sidepanel/index.html`**

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>LLM API Multi-Protocol Tester</title>
  </head>
  <body>
    <div id="root"></div>
    <script src="./main.tsx" type="module"></script>
  </body>
</html>
```

- [ ] **Step 4: 创建 `src/entrypoints/sidepanel/main.tsx`**

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '@/styles/globals.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [ ] **Step 5: 创建 `src/entrypoints/sidepanel/App.tsx` 骨架**（真实逻辑在 Task 14 填充，先占位可渲染）

```tsx
export default function App() {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 p-4">
      <h1 className="text-lg font-semibold">LLM API Multi-Protocol Tester</h1>
    </div>
  );
}
```

- [ ] **Step 6: 验证构建**

```bash
npm run build
```
Expected: 成功生成 `sidepanel.html` 与 `popup.html`。

- [ ] **Step 7: Commit**

```bash
git add wxt.config.ts src/entrypoints/background.ts src/entrypoints/sidepanel
git commit -m "feat(entry): add sidepanel entry and manifest permissions"
```

---

## Task 10: 配置面板与协议选择器

**Files:**
- Create: `src/components/ConfigPanel.tsx`, `src/components/ProtocolSelector.tsx`

- [ ] **Step 1: 实现 `src/components/ProtocolSelector.tsx`**

```tsx
// src/components/ProtocolSelector.tsx
import type { ProtocolId } from '@/lib/types';
import { adapters } from '@/lib/protocols';

interface Props {
  value: ProtocolId;
  onChange: (id: ProtocolId) => void;
}

const COLORS: Record<ProtocolId, string> = {
  chat: 'border-sky-400 bg-sky-50',
  responses: 'border-emerald-400 bg-emerald-50',
  messages: 'border-violet-400 bg-violet-50',
};

export default function ProtocolSelector({ value, onChange }: Props) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {adapters.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={() => onChange(a.id)}
          className={`rounded-lg border-2 p-2 text-xs font-medium transition-colors ${
            value === a.id
              ? `${COLORS[a.id]} ring-2 ring-offset-1`
              : 'border-gray-200 bg-white text-gray-500 hover:border-gray-300'
          }`}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: 实现 `src/components/ConfigPanel.tsx`**

```tsx
// src/components/ConfigPanel.tsx
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Preset } from '@/lib/presets';

export interface Config {
  presetId: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

interface Props {
  config: Config;
  presets: Preset[];
  onConfigChange: (c: Config) => void;
  onPresetSelect: (id: string) => void;
  onSavePreset: () => void;
  onDeletePreset: (id: string) => void;
}

export default function ConfigPanel({
  config,
  presets,
  onConfigChange,
  onPresetSelect,
  onSavePreset,
  onDeletePreset,
}: Props) {
  const [showKey, setShowKey] = useState(false);

  const inputCls =
    'w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-sm focus:border-blue-500 focus:outline-none';

  return (
    <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <select
          className={inputCls}
          value={config.presetId}
          onChange={(e) => onPresetSelect(e.target.value)}
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onSavePreset}
          className="shrink-0 rounded-md bg-gray-800 px-2 py-1 text-xs text-white hover:bg-gray-700"
          title="保存为预设"
        >
          保存
        </button>
        {config.presetId && !config.presetId.startsWith('default_') && (
          <button
            type="button"
            onClick={() => onDeletePreset(config.presetId)}
            className="shrink-0 rounded-md px-2 py-1 text-xs text-red-600 hover:bg-red-50"
            title="删除预设"
          >
            删除
          </button>
        )}
      </div>

      <div>
        <label className="text-xs text-gray-500">Base URL</label>
        <input
          className={inputCls}
          value={config.baseUrl}
          placeholder="https://api.deepseek.com"
          onChange={(e) => onConfigChange({ ...config, baseUrl: e.target.value })}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-xs text-gray-500">API Key</label>
          <div className="relative">
            <input
              className={`${inputCls} pr-8`}
              type={showKey ? 'text' : 'password'}
              value={config.apiKey}
              placeholder="sk-..."
              onChange={(e) => onConfigChange({ ...config, apiKey: e.target.value })}
            />
            <button
              type="button"
              className="absolute right-1 top-1/2 -translate-y-1/2 text-gray-400"
              onClick={() => setShowKey((v) => !v)}
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div>
          <label className="text-xs text-gray-500">Model</label>
          <input
            className={inputCls}
            value={config.model}
            placeholder="deepseek-v4-flash"
            onChange={(e) => onConfigChange({ ...config, model: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: 验证编译**

```bash
npm run type-check
```
Expected: 通过。

- [ ] **Step 4: Commit**

```bash
git add src/components/ConfigPanel.tsx src/components/ProtocolSelector.tsx
git commit -m "feat(ui): add config panel and protocol selector"
```

---

## Task 11: 协议动态表单

**Files:**
- Create: `src/components/PromptForm.tsx`

- [ ] **Step 1: 实现 `src/components/PromptForm.tsx`**（按协议条件渲染；受控组件）

```tsx
// src/components/PromptForm.tsx
import { Plus, Trash2 } from 'lucide-react';
import type { ChatMessage, ProtocolConfig, ProtocolId, ToolDef } from '@/lib/types';

interface Props {
  protocol: ProtocolId;
  cfg: ProtocolConfig;
  onChange: (cfg: ProtocolConfig) => void;
  streaming: boolean;
  onSend: () => void;
}

const inputCls =
  'w-full rounded-md border border-gray-300 bg-white px-2 py-1 text-sm focus:border-blue-500 focus:outline-none';
const textareaCls = `${inputCls} min-h-[72px] resize-y font-mono`;

export default function PromptForm({ protocol, cfg, onChange, streaming, onSend }: Props) {
  const set = <K extends keyof ProtocolConfig>(key: K, value: ProtocolConfig[K]) =>
    onChange({ ...cfg, [key]: value });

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
                    className={`${inputCls} w-28 shrink-0`}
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
                  set('messages', [...(cfg.messages ?? []), { role: 'user' as const, content: '' }])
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
                onChange={(e) => set('reasoningEffort', e.target.value as ProtocolConfig['reasoningEffort'])}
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
              className={`${inputCls} w-24`}
              value={cfg.temperature ?? 0.7}
              onChange={(e) => set('temperature', Number(e.target.value))}
            />
          </label>
        </div>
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

      <button
        type="button"
        onClick={onSend}
        disabled={streaming}
        className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {streaming ? '发送中…' : '🚀 发送测试请求'}
      </button>
    </div>
  );
}
```

- [ ] **Step 2: 验证编译**

```bash
npm run type-check
```
Expected: 通过。

- [ ] **Step 3: Commit**

```bash
git add src/components/PromptForm.tsx
git commit -m "feat(ui): add protocol-aware prompt form"
```

---

## Task 12: 结果查看器与流式输出

**Files:**
- Create: `src/components/StreamOutput.tsx`, `src/components/ResultViewer.tsx`

- [ ] **Step 1: 实现 `src/components/StreamOutput.tsx`**

```tsx
// src/components/StreamOutput.tsx
import { useEffect, useRef } from 'react';
import type { StreamEvent } from '@/lib/types';

interface Props {
  events: StreamEvent[];
}

function EventBadge({ ev }: { ev: StreamEvent }) {
  if (ev.type === 'reasoning_delta') {
    return <span className="text-xs text-amber-600">🧠 {ev.delta}</span>;
  }
  if (ev.type === 'output_delta') {
    return <span className="text-sm text-gray-800">{ev.delta}</span>;
  }
  if (ev.type === 'tool_call_delta') {
    return <span className="text-xs text-blue-600">🔧 {ev.delta}</span>;
  }
  if (ev.type === 'tool_call_start') {
    return <span className="text-xs text-blue-600">🔧 工具调用开始</span>;
  }
  if (ev.type === 'error') {
    return <span className="text-xs text-red-600">⚠️ {ev.delta}</span>;
  }
  if (ev.type === 'done') {
    return <span className="text-xs text-gray-400">■ 完成</span>;
  }
  return null;
}

export default function StreamOutput({ events }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [events.length]);

  return (
    <div className="max-h-64 overflow-y-auto rounded-md border border-gray-200 bg-gray-50 p-2 font-mono text-sm leading-relaxed">
      {events.map((ev, i) => (
        <EventBadge key={i} ev={ev} />
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
```

- [ ] **Step 2: 实现 `src/components/ResultViewer.tsx`**

```tsx
// src/components/ResultViewer.tsx
import { useState } from 'react';
import { ChevronDown, ChevronRight, Clock, Gauge } from 'lucide-react';
import type { NormalizedResponse, StreamEvent } from '@/lib/types';
import StreamOutput from './StreamOutput';

interface Props {
  result: NormalizedResponse | null;
  streamingEvents: StreamEvent[];
  isStreaming: boolean;
}

function StatusChip({ status }: { status: number }) {
  const ok = status >= 200 && status < 300;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
        ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
      }`}
    >
      {ok ? '🟢' : '🔴'} {status} {ok ? 'OK' : 'Error'}
    </span>
  );
}

export default function ResultViewer({ result, streamingEvents, isStreaming }: Props) {
  const [showThinking, setShowThinking] = useState(true);

  if (!result && !isStreaming) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-400">
        尚未发送请求
      </div>
    );
  }

  const thinking = result?.thinking ?? [];
  const output = result?.outputText ?? '';

  return (
    <div className="space-y-3">
      {result && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600">
          <StatusChip status={result.status} />
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> 耗时 {result.total?.toFixed(0) ?? '-'}ms
          </span>
          <span className="inline-flex items-center gap-1">
            <Gauge className="h-3 w-3" /> TTFT {result.ttft?.toFixed(0) ?? '-'}ms
          </span>
        </div>
      )}

      {thinking.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50">
          <button
            type="button"
            className="flex w-full items-center gap-1 px-3 py-2 text-xs font-semibold text-amber-800"
            onClick={() => setShowThinking((v) => !v)}
          >
            {showThinking ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            🧠 思维链 (Reasoning)
          </button>
          {showThinking && (
            <div className="border-t border-amber-200 px-3 py-2 font-mono text-xs leading-relaxed text-amber-900">
              {thinking.join('')}
            </div>
          )}
        </div>
      )}

      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="flex items-center gap-1 border-b border-gray-100 px-3 py-2 text-xs font-semibold text-gray-700">
          💬 最终输出 (Output Text)
        </div>
        <div className="whitespace-pre-wrap px-3 py-2 font-mono text-sm leading-relaxed text-gray-800">
          {output || (isStreaming ? '…' : result?.errorMessage ?? '（空）')}
        </div>
      </div>

      {isStreaming && <StreamOutput events={streamingEvents} />}

      {result?.errorMessage && (
        <div className="rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          ⚠️ {result.errorMessage}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: 验证编译**

```bash
npm run type-check
```
Expected: 通过。

- [ ] **Step 4: Commit**

```bash
git add src/components/StreamOutput.tsx src/components/ResultViewer.tsx
git commit -m "feat(ui): add result viewer with streaming output"
```

---

## Task 13: 原始报文 Inspector 与兼容性报告

**Files:**
- Create: `src/components/RawInspector.tsx`, `src/components/CompatibilityReport.tsx`

- [ ] **Step 1: 实现 `src/components/RawInspector.tsx`**

```tsx
// src/components/RawInspector.tsx
import { useState } from 'react';
import type { BuildResult, NormalizedResponse } from '@/lib/types';

interface Props {
  build: BuildResult | null;
  result: NormalizedResponse | null;
  maskKey: boolean;
}

function prettyJSON(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export default function RawInspector({ build, result, maskKey }: Props) {
  const [tab, setTab] = useState<'request' | 'response'>('request');
  if (!build && !result) return null;

  const maskHeaders = (headers: Record<string, string>): Record<string, string> => {
    if (!maskKey) return headers;
    const out = { ...headers };
    for (const k of Object.keys(out)) {
      if (/authorization|x-api-key/i.test(k)) out[k] = 'sk-****' + (out[k].slice(-4) || '');
    }
    return out;
  };

  return (
    <div className="rounded-lg border border-gray-200 bg-white">
      <div className="flex border-b border-gray-100">
        {(['request', 'response'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3 py-2 text-xs font-medium ${
              tab === t ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-500'
            }`}
          >
            {t === 'request' ? 'Request' : 'Response'}
          </button>
        ))}
      </div>
      <div className="p-3">
        {tab === 'request' ? (
          build ? (
            <div className="space-y-2 font-mono text-xs">
              <div className="text-gray-500">
                {build.method} {build.url}
              </div>
              <div className="space-y-0.5 text-gray-600">
                {Object.entries(maskHeaders(build.headers)).map(([k, v]) => (
                  <div key={k}>
                    <span className="text-gray-400">{k}:</span> {v}
                  </div>
                ))}
              </div>
              <pre className="mt-2 overflow-x-auto rounded bg-gray-50 p-2 text-gray-800">
                {prettyJSON(build.body)}
              </pre>
            </div>
          ) : (
            <div className="text-xs text-gray-400">暂无请求数据</div>
          )
        ) : result ? (
          <div className="space-y-2 font-mono text-xs">
            <div className="text-gray-500">
              HTTP {result.status} {result.statusText}
            </div>
            <div className="space-y-0.5 text-gray-600">
              {Object.entries(maskHeaders(result.headers)).map(([k, v]) => (
                <div key={k}>
                  <span className="text-gray-400">{k}:</span> {v}
                </div>
              ))}
            </div>
            <pre className="mt-2 max-h-64 overflow-auto rounded bg-gray-50 p-2 text-gray-800">
              {result.rawBody}
            </pre>
          </div>
        ) : (
          <div className="text-xs text-gray-400">暂无响应数据</div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 实现 `src/components/CompatibilityReport.tsx`**

```tsx
// src/components/CompatibilityReport.tsx
import type { NormalizedResponse } from '@/lib/types';

interface Props {
  result: NormalizedResponse | null;
  streamRequested: boolean;
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className={`flex items-center gap-2 text-xs ${ok ? 'text-emerald-700' : 'text-red-700'}`}>
      <span>{ok ? '✅' : '❌'}</span>
      <span>{label}</span>
    </div>
  );
}

export default function CompatibilityReport({ result, streamRequested }: Props) {
  if (!result) return null;
  const httpOk = result.status >= 200 && result.status < 300;
  const items = [
    { label: '协议连通性（200 OK）', ok: httpOk },
    { label: '基础文本生成', ok: result.outputText.length > 0 },
    {
      label: streamRequested ? 'SSE 流式输出（Stream）' : 'SSE 流式输出（未开启流式）',
      ok: streamRequested ? (result.events?.some((e) => e.type === 'output_delta' || e.type === 'done') ?? false) : false,
    },
    { label: 'Reasoning / 思维链拆分解析', ok: result.thinking.length > 0 },
    { label: '工具 / 函数调用（Tool Calling）', ok: (result.toolCalls?.length ?? 0) > 0 },
  ];
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="mb-2 text-xs font-semibold text-gray-700">📋 兼容性诊断报告</div>
      <div className="space-y-1">
        {items.map((it) => (
          <Check key={it.label} ok={it.ok} label={it.label} />
        ))}
      </div>
      <div className="mt-2 text-[10px] text-gray-400">
        依据最近一次响应自动生成，仅供参考；字段静默忽略需结合 Raw Response 人工核对。
      </div>
    </div>
  );
}
```

- [ ] **Step 3: 验证编译**

```bash
npm run type-check
```
Expected: 通过。

- [ ] **Step 4: Commit**

```bash
git add src/components/RawInspector.tsx src/components/CompatibilityReport.tsx
git commit -m "feat(ui): add raw inspector and compatibility report"
```

---

## Task 14: 主 App 组装与发送流程

**Files:**
- Modify: `src/entrypoints/sidepanel/App.tsx`

- [ ] **Step 1: 实现完整 `src/entrypoints/sidepanel/App.tsx`**

```tsx
// src/entrypoints/sidepanel/App.tsx
import { useEffect, useMemo, useRef, useState } from 'react';
import ConfigPanel, { type Config } from '@/components/ConfigPanel';
import ProtocolSelector from '@/components/ProtocolSelector';
import PromptForm from '@/components/PromptForm';
import ResultViewer from '@/components/ResultViewer';
import RawInspector from '@/components/RawInspector';
import CompatibilityReport from '@/components/CompatibilityReport';
import { loadPresets, addPreset, deletePreset, type Preset } from '@/lib/presets';
import { getAdapter } from '@/lib/protocols';
import { executeRequest } from '@/lib/request';
import type { BuildResult, NormalizedResponse, ProtocolConfig, ProtocolId, StreamEvent } from '@/lib/types';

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
    temperature: 0.7,
    reasoningEffort: 'medium',
    thinking: true,
  });
  const [result, setResult] = useState<NormalizedResponse | null>(null);
  const [build, setBuild] = useState<BuildResult | null>(null);
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [maskKey, setMaskKey] = useState(true);
  const adapter = useMemo(() => getAdapter(protocol)!, [protocol]);
  const abortRef = useRef<AbortController | null>(null);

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
      setConfig({ presetId: p.id, name: p.name, baseUrl: p.baseUrl, apiKey: p.apiKey, model: p.model });
    }
  }

  async function handleSavePreset() {
    const next = await addPreset({
      name: config.name || config.baseUrl,
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
    });
    setPresets(next);
  }

  async function handleDeletePreset(id: string) {
    const next = await deletePreset(id);
    setPresets(next);
  }

  async function handleSend() {
    if (!config.baseUrl.trim() || isStreaming) return;
    const buildResult = adapter.buildRequest(cfg);
    setBuild(buildResult);
    setResult(null);
    setEvents([]);
    setIsStreaming(true);
    abortRef.current = new AbortController();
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
      abortRef.current = null;
    }
  }

  return (
    <div className="flex min-h-screen flex-col gap-3 bg-gray-50 p-3 text-gray-900">
      <header className="flex items-center justify-between">
        <h1 className="text-base font-bold">🚀 LLM API Multi-Protocol Tester</h1>
        <label className="flex items-center gap-1 text-[10px] text-gray-500">
          <input
            type="checkbox"
            checked={maskKey}
            onChange={(e) => setMaskKey(e.target.checked)}
          />
          打码 Key
        </label>
      </header>

      <ConfigPanel
        config={config}
        presets={presets}
        onConfigChange={setConfig}
        onPresetSelect={handlePresetSelect}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
      />

      <ProtocolSelector value={protocol} onChange={(id) => { setProtocol(id); setResult(null); setEvents([]); }} />

      <PromptForm protocol={protocol} cfg={cfg} onChange={setCfg} streaming={isStreaming} onSend={handleSend} />

      <ResultViewer result={result} streamingEvents={events} isStreaming={isStreaming} />

      <CompatibilityReport result={result} streamRequested={cfg.stream} />

      <RawInspector build={build} result={result} maskKey={maskKey} />
    </div>
  );
}
```

- [ ] **Step 2: 验证构建与类型**

```bash
npm run type-check
npm run test
npm run build
```
Expected: 全部通过。

- [ ] **Step 3: Commit**

```bash
git add src/entrypoints/sidepanel/App.tsx
git commit -m "feat(ui): wire main app send flow"
```

---

## Task 15: Popup 入口跳转侧边栏

**Files:**
- Modify: `src/entrypoints/popup/App.tsx`, `src/entrypoints/popup/index.html`

- [ ] **Step 1: 实现 `src/entrypoints/popup/App.tsx`**

```tsx
// src/entrypoints/popup/App.tsx
import { PanelRightOpen } from 'lucide-react';

export default function App() {
  async function openPanel() {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id ?? (await chrome.windows.getLastFocused()).id });
    window.close();
  }
  return (
    <div className="w-72 p-4">
      <div className="flex items-center gap-2">
        <PanelRightOpen className="h-5 w-5 text-blue-600" />
        <h1 className="text-sm font-semibold text-gray-900">LLM API Multi-Protocol Tester</h1>
      </div>
      <p className="mt-2 text-xs text-gray-500">在侧边栏中测试 Chat / Responses / Messages 三种协议。</p>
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
```

- [ ] **Step 2: 更新 `src/entrypoints/popup/index.html` 的 title** 为 `LLM API Multi-Protocol Tester`。

- [ ] **Step 3: 验证构建**

```bash
npm run build
```
Expected: 成功。

- [ ] **Step 4: Commit**

```bash
git add src/entrypoints/popup
git commit -m "feat(ui): add popup entry to open side panel"
```

---

## Task 16: 全量验证与收尾

**Files:** 全项目

- [ ] **Step 1: 运行全部检查**

```bash
npm run type-check
npm run lint
npm run test
npm run build
npm run format
```
Expected: 全部通过，构建产物在 `dist/poly-api-tester/`。

- [ ] **Step 2: 更新 README.md**：补充功能说明、三种协议支持矩阵、加载方式（`dist/poly-api-tester`）、注意事项（`<all_urls>` 权限说明）。

- [ ] **Step 3: 更新 `docs/superpowers/specs/2026-08-03-llm-api-tester-design.md` 中的实现状态**（如入口结构差异已按 template 调整）。

- [ ] **Step 4: 最终 Commit**

```bash
git add -A
git commit -m "docs: finalize extension documentation"
```

---

## 风险与说明

- **WXT 自动 manifest**：若构建时 `side_panel.default_path` 路径被 WXT 重写为 `sidepanel.html`，无需改动；若报错，将 `default_path` 改为构建产物实际文件名（查看 `dist/poly-api-tester/manifest.json`）。
- **`chrome.sidePanel.open`**：仅在用户手势（popup 点击）中可调用；background 中 `setPanelBehavior` 若与 `default_popup` 冲突，popup 点击路径仍可用。
- **thinking + max_tokens 约束**：Messages API 开启 thinking 时 `max_tokens` 必须大于 `budget_tokens`，默认 4096 > 2048 满足。
- **测试中的 `chrome` mock**：presets.test.ts 注入全局 `chrome`，vitest jsdom 环境可用 `vi.stubGlobal`。
