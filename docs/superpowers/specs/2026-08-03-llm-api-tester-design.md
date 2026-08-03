# LLM API Multi-Protocol Tester — 设计文档

日期：2026-08-03
状态：已批准（用户确认）

## 1. 定位与目标

一款轻量级 Chrome 浏览器扩展，用于验证不同 API 服务端（OpenAI 官方、DeepSeek 官方、vLLM 私有化部署、Anthropic 官方等）对 **Chat Completions API**、**Responses API**、**Messages API** 三种主流协议的兼容情况与响应特性。

核心目标：让开发者快速回答「这个服务端支持哪种协议？流式/思维链/工具调用这些高级特性是否兼容？」。

## 2. 技术栈与运行环境

| 项目 | 决策 |
|---|---|
| 框架 | WXT + React + TypeScript + Tailwind CSS |
| 目标浏览器 | Chrome / Edge（MV3），WXT 保留跨浏览器能力 |
| 跨域 | `host_permissions: ["<all_urls>"]`，一次授权，任意 Base URL 直接可用 |
| UI 承载 | Side Panel API 为主界面，popup 作为快捷入口点击后打开侧边栏 |
| 持久化 | `chrome.storage.local`（API Key 不进入同步云） |
| 测试 | Vitest 单测，覆盖协议构建与响应解析 |

## 3. 入口与目录结构

```
poly-api-tester/
├── wxt.config.ts
├── package.json / tsconfig.json
├── entrypoints/
│   ├── background.ts        # action click → 打开/激活 side panel
│   ├── popup/
│   │   ├── index.html
│   │   └── main.tsx         # 迷你入口，点击即打开侧边栏
│   └── sidepanel/
│       ├── index.html
│       └── main.tsx         # 主 React 应用（全部功能）
├── src/
│   ├── components/
│   │   ├── ConfigPanel.tsx      # Base URL / API Key / Model / 预设下拉
│   │   ├── ProtocolSelector.tsx # 三张单选卡片
│   │   ├── PromptForm.tsx       # 按协议动态渲染的表单
│   │   ├── ResultViewer.tsx     # 状态栏 + 思维链面板 + 输出面板
│   │   ├── StreamOutput.tsx     # 流式打字机渲染
│   │   ├── RawInspector.tsx     # Request / Response 两个 Tab
│   │   └── CompatibilityReport.tsx  # 兼容性诊断清单
│   └── lib/
│       ├── types.ts             # 统一类型定义
│       ├── presets.ts           # 内置预设 + 读写 chrome.storage.local
│       ├── request.ts           # fetch 执行 + 计时（TTFT/总耗时）
│       ├── sse.ts               # SSE 流解析器
│       └── protocols/
│           ├── index.ts         # 协议注册表（三种实现共用一套接口）
│           ├── chatCompletions.ts
│           ├── responses.ts
│           └── messages.ts
```

## 4. 协议抽象层（核心设计）

三种协议各自实现**同一套接口**，UI 与请求执行层完全复用，互不感知差异：

```ts
// types.ts
interface ProtocolAdapter {
  readonly id: ProtocolId;                       // 'chat' | 'responses' | 'messages'
  buildRequest(config: ProtocolConfig): BuildResult;   // → { url, method, headers, body }
  parseNonStreaming(json: unknown): NormalizedResponse;
  parseStreamEvent(raw: unknown): StreamEvent[];       // 一条原始事件 → 0..n 条归一化事件
}

interface NormalizedResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  rawBody: string;                // 流式时为拼接后的原始 data: 行
  outputText: string;
  thinking: string[];             // 思维链内容（可能有多个块）
  usage?: Record<string, unknown>;
  events?: StreamEvent[];         // 仅流式
}

interface StreamEvent {
  type: string;                   // 'reasoning_delta' | 'output_delta' | 'tool_call' | 'done' | ...
  delta?: string;
  payload?: unknown;
}
```

### 各协议要点

**Chat Completions**（`POST /v1/chat/completions`）
- 请求体：`model`、`messages`（system + user/assistant 列表）、`temperature`、`stream`
- 特有字段：`tools`（function calling），表单提供工具 JSON 编辑
- 流式解析：`choices[].delta.content` → output；`delta.reasoning_content`（DeepSeek 风格）→ thinking
- 工具：`choices[].delta.tool_calls` / 非流式 `choices[].message.tool_calls`

**Responses API**（`POST /v1/responses`）
- 请求体：`model`、`instructions`、`input`（文本或 input items）、`reasoning.effort`、`stream`
- 高级工具：`web_search` 开关（tool `web_search_preview`）、`custom` 工具（默认 `apply_patch`，可编辑 `input_schema`）
- 流式解析：`response.reasoning_text.delta` → thinking；`response.output_text.delta` → output；`response.function_call_arguments.delta` → 工具参数
- 非流式：遍历 `output` 数组提取 `reasoning` / `message` / `function_call`

