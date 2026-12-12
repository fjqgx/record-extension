# 屏幕录制 · Chrome 扩展

[English](README.md) · **简体中文**

> 在 Chrome 中本地录制麦克风、摄像头或屏幕。录音支持 WebM、M4A 和 WAV，摄像头和录屏支持 MP4 和 WebM。可选格式取决于浏览器。录制内容仅保存在本机。

当前版本：**v1.0.7**

已上架 [Chrome Web Store · 屏幕录制](https://chromewebstore.google.com/detail/%E5%B1%8F%E5%B9%95%E5%BD%95%E5%88%B6/pjnhidbbbagcgakpkbgpddlemjjeeded)，可直接安装使用。

## 文档导航

| 文档 | 内容 |
|---|---|
| `README.md` | 英文版，GitHub 仓库首页默认展示 |
| `README.zh-CN.md`（本文件） | 中文版：项目概览、功能说明、开发与构建、目录结构 |
| `CHANGELOG.md` | 各版本的变更记录（发版/排障先看这里） |
| `chrome-store/store-description.md` | Chrome Web Store 产品详情（中英双语，面向审核与用户） |

## 功能特性

| 功能 | 说明 |
|---|---|
| 🎙️ 音频录制 | 选择麦克风设备、耳返实时监听、录制时长显示 |
| 📹 摄像头录制 | 选择摄像头与麦克风、可开关是否录制声音、开始录制前可预览画面 |
| 🖥️ 屏幕录制 | 可录制标签页、窗口或整个屏幕。在浏览器分享框中选择是否共享系统声音，在扩展中选择是否同时录入麦克风。 |
| ⏱️ 录制状态 | 录制中扩展图标闪烁，Popup 显示实时计时，可随时停止 |
| 📜 历史回放 | 可播放、删除已保存的录制，也可按录制时的格式下载文件。 |
| 🔐 权限引导 | 设备权限未授予时打开引导页，含请求中 / 成功 / 失败状态与重试入口 |

## 使用方式

直接使用请从文首的 Chrome Web Store 链接安装，无需构建。以下步骤是从源码本地加载，用于开发与调试：

1. 执行 `npm install` 与 `npm run build`
2. 打开 `chrome://extensions`，开启右上角「开发者模式」
3. 点「加载已解压的扩展程序」，选择项目下的 `extension/` 目录
4. 点击扩展图标，选择录制类型并开始
5. 使用麦克风或摄像头时，按浏览器提示授权。每次录屏都需在浏览器分享框中选择共享内容。

源码改动后重新执行 `npm run build`，再在 `chrome://extensions` 点该扩展的「重新加载」。

## 详细说明

### 1. 音频录制

1. 点击麦克风图标，在列表中选择要使用的麦克风
2. 打开「播放耳返」可实时听到麦克风采集的声音
3. 点击开始录制后 Popup 自动隐藏，可随时点开扩展查看录制时长
4. 点击停止录制，写入历史并跳转到回放页，可播放或下载音频

### 2. 摄像头录制

1. 点击摄像头图标，选择摄像头与麦克风
2. 通过音频开关决定是否同时录制声音（关闭时预览不会占用麦克风）
3. 可在开始录制前预览画面
4. 点击开始录制后 Popup 自动隐藏；停止后进入回放页

### 3. 屏幕录制

1. 选择屏幕录制。MP4 使用 H.264（AVC3），支持录制中调整共享窗口大小。浏览器不支持 AVC3 录制时使用 WebM。
2. 点击开始录制后，浏览器弹出共享选择框，选择 Tab / 屏幕 / 应用
3. 如需录入系统声音，在分享框中勾选可用的音频选项。如需同时录入人声，在开始录制前打开扩展中的麦克风开关。
4. 如果选用的麦克风不可用，扩展会继续录屏。打开弹窗可以看到提示、录制时长和停止按钮。

### 4. 回放与下载

录制成功写入历史后，扩展会打开对应的回放页。上一段保存期间可以开始下一段。保存失败时，重新打开弹窗可直接下载文件或重试保存。待恢复的文件在当前浏览器会话中由运行中的扩展临时保留。

## 技术栈与实现

| 层 | 选型 |
|---|---|
| 界面 | React 18.2 + TypeScript 5.9 + Ant Design 5 |
| 构建 | Webpack 5（Babel 7 转译），5 个独立入口分别打包 |
| 录制 | 通过 `navigator.mediaDevices` 采集媒体流，使用浏览器原生 `MediaRecorder` 录制。 |
| 运行载体 | Manifest V3 service worker + offscreen document；Popup 关闭后由离屏文档继续录制 |
| 存储 | IndexedDB 保存录制文件和封面。离屏页维护当前录制和待保存文件，`chrome.storage.session` 保存回放标签 ID |
| 其他 | `web-browser-utils`、`core-js` |

Popup 界面靠组件 state 切换，不使用路由，项目也没有路由依赖。

### 扩展权限

`extension/manifest.json` 只声明 `offscreen` 和 `storage`。麦克风和摄像头通过 `getUserMedia` 采集，屏幕通过 `getDisplayMedia` 共享。Chrome 可以记住设备权限，每次录屏时都会请用户选择共享内容。

早期曾声明 `audioCapture` / `videoCapture`，这两项仅 Chrome packaged app 可用，扩展加载会直接报错，v1.0.5 已移除，**不要再加回来**。

## 开发与构建

```bash
npm install            # 安装依赖
npm run type-check     # tsc --noEmit，类型检查
npm run dev            # 开发构建，逐个构建 5 个入口
npm run build          # 生产构建，逐个构建 5 个入口
npm run start          # webpack-dev-server 本地调试
```

单独构建某个入口（`popup` / `offscreen` / `record` / `permision` / `background`），生产版加 `:prod` 后缀：

```bash
npm run popup
npm run popup:prod
npm run background:prod
npm run offscreen:prod
npm run record:prod
npm run permision:prod
```

`dev` 与 `build` 都是把 5 个入口依次打包到 `extension/` 对应目录；构建产物带内容 hash 文件名，入口 HTML 由 `html-webpack-plugin` 自动更新。

## 项目结构

```
record-extension/
├── src/
│   ├── app.tsx / index.tsx / index.css   # Popup 入口与全局样式
│   ├── views/main/                       # Popup 主视图
│   ├── components/                       # 界面组件（含 icons/、media-error-tip/）
│   ├── styles/                           # 设计 token 与样式
│   ├── assets/                           # 静态资源
│   ├── pages/
│   │   ├── offscreen/                    # 离屏文档，实际录制在此进行
│   │   ├── permision/                    # 权限引导页
│   │   └── record/                       # 录制回放页
│   ├── background/                       # service worker 消息与状态管理
│   ├── utils/                            # 设备、录制管理、IndexedDB、tabs、消息等
│   ├── interface/                        # 类型、命令与枚举
│   └── env.d.ts / assets.d.ts            # 类型声明
├── extension/                            # 可直接加载的扩展产物
│   ├── manifest.json
│   ├── background/
│   ├── pages/
│   └── icon/
├── scripts/                              # 7 个 webpack 配置（base + 5 入口 + dev）
├── design/                               # 界面设计稿与截图生成源（本地，已忽略）
├── chrome-store/                         # Chrome 商店发布素材（见下）
├── public/                               # HTML 模板 index.html
├── CHANGELOG.md
├── README.md                             # 英文版（仓库首页默认展示）
└── README.zh-CN.md                       # 中文版（本文件）
```

## 发布素材

上架 Chrome Web Store 需要的内容统一放在 `chrome-store/`，共 9 个文件：

| 文件 | 用途 | 规格 |
|---|---|---|
| `store-description.md` | 商店产品详情（中英双语） | — |
| `icon-128.png` | 扩展图标 | 128×128 |
| `promo-tile-small-440x280.png` | 小型宣传图块 | 440×280 |
| `promo-tile-marquee-1400x560.png` | 跑马灯宣传图块（最大） | 1400×560 |
| `screenshot-1.png` | 首页 · 选择录制类型 | 1280×800 |
| `screenshot-2.png` | 麦克风录制 · 耳返监听 | 1280×800 |
| `screenshot-3.png` | 摄像头录制 · 画面预览 | 1280×800 |
| `screenshot-4.png` | 录制中 · 状态与计时 | 1280×800 |
| `screenshot-5.png` | 历史记录 · 回放与下载 | 1280×800 |

截图成品已随 `chrome-store/` 入库。界面改动后若需重新生成，可在本地用 Chrome 无头模式加载 `design/store-screenshots.html`，通过 URL hash `#s1` ～ `#s5` 切换场景、窗口尺寸 1280×800 逐张导出；两张宣传图为不带透明通道的 24-bit PNG，生成源是 `design/promo-tiles.html`（`#small` / `#marquee`）。`design/` 是设计稿与生成源目录，已加入 `.gitignore`，**不随仓库分发**，也不属于上传素材。

## 前端多媒体项目定制

本项目维护者以**个人开发者**身份承接前端多媒体方向的项目定制与功能开发，支持远程协作，可按完整项目或单个功能模块合作。

| 方向 | 可承接内容 |
|---|---|
| 实时音视频 | WebRTC 推拉流、连接与信令流程、屏幕共享、多端适配与弱网体验优化 |
| Web 播放器 | 点播 / 直播播放器、MSE 与 WebCodecs 解码、H.265 / AV1 等编码格式支持、音视频同步与自定义 demuxer |
| 采集与录制 | `getUserMedia` / `getDisplayMedia` 采集、本地录制与回放、录制产物管理与导出 |
| 其他前端多媒体 | 播放器 SDK 封装、音视频处理链路、既有项目功能扩展与性能调优 |

有定制需求可在 [GitHub 仓库](https://github.com/fjqgx/record-extension) 提交 Issue 联系。

## 版本历史

当前 v1.0.7。各版本的功能与修复明细见 [CHANGELOG.md](./CHANGELOG.md)。
