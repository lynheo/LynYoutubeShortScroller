// popup.js — On/Off 스위치 + 딜레이(초) 설정. 변경 즉시 chrome.storage.sync에 저장한다.
const $ = (id) => document.getElementById(id);
const clamp = (v) => Math.min(30, Math.max(0, parseInt(v, 10) || 0));
let savedTimer = null;

function render(enabled, delaySeconds) {
  $('toggle').setAttribute('aria-checked', String(enabled));
  $('status').textContent = enabled ? 'ON' : 'OFF';
  $('status').classList.toggle('on', enabled);
  $('delay').value = delaySeconds;
  $('delayRange').value = delaySeconds;
  $('hintDelay').textContent = `${delaySeconds}초`;
}
function flashSaved() {
  $('saved').textContent = '저장됨 ✓';
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => { $('saved').textContent = ''; }, 1200);
}
function save(patch) {
  chrome.storage.sync.set(patch, flashSaved);
}

chrome.storage.sync.get(['enabled', 'delaySeconds'], (items) => {
  render(items.enabled !== false, clamp(items.delaySeconds ?? 3));
});

$('toggle').addEventListener('click', () => {
  const next = $('toggle').getAttribute('aria-checked') !== 'true';
  render(next, clamp($('delay').value));
  save({ enabled: next });
});

function setDelay(raw) {
  const v = clamp(raw);
  render($('toggle').getAttribute('aria-checked') === 'true', v);
  save({ delaySeconds: v });
}
$('delay').addEventListener('change', () => setDelay($('delay').value));
$('delay').addEventListener('input', () => { const v = clamp($('delay').value); $('delayRange').value = v; $('hintDelay').textContent = `${v}초`; });
$('delayRange').addEventListener('input', () => setDelay($('delayRange').value));

$('openShorts').addEventListener('click', () => chrome.tabs.create({ url: 'https://www.youtube.com/shorts' }));
