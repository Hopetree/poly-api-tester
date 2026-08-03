/**
 * Background: 安装时将 action 点击绑定到侧边栏。
 * popup 已作为默认 action 界面，因此这里仅做一次性侧边栏行为设置兜底。
 */
export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
      // action 已绑定 popup 时该设置无效，用户通过 popup 按钮打开侧边栏
    });
  });
});
