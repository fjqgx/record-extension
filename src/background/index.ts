/**
 *  扩展中的service-worker文件
 */

import { Cmd, Message, REGION_SNAPSHOT_KEY } from "../interface/index"

import DefaultIcon from "../assets/icon_16.png";
import RecordingIcon from "../assets/icon_recording_16.png";
import { createPlaybackTab } from "../utils/tabs";


const OFFSCREEN_DOCUMENT_PATH: string = '../pages/offscreen/index.html';

let offScreenContext: chrome.runtime.ExtensionContext | undefined = undefined;
// 防止多个 popup 并发触发 createDocument（Chrome 同一时刻只允许一个 offscreen 文档）
let creatingOffscreen: Promise<void> | null = null;

let taskId: number = 0;
let startTime: number = 0;
let timerId: number = 0;
let recordingIcon: boolean = false;
let playbackTimerId: number = 0;
// 区域框选页的 tabId，用于用户直接关闭标签页时兜底释放捕获流
let regionTabId: number = 0;

/**
 * MV3 Service Worker 空闲约 30 秒会被 Chrome 回收，内存变量随之丢失。
 * 把录制中的 taskId / startTime 落到 session storage，重启后可恢复。
 * 同一浏览器会话内有效，浏览器关闭即清除，符合录制状态的生命周期。
 */
const RECORD_STATE_KEY: string = 'recording_state';

interface RecordState {
  taskId: number;
  startTime: number;
}

function saveRecordState (): void {
  chrome.storage.session.set({ [RECORD_STATE_KEY]: { taskId, startTime } as RecordState });
}

async function loadRecordState (): Promise<RecordState | undefined> {
  const result = await chrome.storage.session.get(RECORD_STATE_KEY);
  return result[RECORD_STATE_KEY] as RecordState | undefined;
}

function clearRecordState (): void {
  chrome.storage.session.remove(RECORD_STATE_KEY);
}

// SW 重启后恢复录制状态，使图标闪烁与 Init 回报的计时不中断
loadRecordState().then((state: RecordState | undefined) => {
  if (state && state.taskId > 0) {
    taskId = state.taskId;
    startTime = state.startTime;
    startRecordingTimer();
  }
}).catch(() => {});

/**
 * 获取offscreen句柄
 */
function getOffScreen (): Promise<void> {
  return new Promise((resolve, reject) => {
    if (offScreenContext) {
      resolve();
    } else {
      chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)]}).then((contextArr: chrome.runtime.ExtensionContext[]) => {
        if (contextArr.length > 0) {
          offScreenContext = contextArr[0];
          resolve();
        } else {
          reject();
        }
      });
    }
  })
}

function createOffScreen (): Promise<void> {
  return new Promise((resolve, reject) => {
    // 屏幕共享需要 DISPLAY_MEDIA(getDisplayMedia)，摄像头/麦克风需要 USER_MEDIA(getUserMedia)
    chrome.offscreen.createDocument({ url: OFFSCREEN_DOCUMENT_PATH, reasons: ['DISPLAY_MEDIA', 'USER_MEDIA'], justification: '需要持久的 MediaStream 进行屏幕、摄像头和麦克风录制' }).then(() => {
      resolve();
    }).catch((err) => {
      reject(err);
    })
  })
}

function initOffscreen (): Promise<void> {
  return new Promise((resolve, reject) => {
    if (offScreenContext) {
      resolve();
      return;
    }

    if (creatingOffscreen) {
      creatingOffscreen.then(resolve).catch(reject);
      return;
    }

    creatingOffscreen = getOffScreen().catch(() => createOffScreen());
    creatingOffscreen.then(() => {
      creatingOffscreen = null;
      resolve();
    }).catch((err) => {
      creatingOffscreen = null;
      reject(err);
    })
  })
}

function startRecordingTimer (): void {
  if (timerId === 0) {
    recordingIcon = false;
    timerId = setInterval(() => {
      if (recordingIcon) {
        chrome.action.setIcon({ path: { "16": DefaultIcon }});
      } else {
        chrome.action.setIcon({ path: { "16": RecordingIcon }});
      }
      recordingIcon = !recordingIcon;
    }, 1000);
  }
}

