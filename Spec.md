# Spec.md — LynYoutubeShortScroller 상세 사양

제품의 요구사항과 상세 사양(구조·동작·규칙·테스트)을 담는다. 작업 규칙은 [AGENTS.md](AGENTS.md) 참고.

## 요구사항 (필수 동작)

| # | 요구사항 | 구현 |
|---|----------|------|
| 1 | 몇 초 뒤에 스크롤할지 세팅 UI | 팝업: 숫자 입력 + 슬라이더 (0–30초, 기본 3초) |
| 2 | On/Off 스위치 | 팝업 토글 스위치 (기본 ON) |
| 3 | 영상 종료 후 딜레이만큼 기다렸다가 다음으로 스크롤 | `content.js`의 `ended` 이벤트 → `setTimeout(delay * 1000)` → `ArrowDown` 키 → (백업) 스크롤 가능 조상/ `window.scrollBy` → (백업) `wheel` 이벤트 |
| 4 | 사용자가 스크롤해 URL이 바뀌면 타이머 초기화 | `wheel`/`keydown`/`touchmove` 감지 + `history.pushState/replaceState` 패치 + `popstate` + 500ms 폴링. 확장 자체 스크롤 직후 1200ms는 사용자 입력으로 보지 않음 |
| 4-1 | 스크롤 시도 시 URL이 타이밍을 잰 URL과 다르면 스크롤 취소 | 타이머 만료(스크롤 시도) 시점까지 URL이 예약 당시 `scheduledUrl`과 같아야 키/스크롤/휠 시도를 한다. 시도 도중 URL이 바뀌면(다른 영상으로 이동) 남은 시도를 중단한다 |
| 5 | 배포 가능한 빌드 결과물 | `npm run build` → `output/`(압축 해제 상태, `chrome://extensions`에서 바로 로드) + `output.zip`(Chrome Web Store 업로드) |

## 필요한 것 (개발 환경)

- Node.js ≥ 18 (`npm run build` / `npm test`)
- Google Chrome (또는 Chromium 기반 브라우저)
- Git, GitHub CLI `gh` (선택, `gh repo clone lynheo/LynYoutubeShortScroller`)
- 런타임 의존성: **없음** (순수 JS/HTML/CSS, Manifest V3)
- 빌드 의존성: **없음** (Node 내장 모듈만, ZIP은 `build.mjs`가 직접 생성 — STORE 무압축)

## 구조

```
src/
  manifest.json    MV3 매니페스트 (콘텐츠 스크립트: https://www.youtube.com/* — Shorts 진입이 pushState SPA 네비게이션인 경우에도 주입되도록; 실제 동작은 content.js의 isShortsUrl() 게이트로 Shorts 경로에서만)
  background.js    설치 시 기본값(enabled/delaySeconds/language) 초기화
  content.js       핵심 로직: ended 타이머, 사용자 스크롤/URL 감지, 다음 Shorts 이동
  popup.html/css/js  설정 UI (언어 선택 + 스위치 + 딜레이)
  locales/{en,ko}.json  언어별 UI 문자열 (없는 언어나 키는 en.json으로 폴백)
  icons/icon{16,32,48,128}.png   scripts/generate-icons.mjs 생성
build.mjs          src/ → output/ 복사 + output.zip 생성 (의존성 0)
scripts/generate-icons.mjs  아이콘 재생성 (npm run icons)
tests/build.test.mjs  ZIP 생성 단위 테스트 (node --test)
output/            빌드 결과물 (gitignore, 커밋 금지)
output.zip         스토어 업로드용 (gitignore, 커밋 금지)
```

## 동작 상세

