import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const START_URL = 'https://www.youtube.com/shorts/abc123';
const OTHER_URL = 'https://www.youtube.com/shorts/xyz789';
const WATCH_URL = 'https://www.youtube.com/watch?v=watch123';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// src/content.js를 최소 스텁 환경에서 실행하고, ended 발생·URL 변경·이벤트 발행을 관찰할 수 있게 한다.
// initialUrl로 watch 페이지에서 시작해 Shorts로 SPA(pushState) 전환하는 경우를 재현할 수 있다.
function loadContent(delaySeconds = 1, initialUrl = START_URL) {
  const location = { href: initialUrl };
  const counts = { videoEvents: [], documentEvents: [], windowScrollBy: 0 };

  const video = {
    dataset: {},
    loop: false,
    paused: true,
    currentTime: 10,
    duration: 10,
    readyState: 4,
    handlers: {},
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); },
    dispatchEvent(ev) { counts.videoEvents.push(ev); return true; },
    pause() { this.paused = true; },
  };

  const body = {};
  const documentStub = {
    body,
    activeElement: body,
    documentElement: {},
    handlers: {},
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); },
    dispatchEvent(ev) { counts.documentEvents.push(ev); return true; },
    querySelector(sel) { return sel === 'video' ? video : null; },
    querySelectorAll() { return []; },
  };

  const windowStub = {
    innerHeight: 800,
    handlers: {},
    addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); },
    scrollBy() { counts.windowScrollBy++; },
  };

  const history = {
    pushState(url) { location.href = url; },
    replaceState(url) { location.href = url; },
  };

  class KeyboardEvent {
    constructor(type, init) { this.type = type; Object.assign(this, init); }
  }
  class WheelEvent {
    constructor(type, init) { this.type = type; Object.assign(this, init); }
  }
  class MutationObserver {
    constructor() {}
    observe() {}
  }

  const sandbox = {
    location,
    history,
    window: windowStub,
    document: documentStub,
    KeyboardEvent,
    WheelEvent,
    MutationObserver,
    setTimeout,
    clearTimeout,
    setInterval,
    chrome: {
      storage: {
        sync: { get(_keys, cb) { cb({ enabled: true, delaySeconds }); } },
        onChanged: { addListener() {} },
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(new URL('../src/content.js', import.meta.url), 'utf8'), sandbox);

  return {
    location,
    counts,
    video,
    // 콘텐츠 스크립트가 패치한 history.pushState를 거쳐 URL을 바꾼다 (YouTube SPA 네비게이션 흉내).
    navigate(url) { history.pushState(url); },
    triggerEnded() { for (const fn of video.handlers.ended ?? []) fn(); },
    // history 패치를 거치지 않고 URL을 직접 바꾸는 경우를 흉내낸다 (감지 누락/이동 중 URL 변경).
    setUrlDirectly(url) { location.href = url; },
  };
}

test('딜레이 중 URL이 바뀌면(타이밍을 잰 URL과 다르면) 스크롤하지 않는다', async () => {
  const env = loadContent(1);
  env.triggerEnded();
  await sleep(100);
  env.setUrlDirectly(OTHER_URL);
  await sleep(1400);
  assert.equal(env.counts.videoEvents.length, 0, 'video에 키 이벤트가 발행되지 않아야 한다');
  assert.equal(env.counts.documentEvents.length, 0, 'document에 키/휠 이벤트가 발행되지 않아야 한다');
  assert.equal(env.counts.windowScrollBy, 0, 'window.scrollBy가 호출되지 않아야 한다');
});

test('타이머 만료 후(스크롤 시도 중) URL이 바뀌면 남은 시도를 중단한다', async () => {
  const env = loadContent(1);
  env.triggerEnded();
  await sleep(1100); // 타이머 만료 → 첫 대상(video)에 키를 발행하고 URL 변경을 기다리는 중
  env.setUrlDirectly(OTHER_URL);
  await sleep(900);
  assert.ok(env.counts.videoEvents.some((ev) => ev.type === 'keydown'), '첫 대상(video)에는 키를 발행한다');
  assert.equal(env.counts.documentEvents.length, 0, '두 번째 대상(document)에는 키를 발행하지 않아야 한다');
  assert.equal(env.counts.windowScrollBy, 0, 'window.scrollBy가 호출되지 않아야 한다');
});

test('URL이 그대로면 스크롤 시도가 진행된다', async () => {
  const env = loadContent(1);
  env.triggerEnded();
  await sleep(1400);
  assert.ok(env.counts.videoEvents.some((ev) => ev.type === 'keydown'), 'video에 키 이벤트가 발행되어야 한다');
  assert.ok(env.counts.documentEvents.length > 0 || env.counts.windowScrollBy > 0, '다음 스크롤 백업까지 진행되어야 한다');
});

test('매니페스트는 youtube.com 전체에 주입한다 (watch→shorts pushState 전환 대비)', () => {
  const manifest = JSON.parse(readFileSync(new URL('../src/manifest.json', import.meta.url), 'utf8'));
  const matches = manifest.content_scripts.flatMap((s) => s.matches ?? []);
  assert.ok(matches.includes('https://www.youtube.com/*'), 'youtube.com 전체 매칭이 있어야 한다');
  assert.ok(!matches.some((m) => m.includes('/shorts')), 'shorts 전용 매칭이면 pushState 전환 시 주입되지 않는다');
});

test('일반 영상의 ended에는 스크롤을 예약하지 않는다', async () => {
  const env = loadContent(1, WATCH_URL);
  await sleep(400); // watch에서는 ended 동작 자체가 없어야 한다
  env.triggerEnded();
  await sleep(1400); // 딜레이가 지나도 스크롤 시도가 없어야 한다
  assert.equal(env.counts.videoEvents.length, 0, 'watch 영상에는 키 이벤트가 발행되지 않아야 한다');
  assert.equal(env.counts.documentEvents.length, 0, 'document에 키/휠 이벤트가 발행되지 않아야 한다');
  assert.equal(env.counts.windowScrollBy, 0, 'window.scrollBy가 호출되지 않아야 한다');
});

test('일반 영상에서 Shorts로 넘어온 뒤(첫 진입)에도 ended 후 스크롤이 작동한다', async () => {
  const env = loadContent(1, WATCH_URL);
  env.navigate(START_URL); // 새로고침 없이 pushState로만 진입 — 매니페스트가 shorts 전용이면 스크립트 자체가 없음
  await sleep(400); // ensureVideoAttached 폴링(300ms)이 새 Shorts video에 리스너를 붙인다
  env.triggerEnded();
  await sleep(1400);
  assert.ok(env.counts.videoEvents.some((ev) => ev.type === 'keydown'), 'Shorts 진입 후에는 키 스크롤이 발행되어야 한다');
  assert.ok(env.counts.documentEvents.length > 0 || env.counts.windowScrollBy > 0, '다음 스크롤 백업까지 진행되어야 한다');
});

test('Shorts 새로고침 초기 로딩에서 ended 이벤트가 먼저 와도 스크롤이 작동한다', async () => {
  // 새로고침 직후에는 콘텐츠 스크립트 실행 시점에 URL이 아직 Shorts로 확정되지 않을 수 있다.
  const env = loadContent(0, 'https://www.youtube.com/');
  env.setUrlDirectly(START_URL); // URL은 Shorts로 확정됐지만 history 패치를 거치지 않은 상황
  env.triggerEnded(); // 폴링 전에 ended 이벤트가 발생하는 타이밍
  await sleep(100);
  assert.ok(env.counts.videoEvents.some((ev) => ev.type === 'keydown'), '새로고침 후에도 ended 리스너가 동작해야 한다');
});

test('Shorts에서 일반 영상으로 나가면 대기 중인 타이머가 취소된다', async () => {
  const env = loadContent(1, START_URL);
  env.triggerEnded();
  await sleep(100);
  env.navigate(WATCH_URL);
  await sleep(1400);
  assert.equal(env.counts.videoEvents.length, 0, 'Shorts를 벗어난 뒤에는 스크롤하지 않아야 한다');
  assert.equal(env.counts.documentEvents.length, 0, 'document에 키/휠 이벤트가 발행되지 않아야 한다');
  assert.equal(env.counts.windowScrollBy, 0, 'window.scrollBy가 호출되지 않아야 한다');
});

// setInterval이 프로세스를 살려 두므로, 모든 테스트가 끝난 뒤 종료한다.
setTimeout(() => process.exit(0), 12000);
