// popup.js — On/Off 스위치 + 딜레이(초) + 언어 설정. 변경 즉시 chrome.storage.sync에 저장한다.
const $ = (id) => document.getElementById(id);
const clamp = (v) => Math.min(30, Math.max(0, parseInt(v, 10) || 0));
const DEFAULT_LANGUAGE = 'en';
let savedTimer = null;
let currentEnabled = true;
let currentDelaySeconds = 3;
let translations = null;
let englishTranslations = {};
let currentLanguage = DEFAULT_LANGUAGE;
let languageRequest = 0;

// en-US/ko-KR 같은 브라우저 언어 코드는 언어 파일 코드로 바꾼다.
function normalizeLanguage(language) {
  const code = String(language || '').trim().toLowerCase().split(/[-_]/)[0];
  return /^[a-z]{2,3}$/.test(code) ? code : DEFAULT_LANGUAGE;
}

function getBrowserLanguage() {
  try {
    if (chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
      return chrome.i18n.getUILanguage() || DEFAULT_LANGUAGE;
    }
  } catch { /* navigator.language를 사용 */ }
  return (typeof navigator !== 'undefined' && navigator.language) || DEFAULT_LANGUAGE;
}

function translate(key, vars = {}) {
  const value = translations && translations[key] !== undefined
    ? translations[key]
    : englishTranslations[key];
  if (value === undefined) return key;
  return String(value).replace(/\{\{(\w+)\}\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match);
}

function delayText(delaySeconds) {
  if (!translations || (!translations.delaySeconds && !englishTranslations.delaySeconds)) {
    return `${delaySeconds}초`; // 번역 파일을 읽기 전의 기존 한국어 UI
  }
  const hasOne = currentLanguage === DEFAULT_LANGUAGE && Number(delaySeconds) === 1 &&
    (translations.delaySecondsOne || englishTranslations.delaySecondsOne);
  return translate(hasOne ? 'delaySecondsOne' : 'delaySeconds', { delay: delaySeconds });
}

function updateDelayHint(delaySeconds = currentDelaySeconds) {
  const hintDelay = $('hintDelay');
  if (hintDelay) hintDelay.textContent = delayText(clamp(delaySeconds));
}

function applyTranslations() {
  if (!translations) return;
  document.documentElement.lang = currentLanguage === 'ko' ? 'ko' : 'en';
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    const value = translate(key);
    if (value !== key) el.textContent = value;
  }
  for (const el of document.querySelectorAll('[data-i18n-aria-label]')) {
    const key = el.getAttribute('data-i18n-aria-label');
    const value = translate(key);
    if (value !== key) el.setAttribute('aria-label', value);
  }
  updateDelayHint();
}

async function fetchLocale(language) {
  const response = await fetch(`locales/${encodeURIComponent(language)}.json`);
  if (!response.ok) throw new Error(`Locale not found: ${language}`);
  return response.json();
}

// 영어 파일을 먼저 받아 두었다가, 선택한 언어 파일이 없거나 키가 없으면 영어로 대체한다.
async function loadLanguage(language) {
  const request = ++languageRequest;
  const requested = normalizeLanguage(language);
  let english = englishTranslations;
  try { english = await fetchLocale(DEFAULT_LANGUAGE); } catch { /* 캐시된 영어 파일을 유지 */ }
  if (request !== languageRequest) return currentLanguage;

  let selected = english;
  let actualLanguage = DEFAULT_LANGUAGE;
  if (requested !== DEFAULT_LANGUAGE) {
    try {
      const candidate = await fetchLocale(requested);
      if (request !== languageRequest) return currentLanguage;
      selected = Object.assign({}, english, candidate);
      actualLanguage = requested;
    } catch { /* 특정 언어 파일이 없으면 영어로 폴백 */ }
  }
  if (request !== languageRequest) return currentLanguage;

  englishTranslations = english;
  translations = selected;
  currentLanguage = actualLanguage;
  applyTranslations();
  return actualLanguage;
}

function syncLanguageSelect(language) {
  const select = $('languageSelect');
  const option = Array.from(select.options).find((item) => item.value === language);
  select.value = option ? language : DEFAULT_LANGUAGE;
}

function render(enabled, delaySeconds) {
  currentEnabled = enabled;
  currentDelaySeconds = clamp(delaySeconds);
  $('toggle').setAttribute('aria-checked', String(enabled));
  $('status').textContent = enabled ? 'ON' : 'OFF';
  $('status').classList.toggle('on', enabled);
  $('delay').value = currentDelaySeconds;
  $('delayRange').value = currentDelaySeconds;
  updateDelayHint(currentDelaySeconds);
}
function flashSaved() {
  const hasSavedText = translations && (translations.saved || englishTranslations.saved);
  $('saved').textContent = hasSavedText ? translate('saved') : '저장됨 ✓';
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => { $('saved').textContent = ''; }, 1200);
}
function save(patch) {
  chrome.storage.sync.set(patch, flashSaved);
}

chrome.storage.sync.get(['enabled', 'delaySeconds', 'language'], (items = {}) => {
  currentEnabled = items.enabled !== false;
  currentDelaySeconds = clamp(items.delaySeconds ?? 3);
  render(currentEnabled, currentDelaySeconds);

  const requestedLanguage = items.language || getBrowserLanguage();
  if (!items.language) chrome.storage.sync.set({ language: requestedLanguage });
  syncLanguageSelect(normalizeLanguage(requestedLanguage));
  loadLanguage(requestedLanguage).then((actualLanguage) => {
    syncLanguageSelect(actualLanguage);
    render(currentEnabled, currentDelaySeconds);
  });
});

$('toggle').addEventListener('click', () => {
  const next = !currentEnabled;
  render(next, currentDelaySeconds);
  save({ enabled: next });
});

function setDelay(raw) {
  const v = clamp(raw);
  render(currentEnabled, v);
  save({ delaySeconds: v });
}
$('delay').addEventListener('change', () => setDelay($('delay').value));
$('delay').addEventListener('input', () => {
  const v = clamp($('delay').value);
  $('delayRange').value = v;
  updateDelayHint(v);
});
$('delayRange').addEventListener('input', () => setDelay($('delayRange').value));

$('languageSelect').addEventListener('change', async () => {
  const requested = normalizeLanguage($('languageSelect').value);
  const actualLanguage = await loadLanguage(requested);
  syncLanguageSelect(actualLanguage);
  save({ language: requested });
  render(currentEnabled, currentDelaySeconds);
});

$('openShorts').addEventListener('click', () => chrome.tabs.create({ url: 'https://www.youtube.com/shorts' }));