**Messages API**（`POST /v1/messages`，headers 带 `anthropic-version: 2023-06-01`）
- 请求体：`model`、`system`（独立字段）、`messages`（仅 user/assistant，违反即校验提示）、`max_tokens`
- 特有字段：`thinking` 开关（`{"type":"enabled","budget_tokens":N}`，默认 `budget_tokens: 2048`，仅当开启时附带）、`temperature`
- 流式解析：`content_block_delta` 的 `thinking_delta` → thinking、`text_delta` → output；`content_block_start` 的 `tool_use` → 工具
- 非流式：遍历 `content` 数组提取 `text` / `thinking` / `tool_use`

## 5. 数据流

```
用户表单 → ProtocolConfig
  → ProtocolAdapter.buildRequest() → BuildResult { url, headers, body }
  → request.ts 执行 fetch：
      非流式：await response.json() → parseNonStreaming()
      流式：  response.body.getReader() + sse.ts 逐事件 → parseStreamEvent()
  → NormalizedResponse → React 状态：
      ResultViewer（状态栏/思维链/输出打字机）
      RawInspector（原始报文）
      CompatibilityReport（兼容性清单）
```

指标：
- **TTFT**：流式 = 收到第一个事件的时间；非流式 = 收到完整响应的时间
- **总耗时**：fetch 发出到流结束 / body 解析完成

错误处理：
- 网络错误 / CORS → 红色提示 + 原因
- 非 2xx → 显示状态码 + 解析 provider `error` 字段，Inspector 展示原始 body
- JSON 解析失败 → 展示原始文本 + 提示协议格式不符

## 6. 兼容性报告

依据最近一次响应动态生成：

- 🟢/🔴 **协议连通性**：HTTP 200 OK / 失败（状态码、CORS、格式非法）
- [x] 基础文本生成：`outputText` 非空
- [x] SSE 流式输出：流式请求成功且收到事件流
- [x] Reasoning / 思维链：`thinking` 非空
- [x] 工具/函数调用：事件或内容块中出现 `tool_calls` / `tool_use` / `function_call`

## 7. UI 布局（侧边栏）

```
┌──────────────────────────────────────────┐
│ 🚀 LLM API Multi-Protocol Tester  [预设▾] │
│ Base URL [ ... ]  API Key [●●●]  Model [ ]│
│──────────────────────────────────────────│
│ ( )Chat (•)Responses ( )Messages   ←卡片  │
│──────────────────────────────────────────│
│ 按协议动态表单                              │
│  [✓]流式  [✓]思考链  [工具/温度等协议专属]   │
│                 [🚀 发送测试请求]            │
│──────────────────────────────────────────│
│ 200 OK | 1.2s | TTFT 320ms                │
│ 🧠 思维链（可折叠）                         │
│ 💬 输出（流式打字机）                       │
│ [▶ 原始报文 Inspector]  [📋 兼容性报告]     │
└──────────────────────────────────────────┘
```

RawInspector 细节：
- Request Tab：method、URL、headers（API Key 打码开关）、格式化 JSON body
- Response Tab：状态行、响应 headers、原始 body（流式为拼接的 `data:` 行）

## 8. 内置预设

| 预设 | Base URL | 默认 Model |
|---|---|---|
| DeepSeek Official | `https://api.deepseek.com` | `deepseek-v4-flash` |
| Local vLLM | `http://localhost:8000` | `Qwen/Qwen2.5-7B-Instruct` |
| Claude Official | `https://api.anthropic.com` | `claude-sonnet-5` |

预设与 API Key 存入 `chrome.storage.local`，支持用户增删改与快速切换。

## 9. 测试策略

Vitest 单元测试，覆盖三个协议适配器的纯函数，使用各 provider 的真实响应片段作为 fixture：

- `buildRequest`：URL、headers、请求体结构正确（含 anthropic-version、tools、thinking 等）
- `parseNonStreaming`：正常文本、含 reasoning、含 tool_calls、错误体
- `parseStreamEvent`：各协议流式事件类型正确归一化（reasoning_delta / output_delta / tool_call / done）
- `sse.ts`：分块/粘包/多行 data 的解析边界

UI 不做重测试；协议解析逻辑是正确性核心，重点覆盖。

## 10. 范围界定

**本版本包含**：三种协议构建与解析、流式/非流式、思维链面板、原始报文 Inspector、兼容性报告、预设管理、TTFT/耗时指标。

**本版本不包含**（YAGNI）：历史记录持久化、批量/压测、请求导出 curl、多语言 i18n、Firefox 发布打磨。若后续需要可单独规划。

---

## 11. 实现状态（2026-08-03 完成）

- **入口结构差异**：WXT 模板将入口放在 `src/entrypoints/`（而非设计中的根目录 `entrypoints/`），因此在 `wxt.config.ts` 显式设置 `srcDir: 'src'`。
- **工具编辑 UI 补充**：Chat Completions 与 Responses API 均新增 Tools (Function Calling) JSON 编辑区（Chat 映射为 `tools[].function`，Responses 映射为 `{type:'function',...}`），弥补 PRD 中「工具调用选项」的 UI 落地。
- **验证结果**：42 个单测通过（SSE 解析、三协议构建/解析/流式事件、请求执行、预设存储）；`type-check`、`lint`、`format:check`、`build` 全部通过。未在真实浏览器中加载联调（需用户手动加载 unpacked 并使用真实 API Key）。
- **git 提交**：初始脚手架提交 + husky 初始化提交。
