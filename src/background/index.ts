import { Cmd, Message, RecorderState } from "../interface";
import DefaultIcon from "../assets/icon_16.png";
import RecordingIcon from "../assets/icon_recording_16.png";
import { createPlaybackTab } from "../utils/tabs";

const offscreenPath = "pages/offscreen/index.html";
let openingDocument: Promise<void> | undefined;
let recordingTimer: number | undefined;
let indicatorUpdates = 0;

async function hasOffscreenDocument (): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL(offscreenPath)],
  });
  return contexts.length > 0;
}

async function ensureOffscreenDocument (): Promise<void> {
  if (!openingDocument) {
    openingDocument = (async () => {
      if (!(await hasOffscreenDocument())) {
        await chrome.offscreen.createDocument({
          url: offscreenPath,
          reasons: ["DISPLAY_MEDIA", "USER_MEDIA", "BLOBS"],
          justification: "采集录制媒体，并在保存失败时保留文件供用户下载或重试",
        });
      }
    })().finally(() => { openingDocument = undefined; });
  }
  await openingDocument;
}

async function readRecorderState (): Promise<RecorderState> {
  const response: Message | undefined = await chrome.runtime.sendMessage({ cmd: Cmd.GetRecorderState });
  if (!response?.state) throw new Error("录制页面未就绪");
  return response.state;
}

function updateIndicator (state?: RecorderState): void {
  if (state?.active && recordingTimer === undefined) {
    let recordingIcon = true;
    chrome.action.setIcon({ path: { "16": RecordingIcon } });
    recordingTimer = setInterval(() => {
      recordingIcon = !recordingIcon;
      chrome.action.setIcon({ path: { "16": recordingIcon ? RecordingIcon : DefaultIcon } });
    }, 1000);
  } else if (!state?.active) {
    clearInterval(recordingTimer);
    recordingTimer = undefined;
    chrome.action.setIcon({ path: { "16": DefaultIcon } });
  }
  const failed = state?.pending.some(save => save.status === "failed");
  chrome.action.setBadgeText({ text: failed ? "!" : "" });
  chrome.action.setTitle({ title: failed ? "录制保存失败，点击下载或重试" : "屏幕录制" });
}

chrome.runtime.onMessage.addListener((message: Message, sender, respond) => {
  switch (message.cmd) {
    case Cmd.Init:
      ensureOffscreenDocument().then(readRecorderState).then(
        state => respond({ cmd: Cmd.Init, state }),
        () => respond({ cmd: Cmd.Init, message: "无法连接录制页面，请重新打开扩展" }),
      );
      return true;

    case Cmd.RecorderStateChanged:
      if (message.state) {
        indicatorUpdates++;
        updateIndicator(message.state);
      }
      break;

    case Cmd.RecordSaved:
      if (message.taskId) createPlaybackTab(message.taskId);
      break;

    case Cmd.CloseTab:
      if (sender.tab?.id !== undefined) chrome.tabs.remove(sender.tab.id);
      break;
  }
});

// Service workers restart independently of the offscreen recorder. A live event
// takes precedence over a slower startup query.
const updatesAtStartup = indicatorUpdates;
(async () => {
  const state = await hasOffscreenDocument() ? await readRecorderState() : undefined;
  if (indicatorUpdates === updatesAtStartup) updateIndicator(state);
})().catch(() => {});
