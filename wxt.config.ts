import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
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
