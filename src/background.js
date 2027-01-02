// background.js — 설치 시 기본값 초기화. 실제 타이머/스크롤은 content.js가 담당한다.
const DEFAULT_LANGUAGE = 'en';

function getBrowserLanguage() {
  try {
    if (chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
      return chrome.i18n.getUILanguage() || DEFAULT_LANGUAGE;
    }
  } catch { /* navigator.language를 사용 */ }
  return (typeof navigator !== 'undefined' && navigator.language) || DEFAULT_LANGUAGE;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(['enabled', 'delaySeconds', 'language'], (items) => {
    const defaults = {};
    if (typeof items.enabled !== 'boolean') defaults.enabled = true;
    if (typeof items.delaySeconds !== 'number') defaults.delaySeconds = 3;
    // 기존 사용자가 언어를 고른 경우 덮어쓰지 않고, 첫 설치/기존 설정 없음 때만 브라우저 언어를 사용.
    if (typeof items.language !== 'string' || !items.language) defaults.language = getBrowserLanguage();
    if (Object.keys(defaults).length) chrome.storage.sync.set(defaults);
  });
});
