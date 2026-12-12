# Screen Recorder · Chrome Extension

**English** · [简体中文](README.zh-CN.md)

> Record microphone audio, camera video, or your screen locally in Chrome. Audio recordings support WebM, M4A, and WAV. Camera and screen recordings support MP4 and WebM. Available formats depend on the browser. Recordings stay on your device.

Current version: **v1.0.7**

Available on [Chrome Web Store · Screen Recorder](https://chromewebstore.google.com/detail/%E5%B1%8F%E5%B9%95%E5%BD%95%E5%88%B6/pjnhidbbbagcgakpkbgpddlemjjeeded) — install it directly.

## Documentation

| File | Contents |
|---|---|
| `README.md` (this file) | English version, shown by default on the repository home page |
| `README.zh-CN.md` | Simplified Chinese version (简体中文) |
| `CHANGELOG.md` | Release notes per version — start here for releases and troubleshooting |
| `chrome-store/store-description.md` | Chrome Web Store listing (bilingual, for review and end users) |

## Features

| Feature | Description |
|---|---|
| 🎙️ Audio recording | Pick a microphone device, live monitoring via audio feedback, elapsed time display |
| 📹 Camera recording | Choose camera and microphone, toggle whether audio is recorded, preview the picture before starting |
| 🖥️ Screen recording | Choose a tab, window, or screen. Enable system audio in the browser’s share dialog and optionally add a microphone in the extension. |
| ⏱️ Recording status | Extension icon blinks while recording; the popup shows a live timer and lets you stop anytime |
| 📜 History & playback | Play and delete saved recordings, or download a file in its recorded format. |
| 🔐 Permission guide | Opens a guide page when device permission is missing, with requesting / success / failure states and a retry entry |

## Usage

For everyday use, install from the Chrome Web Store link above — no build needed. The steps below load the extension from source for development and debugging:

1. Run `npm install` and `npm run build`
2. Open `chrome://extensions` and enable "Developer mode" in the top-right corner
3. Click "Load unpacked" and select the `extension/` directory in this project
4. Click the extension icon, choose a recording type, and start
5. Allow microphone or camera access when prompted. For each screen recording, choose what to share in the browser’s dialog.

After changing the source, re-run `npm run build` and click "Reload" for the extension in `chrome://extensions`.

## Detailed guide

### 1. Audio recording

1. Click the microphone icon and pick a microphone from the list
2. Enable "Play audio feedback" to hear what the microphone captures in real time
3. Once recording starts the popup hides automatically; reopen the extension anytime to check elapsed time
4. Click stop; the recording is saved to history and the playback page opens, where you can play or download the audio

### 2. Camera recording

1. Click the camera icon and choose camera and microphone
2. Use the audio toggle to decide whether sound is recorded (when off, the preview does not occupy the microphone)
3. Preview the picture before starting
4. Once recording starts the popup hides automatically; stopping opens the playback page

### 3. Screen recording

1. Choose screen recording. MP4 uses H.264 (AVC3) so the shared window can change size during recording. Browsers without AVC3 recording support use WebM.
2. After clicking start, the browser shows its share picker; choose a tab / screen / window
3. To include system audio, select the audio option in the share dialog if available. To include your voice as well, enable the microphone in the extension before starting.
4. If the optional microphone is unavailable, screen recording continues. Open the popup to see the warning, elapsed time, and stop button.

### 4. Playback and download

After the recording is saved to history, the extension opens its playback tab. You can start another recording while the previous one is saving. If saving fails, reopen the popup to download the file directly or retry. The file stays available while the extension is running in the current browser session.

## Tech stack and implementation

| Layer | Choice |
|---|---|
| UI | React 18.2 + TypeScript 5.9 + Ant Design 5 |
| Build | Webpack 5 (transpiled with Babel 7), 5 independent entry bundles |
| Recording | The browser’s native `MediaRecorder` records streams captured through `navigator.mediaDevices`. |
| Runtime | Manifest V3 service worker + offscreen document; the offscreen document keeps recording after the popup closes |
| Storage | IndexedDB stores recordings and covers. The offscreen document holds active recordings and pending saves. `chrome.storage.session` stores the playback tab ID |
| Other | `web-browser-utils`, `core-js` |

Popup views switch via component state, not routing — the project has no router dependency.

### Extension permissions

`extension/manifest.json` declares only `offscreen` and `storage`. The extension uses `getUserMedia` for microphone and camera access and `getDisplayMedia` for screen sharing. Chrome can remember device permissions and asks the user to choose a source for each screen recording.

Earlier versions declared `audioCapture` / `videoCapture`. These are valid only for Chrome packaged apps and cause a load error in extensions; they were removed in v1.0.5. **Do not add them back.**

## Development and build

```bash
npm install            # install dependencies
npm run type-check     # tsc --noEmit, type check
npm run dev            # development build, builds the 5 entries in sequence
npm run build          # production build, builds the 5 entries in sequence
npm run start          # webpack-dev-server for local debugging
```

To build a single entry (`popup` / `offscreen` / `record` / `permision` / `background`), append `:prod` for the production variant:

```bash
npm run popup
npm run popup:prod
npm run background:prod
npm run offscreen:prod
npm run record:prod
npm run permision:prod
```

Both `dev` and `build` bundle the 5 entries into their corresponding directories under `extension/`; output filenames carry a content hash, and entry HTML is updated automatically by `html-webpack-plugin`.

## Project structure

```
record-extension/
├── src/
│   ├── app.tsx / index.tsx / index.css   # Popup entry and global styles
│   ├── views/main/                       # Main popup view
│   ├── components/                       # UI components (incl. icons/, media-error-tip/)
│   ├── styles/                           # Design tokens and styles
│   ├── assets/                           # Static assets
│   ├── pages/
│   │   ├── offscreen/                    # Offscreen document; actual recording happens here
│   │   ├── permision/                    # Permission guide page
│   │   └── record/                       # Playback page
│   ├── background/                       # Service worker messaging and state
│   ├── utils/                            # Devices, recording manager, IndexedDB, tabs, messaging
│   ├── interface/                        # Types, commands, enums
│   └── env.d.ts / assets.d.ts            # Type declarations
├── extension/                            # Loadable extension build output
│   ├── manifest.json
│   ├── background/
│   ├── pages/
│   └── icon/
├── scripts/                              # 7 webpack configs (base + 5 entries + dev)
├── design/                               # UI mockups and screenshot source (local, gitignored)
├── chrome-store/                         # Chrome Web Store assets (see below)
├── public/                               # HTML template index.html
├── CHANGELOG.md
├── README.md                             # English (rendered on the repo home page)
└── README.zh-CN.md                       # Simplified Chinese
```

## Store assets

Everything needed for a Chrome Web Store listing lives in `chrome-store/` — 9 files:

| File | Purpose | Spec |
|---|---|---|
| `store-description.md` | Store listing (bilingual) | — |
| `icon-128.png` | Extension icon | 128×128 |
| `promo-tile-small-440x280.png` | Small promo tile | 440×280 |
| `promo-tile-marquee-1400x560.png` | Marquee promo tile (largest) | 1400×560 |
| `screenshot-1.png` | Home · choose recording type | 1280×800 |
| `screenshot-2.png` | Microphone · audio feedback | 1280×800 |
| `screenshot-3.png` | Camera · picture preview | 1280×800 |
| `screenshot-4.png` | Recording · status and timer | 1280×800 |
| `screenshot-5.png` | History · playback and download | 1280×800 |

Screenshot PNGs are committed in `chrome-store/`. To regenerate them after UI changes, load `design/store-screenshots.html` locally in headless Chrome, switch scenes with URL hash `#s1` to `#s5`, and export each at a 1280×800 window size. The two promo tiles are opaque 24-bit PNGs generated from `design/promo-tiles.html` (`#small` / `#marquee`). `design/` holds the mockups and generator sources, is listed in `.gitignore`, **is not distributed with the repository**, and is not part of the upload assets.

## Custom development · front-end multimedia

The maintainer of this project takes on **solo developer** custom work in front-end multimedia, with remote collaboration, either as a full project or a single feature module.

| Area | Scope |
|---|---|
| Real-time media | WebRTC publishing / playback, connection and signaling flows, screen sharing, multi-platform adaptation, weak-network optimization |
| Web players | VOD / live players, MSE and WebCodecs decoding, H.265 / AV1 codec support, A/V sync, custom demuxers |
| Capture & recording | `getUserMedia` / `getDisplayMedia` capture, local recording and playback, recording asset management and export |
| Other front-end multimedia | Player SDK wrapping, audio/video processing pipelines, feature extensions and performance tuning for existing projects |

For inquiries, open an issue in the [GitHub repository](https://github.com/fjqgx/record-extension).

## Version history

Currently v1.0.7. See [CHANGELOG.md](./CHANGELOG.md) for features and fixes per release.
