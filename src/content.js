// content.js — YouTube Shorts 자동 스크롤 (https://www.youtube.com/* 에 주입, Shorts 경로에서만 동작)
//   watch 등 일반 영상에서 Shorts로 넘어갈 때는 YouTube가 pushState로 SPA 네비게이션하므로
//   shorts 전용 매칭으로는 콘텐츠 스크립트가 주입되지 않는다. 그래서 youtube.com 전체에
//   주입하고, isShortsUrl() 게이트로 일반 영상에서는 타이머·정지 유지·스크롤을 하지 않는다.
//   video 리스너는 URL과 무관하게 미리 붙이고, 실제 동작만 isShortsUrl() 게이트로 제어한다.
//   새로고침 시 초기 URL이 아직 Shorts로 확정되지 않은 경우와 SPA 진입을 모두 처리한다.
// 동작: 영상이 끝난(ended) 뒤 설정한 딜레이(초) 후 다음 Shorts로 스크롤한다.
//       딜레이 동안에는 YouTube의 자동 리플레이를 막기 위해 영상을 강제로 정지(pause)시켜
//       마지막 프레임에서 멈춘 상태에서 대기한다.
//       사용자가 직접 스크롤/키 입력해 URL이 바뀌면 대기 중인 타이머가 초기화(취소)된다.
//       스크롤 시도 시 URL이 타이밍을 잰(예약된) URL과 달라졌으면 스크롤하지 않고 취소한다
//       (딜레이 중 다른 영상으로 이동한 경우, 예약된 스크롤이 새 영상에서 진행되는 것 방지).
//
// 중요: Shorts의 <video>는 shadow DOM 안에 있다.
//       document.querySelector('video')만으로는 찾을 수 없으므로 shadowRoot를 뚫어서 찾는다.
//       ended 이벤트가 억제되는 경우(루프 등)를 대비해 currentTime이 duration에
//       근접할 때도 타이머를 건다.
(() => {
  'use strict';

  const DEFAULTS = { enabled: true, delaySeconds: 3 };
  let enabled = DEFAULTS.enabled;
  let delaySeconds = DEFAULTS.delaySeconds;
  let timerId = null;          // 대기 중인 스크롤 타이머
  let scheduledUrl = null;     // 타이머가 걸린 URL (중복 ended 방지)
  let lastUrl = location.href;
  let programmaticUntil = 0;   // 확장 자체 스크롤 직후에는 사용자 입력으로 보지 않음
  let holding = false;         // 종료 후 딜레이 대기 중: 자동 리플레이를 막기 위해 정지 유지
  let endPosition = 0;         // 종료 시점의 위치(duration 근방) — 리플레이로 되감겼을 때 되돌릴 위치

  const clampDelay = (v) => Math.min(30, Math.max(0, parseInt(v, 10) || 0));
  const isProgrammatic = () => Date.now() < programmaticUntil;
  // /shorts, /shorts/<id>, /shorts/<id>?si=... 만 Shorts로 인정한다 (/shortsfoo 같은 경로는 제외).
  const isShortsUrl = () => /^https:\/\/www\.youtube\.com\/shorts(?:\/|\?|#|$)/.test(location.href);

  function cancelTimer() {
    if (timerId !== null) { clearTimeout(timerId); timerId = null; }
    scheduledUrl = null;
    holding = false;
  }

  function schedule() {
    if (!enabled || !isShortsUrl()) return;
    cancelTimer();
    scheduledUrl = location.href;
    timerId = setTimeout(() => {
      timerId = null;
      const targetUrl = scheduledUrl; // 타이밍을 잰 URL을 유지해 스크롤 시도 시 비교한다.
      scheduledUrl = null;
      holding = false;
      doScrollNext(targetUrl);
    }, delaySeconds * 1000);
  }

  function onUrlChanged() {
    const url = location.href;
    if (url === lastUrl) return;
    const wasProgrammatic = isProgrammatic();
    lastUrl = url;
    // Shorts를 벗어났으면(일반 영상 등) 프로그램 매틱 여부와 무관하게 대기 타이머를 취소한다.
    // 우리 스크롤이 만든 Shorts 내 URL 변경은 타이머를 건드리지 않는다 (다음 영상의 ended에서 다시 예약).
    if (!isShortsUrl() || !wasProgrammatic) cancelTimer();
    // URL이 Shorts로 확정된 시점에 새 video를 바로 찾아 리스너·loop 설정을 적용한다.
    ensureVideoAttached();
  }

  // 정지 유지 강제: 루프를 끄고, 리플레이로 0부터 되감겼으면 종료 위치로 되돌린 뒤 정지한다.
  // 딜레이 전체 동안 폴링으로 계속 호출하므로 YouTube가 다시 play()를 불러도 마지막 프레임에서 멈춘다.
  function enforceHold() {
    if (!isShortsUrl()) { holding = false; return; } // Shorts를 벗어난 뒤 일반 영상을 정지시키지 않는다.
    if (!holding || !enabled) return;
    const video = currentVideo();
    if (!video) return;
    video.loop = false;
    if (Number.isFinite(video.duration) && video.duration > 0 && endPosition > 0 && video.currentTime < endPosition - 0.5) {
      try { video.currentTime = endPosition; } catch { /* seek 실패 무시 */ }
    }
    if (!video.paused) video.pause();
  }

  // 종료 시점: 타이머 예약 + 정지 유지 진입. endPosition을 잡아둔다.
  function holdEnded() {
    const video = currentVideo();
    if (video && Number.isFinite(video.duration) && video.duration > 0) endPosition = Math.max(0, video.duration - 0.05);
    else if (video) endPosition = video.currentTime;
    holding = true;
    enforceHold();
  }

  function onEnded() {
    if (!enabled || !isShortsUrl()) return; // 일반 영상의 ended에 타이머를 걸지 않는다.
    if (timerId !== null && scheduledUrl === location.href) return; // 같은 영상의 중복 ended
    schedule();
    holdEnded();
  }

  // 대기 중의 play/playing은 자동 리플레이로 간주해 무조건 정지 유지한다 (타이머는 계속 대기).
  function onPlay() {
    if (holding) enforceHold();
  }

  function waitForUrlChange(startUrl, timeoutMs = 400) {
    return new Promise((resolve) => {
      const deadline = Date.now() + timeoutMs;
      const tick = () => {
        if (location.href !== startUrl || Date.now() >= deadline) resolve(location.href !== startUrl);
        else setTimeout(tick, 50);
      };
      tick();
    });
  }

  // shadow DOM을 뚫어서 <video>를 찾는다.
  function findVideo(root = document) {
    if (root && typeof root.querySelector === 'function') {
      const direct = root.querySelector('video');
      if (direct) return direct;
    }
    if (root && typeof root.querySelectorAll === 'function') {
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) {
          const found = findVideo(el.shadowRoot);
          if (found) return found;
        }
      }
    }
    return null;
  }

  // shadow 경계를 넘나들며 부모 체인을 순회한다 (el, ..., host, ..., document).
  function* parentChain(el) {
    let node = el;
    while (node) {
      yield node;
      const root = typeof node.getRootNode === 'function' ? node.getRootNode() : null;
      if (root && root.host) node = root.host;
      else node = node.parentElement || null;
    }
  }

  function currentVideo() { return findVideo(document); }

  async function tryKeyboardNext(targetUrl) {
    const startUrl = location.href;
    const video = currentVideo();
    const targets = [];
    if (video) targets.push(video);
    if (document.activeElement && document.activeElement !== document.body) targets.push(document.activeElement);
    targets.push(document);
    for (const target of targets) {
      // 각 시도 직전 URL을 확인한다: 타이밍을 잰 URL과 달라졌으면(다른 영상으로 이동) 더 시도하지 않는다.
      if (targetUrl !== null && location.href !== targetUrl) return false;
      for (const type of ['keydown', 'keypress', 'keyup']) {
        target.dispatchEvent(new KeyboardEvent(type, {
          key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, which: 40,
          bubbles: true, composed: true, cancelable: true,
        }));
      }
      if (await waitForUrlChange(startUrl, 150)) return true;
    }
    return false;
  }

  async function tryScrollNext(targetUrl) {
    const startUrl = location.href;
    const video = currentVideo();
    if (video) {
      for (const el of parentChain(video)) {
        if (targetUrl !== null && location.href !== targetUrl) return false; // URL이 바뀌었으면 스크롤하지 않는다.
        if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
          el.scrollBy({ top: el.clientHeight, behavior: 'auto' });
          if (await waitForUrlChange(startUrl)) return true;
        }
      }
    }
    if (targetUrl !== null && location.href !== targetUrl) return false; // URL이 바뀌었으면 스크롤하지 않는다.
    window.scrollBy({ top: window.innerHeight, behavior: 'auto' });
    return waitForUrlChange(startUrl);
  }

  async function tryWheelNext(targetUrl) {
    const startUrl = location.href;
    if (targetUrl !== null && location.href !== targetUrl) return false; // URL이 바뀌었으면 스크롤하지 않는다.
    const target = currentVideo() || document;
    target.dispatchEvent(new WheelEvent('wheel', { deltaY: window.innerHeight, deltaMode: 0, bubbles: true, composed: true, cancelable: true }));
    document.dispatchEvent(new WheelEvent('wheel', { deltaY: window.innerHeight, deltaMode: 0, bubbles: true, composed: true, cancelable: true }));
    return waitForUrlChange(startUrl);
  }

  async function doScrollNext(targetUrl) {
    if (!enabled || !isShortsUrl()) return;
    // 타이머가 만료됐어도 URL이 처음 타이밍을 잿던 URL과 달라졌으면(다른 영상으로 이동) 스크롤하지 않는다.
    if (targetUrl !== null && location.href !== targetUrl) return;
    programmaticUntil = Date.now() + 1200;
    if (await tryKeyboardNext(targetUrl)) return;
    if (await tryScrollNext(targetUrl)) return;
    await tryWheelNext(targetUrl);
    // 모두 실패하면 다음 영상의 ended에서 다시 예약한다 (잘못 건너뛰지 않음).
  }

  function attachVideo(video) {
    if (!video || video.dataset.lynAttached) return;
    video.dataset.lynAttached = '1';
    // 리스너는 URL과 무관하게 미리 붙인다. 새로고침 시 초기 URL이 아직 Shorts로
    // 확정되지 않았거나 SPA로 URL이 바뀔 수 있기 때문이다.
    video.addEventListener('ended', onEnded);
    video.addEventListener('play', onPlay);
    video.addEventListener('playing', onPlay);
  }

  // 모든 페이지에서 video를 찾아 리스너를 붙이되, 일반 영상의 loop는 바꾸지 않는다.
  // Shorts로 URL이 바뀌면 즉시(또는 폴링으로) loop를 해제해 ended를 받을 수 있게 한다.
  function ensureVideoAttached() {
    const video = findVideo(document);
    attachVideo(video);
    if (video && isShortsUrl()) video.loop = false; // 루프 시 ended가 안 와 처음부터 반복되는 것 방지
  }

  // ended 이벤트가 안 오는 경우(루프 등)의 폴백: 재생 중 끝 근처에 도달하면 타이머 예약.
  function checkNearEnd() {
    if (!isShortsUrl()) return;
    if (holding) { enforceHold(); return; }
    const video = findVideo(document);
    if (!video || video.paused || video.readyState < 2) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    if (video.currentTime > 0 && video.currentTime >= video.duration - 0.2) onEnded();
  }

  // 딜레이 전체 동안 정지 유지 (YouTube가 play를 다시 불러도 즉시 되돌린다).
  setInterval(enforceHold, 100);

  // --- 초기화 ---
  ensureVideoAttached();
  new MutationObserver(ensureVideoAttached)
    .observe(document.documentElement, { childList: true, subtree: true });
  setInterval(ensureVideoAttached, 300);
  setInterval(checkNearEnd, 200);

  chrome.storage.sync.get(['enabled', 'delaySeconds'], (items) => {
    if (typeof items.enabled === 'boolean') enabled = items.enabled;
    if (typeof items.delaySeconds === 'number') delaySeconds = clampDelay(items.delaySeconds);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if ('enabled' in changes) enabled = Boolean(changes.enabled.newValue);
    if ('delaySeconds' in changes) {
      delaySeconds = clampDelay(changes.delaySeconds.newValue);
      if (timerId !== null) schedule(); // 딜레이 변경 시 현재 대기 타이머를 새 값으로 재시작
    }
    if (!enabled) cancelTimer();
  });

  // --- URL 변경 감지: history 패치 + popstate + 폴링(안전장치) ---
  if (!history.__lynPatched) {
    history.__lynPatched = true;
    for (const method of ['pushState', 'replaceState']) {
      const original = history[method].bind(history);
      history[method] = function (...args) { const r = original(...args); onUrlChanged(); return r; };
    }
  }
  window.addEventListener('popstate', onUrlChanged);
  setInterval(() => { if (location.href !== lastUrl) onUrlChanged(); }, 500);

  // --- 사용자 스크롤/키 입력: 대기 중인 타이머 초기화 (URL 변경보다 먼저 취소) ---
  document.addEventListener('wheel', (e) => { if (e.deltaY > 0 && !isProgrammatic()) cancelTimer(); }, { passive: true });
  document.addEventListener('touchmove', () => { if (!isProgrammatic()) cancelTimer(); }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(e.key) && !isProgrammatic()) cancelTimer();
  });
})();
