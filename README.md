[English](README.md) | [한국어](README_KR.md)

# Lyn YouTube Short Scroller

A Chrome extension that automatically scrolls to the next YouTube Short after waiting for the configured delay (in seconds) when a Short ends.

## Installation (Development Build)

```bash
git clone https://github.com/lynheo/LynYoutubeShortScroller.git
cd LynYoutubeShortScroller
npm run build
```

Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the `output/` folder.

Alternatively, you can publish it by uploading `output.zip` to the Chrome Web Store.

## Usage

1. Click the toolbar icon → use the **Auto-scroll On/Off** switch.
2. Set the **Delay (seconds)** using the number input or slider (0–30 seconds, default: 3 seconds; changes are saved immediately).
3. When playing a Short, it will automatically scroll to the next Short after waiting for the configured delay once the video ends.
4. If you scroll manually during the delay, the timer is reset.
5. If you move to another video during the delay, the scheduled scroll is canceled (if the URL differs from the URL when the timer started, no scroll is performed).

## Requirements

- Chrome (Manifest V3, Chrome 88+)
- Node.js 18+ (required only for building)

## Development

```bash
npm run watch   # automatically rebuild when src/ changes
npm test        # run the build tests
```