- 타이머는 영상이 **완전히 끝난(`ended`) 직후**부터 시작한다. `play`(리플레이) 시에도 초기화.
- 딜레이 대기 중(타이머가 살아 있는 전체 기간)에는 YouTube의 자동 리플레이를 막기 위해 100ms 폴링으로 영상을 `pause()`시켜 **마지막 프레임에서 정지**한 상태로 기다렸다가 다음 영상으로 이동한다. 대기 중의 `play`/`playing`은 모두 자동 리플레이로 보고 다시 정지하며, 리플레이로 `currentTime`이 0으로 되감겼으면 종료 위치(`duration - 0.05`)로 되돌린다. `video.loop`도 끈다 (루프 시 `ended`가 안 와 처음부터 반복되기 때문).
- 딜레이 중 사용자가 `↓`/`↑`/`PgDn`/`PgUp`/`Home`/`End` 키나 마우스 휠로 스크롤하면 타이머 취소 → 새 영상이 끝날 때 다시 예약.
- URL 변경은 `pushState`/`replaceState` 패치로 즉시, 폴링으로 안전하게 감지. 우리 스크롤이 만든 URL 변경은 타이머에 영향 없음.
- 스크롤 시도 시 URL이 처음 타이밍을 잿던 URL(`scheduledUrl`)과 달라졌으면 스크롤하지 않고 취소한다. 딜레이 중 URL 변경은 `onUrlChanged`가 타이머를 취소하지만, 타이머가 이미 만료된 뒤(스크롤 시도 중) 다른 영상으로 이동하면 키/스크롤/휠 시도를 더 하지 않는다 (`doScrollNext`/`tryKeyboardNext`/`tryScrollNext`/`tryWheelNext`가 각 시도 직전 URL을 재확인).
- 콘텐츠 스크립트는 `youtube.com/*` 전체에 주입하되, `isShortsUrl()` 게이트로 타이머 예약·정지 유지(`enforceHold`)·loop 해제·near-end 폴백·스크롤 시도(`doScrollNext`)는 Shorts 경로에서만 한다. video 리스너는 URL과 무관하게 미리 붙여, 새로고침 시 초기 URL이 아직 Shorts로 확정되지 않은 경우에도 ended 이벤트를 놓치지 않는다. 일반 영상에서 Shorts로 넘어갈 때 YouTube는 `pushState`로 페이지 전체를 새로 로드하지 않으므로, shorts 전용 매칭이면 스크립트가 주입되지 않아 첫 진입부터 스크롤이 동작하지 않는다. URL 변경 시 `ensureVideoAttached`가 즉시 새 video를 찾고, 폴링(300ms)으로도 리스너 부착과 loop 해제를 보장한다. Shorts를 벗어나면 대기 타이머를 취소하고 일반 영상을 정지시키지 않는다.
- 설정은 `chrome.storage.sync` (`enabled`, `delaySeconds`, `language`)에 저장 → 팝업/콘텐츠 간 실시간 동기화, 딜레이를 바꾸면 대기 중인 타이머도 새 값으로 재시작.
- On/Off가 꺼지면 대기 중인 타이머를 취소하고 스크롤하지 않는다.
- 언어 선택은 자동 스크롤 스위치 위에 있다. 첫 설치 시 브라우저 UI 언어(`chrome.i18n.getUILanguage()`)를 기본값으로 저장하고, `en-US`/`ko-KR` 같은 코드는 언어 코드로 정규화한다. 언어별 문자열은 `locales/<언어>.json`에 분리하며, 파일이나 키가 없으면 `locales/en.json`의 영어 문자열로 대체한다.

## 개발 / 배포

```bash
npm run build     # src/ → output/ + output.zip
npm run watch     # src/ 변경 감지 자동 재빌드
npm test          # 빌드(ZIP) 단위 테스트
npm run icons     # 아이콘 재생성 (디자인 변경 시)
```

배포:
1. `npm run build`
2. `chrome://extensions` → 개발자 모드 ON → "압축 해제한 확장 프로그램 추가" → `output/` 폴더 선택
3. 스토어 업로드: `output.zip` 그대로 업로드

## 코드 규칙

- 런타임 코드는 의존성 없이 순수 JS. 콘텐츠 스크립트는 IIFE + `'use strict'`.
- 설정 변경은 즉시 `chrome.storage.sync.set` (팝업에서 Save 버튼 없음).
- `output/`, `output.zip`, `node_modules/`는 `.gitignore` 처리, 커밋 금지.
- 버전 변경 시 `manifest.json`과 팝업 푸터(`popup.html`) 버전 동기화.
- 빌드 후 `python3 -c "import zipfile; zipfile.ZipFile('output.zip').testzip()"` 로 ZIP 무결성 확인.

## 수동 테스트 시나리오

1. 팝업에서 딜레이 3초, ON → Shorts 재생 → 영상 종료 후 정확히 3초 뒤 다음 Shorts로 이동 확인
2. 딜레이 중 마우스 휠로 스크롤 → 타이머 취소, 다음 영상 종료 후 다시 3초 대기 확인
3. `↓` 키 입력 → 타이머 초기화 확인
4. 팝업 OFF → 영상 종료 후 이동하지 않음 확인
5. 딜레이 0초 → 종료 즉시 이동 확인
6. `output.zip`을 압축 해제해 새 프로필에서 로드 → 동일 동작 확인
7. 딜레이 중 다른 영상으로 이동(URL 변경) → 예약된 스크롤이 진행되지 않음 확인
8. 타이머 만료 직후 다른 영상으로 이동 → 남은 스크롤 시도가 중단됨 확인
9. 일반 영상(`watch`)을 보다가 Shorts를 클릭해 넘어온 뒤(새로고침 없이) 영상 종료 → 딜레이 후 자동 스크롤 확인
10. Shorts 페이지를 새로고침한 뒤 영상 종료 → 딜레이 후 자동 스크롤 확인
