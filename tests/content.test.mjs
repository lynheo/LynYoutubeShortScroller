import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const START_URL = 'https://www.youtube.com/shorts/abc123';
const OTHER_URL = 'https://www.youtube.com/shorts/xyz789';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// src/content.js를 최소 스텁 환경에서 실행하고, ended 발생·URL 변경·이벤트 발행을 관찰할 수 있게 한다.
function loadContent(delaySeconds = 1) {
  const location = { href: START_URL };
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

// setInterval이 프로세스를 살려 두므로, 모든 테스트가 끝난 뒤 종료한다.
setTimeout(() => process.exit(0), 8000);
