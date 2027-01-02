[English](README.md) | [한국어](README_KR.md)

# Lyn YouTube Short Scroller

YouTube Shorts가 끝난 뒤, 설정한 딜레이(초)만큼 기다렸다가 자동으로 다음 Shorts로 스크롤하는 Chrome 확장입니다.

## 설치 (개발 빌드)

```bash
git clone https://github.com/lynheo/LynYoutubeShortScroller.git
cd LynYoutubeShortScroller
npm run build
```

`chrome://extensions` → 개발자 모드 켜기 → **압축 해제한 확장 프로그램 추가** → `output/` 폴더 선택

또는 `output.zip`을 Chrome Web Store에 업로드해 배포합니다.

## 사용법

1. 툴바 아이콘 클릭 → **자동 스크롤 On/Off** 스위치
2. **딜레이(초)**를 숫자 입력 또는 슬라이더로 설정 (0–30초, 기본 3초, 변경 즉시 저장)
3. Shorts를 재생하면 영상이 끝난 뒤 딜레이만큼 기다렸다가 다음 Shorts로 자동 스크롤
4. 딜레이 중에 직접 스크롤하면 타이머가 초기화됩니다
5. 딜레이 중 다른 영상으로 이동하면 예약된 스크롤은 취소됩니다 (스크롤 시도 시 URL이 타이밍을 잰 URL과 다르면 스크롤하지 않음)

## 요구사항

- Chrome (Manifest V3, Chrome 88+)
- Node.js 18+ (빌드 시에만 필요)

## 개발

```bash
npm run watch   # src/ 변경 시 자동 재빌드
npm test        # 빌드 테스트
```