/**
 * 停止录制时不立即打开回放页，改为等待 RecordSaved 消息。
 * 这里设一个兜底定时器，防止写库失败或 complete 未触发时回放页永远不打开。
 */
function schedulePlaybackTab (id: number): void {
  if (playbackTimerId) {
    clearTimeout(playbackTimerId);
    playbackTimerId = 0;
  }
  playbackTimerId = setTimeout(() => {
    playbackTimerId = 0;
    createPlaybackTab(id);
  }, 3000);
}

function stopRecordingTimer (): void {
  if (timerId) {
    clearInterval(timerId);
    timerId = 0;
  }
  recordingIcon = false;
  chrome.action.setIcon({ path: { "16": DefaultIcon }});
}

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse: (response: Message) => void) => {
  switch (message.cmd) {
    case Cmd.Init:
      // 使用异步IIFE封装异步逻辑
      (async () => {
        // SW 可能刚被回收重启，内存变量尚未恢复时先从 session storage 读取
        if (!taskId) {
          const state = await loadRecordState().catch(() => undefined);
          if (state && state.taskId > 0) {
            taskId = state.taskId;
            startTime = state.startTime;
            startRecordingTimer();
          }
        }
        if (taskId) {
          // 用绝对时间戳计算，SW 重启后 performance.now() 会归零
          sendResponse({ cmd: 0, recordTime: Date.now() - startTime });
        } else {
          initOffscreen().then(() => {
            sendResponse({ cmd: 0 });
          }).catch((err) => {
            sendResponse({ cmd: 0, message: 'create offscreen faild ' + err.message});
          })
        }
      })(); // 注意这里的括号表示立即执行这个异步函数
      return true;

    case Cmd.StartRecord:
      if (message.taskId) {
        taskId = message.taskId;
        // 用 Date.now() 而非 performance.now()，后者在 SW 重启后会重置
        startTime = Date.now();
        startRecordingTimer();
        saveRecordState();
      }
      break;

    case Cmd.StopRecord:
    case Cmd.SuspendRecord:
      // SW 可能刚被回收重启，内存 taskId 为 0，先从 session storage 恢复
      (async () => {
        if (!taskId) {
          const state = await loadRecordState().catch(() => undefined);
          if (state && state.taskId > 0) {
            taskId = state.taskId;
            startTime = state.startTime;
            startRecordingTimer();
          }
        }
        message.taskId = taskId
        sendResponse(message);
        // 等 IndexedDB 写入完成后由 RecordSaved 打开回放页，这里只留兜底
        schedulePlaybackTab(taskId);
        taskId = 0;
        startTime = 0;
        clearRecordState();
        stopRecordingTimer();
      })();
      return true;

    case Cmd.RecordSaved:
      if (playbackTimerId) {
        clearTimeout(playbackTimerId);
        playbackTimerId = 0;
      }
      createPlaybackTab(message.taskId);
      break;

    case Cmd.CloseTab:
      // tabs.create 打开的普通标签，页面内 window.close() 无效，交由 SW 关闭
      if (sender.tab && sender.tab.id !== undefined) {
        chrome.tabs.remove(sender.tab.id);
      }
      break;

    case Cmd.RegionSelect:
      // offscreen 已抓到首帧，先把快照落到 session storage，再打开框选页
      (async () => {
        await chrome.storage.session.set({ [REGION_SNAPSHOT_KEY]: message.snapshot || '' });
        const tab = await chrome.tabs.create({ url: chrome.runtime.getURL('pages/region/index.html') });
        regionTabId = tab.id ?? 0;
      })().catch(() => {});
      break;

    case Cmd.RegionConfirm:
    case Cmd.RegionCancel:
      // 已做出选择，之后关闭标签页不应再触发兜底取消
      regionTabId = 0;
      break;
  }
})

/**
 * 用户直接关闭框选页（没点「取消」或「使用此区域」）时，
 * 主动通知 offscreen 释放尚未开始录制的捕获流，避免共享状态残留。
 */
chrome.tabs.onRemoved.addListener((tabId: number) => {
  if (regionTabId && tabId === regionTabId) {
    regionTabId = 0;
    chrome.runtime.sendMessage({ cmd: Cmd.RegionCancel });
  }
})
