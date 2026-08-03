import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  // WXT 的 publicDir 是相对 srcDir 解析的；模板把 public/ 放在项目根目录，
  // 因此需用 '../public' 指回根目录，否则会错误地查找 src/public。
  publicDir: '../public',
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
