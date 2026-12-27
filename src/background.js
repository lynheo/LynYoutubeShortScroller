// background.js — 설치 시 기본값 초기화. 실제 타이머/스크롤은 content.js가 담당한다.
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(['enabled', 'delaySeconds'], (items) => {
    const defaults = {};
    if (typeof items.enabled !== 'boolean') defaults.enabled = true;
    if (typeof items.delaySeconds !== 'number') defaults.delaySeconds = 3;
    if (Object.keys(defaults).length) chrome.storage.sync.set(defaults);
  });
});
