import { isChromeExtension } from ".";
import { RequestPermissionType } from "../interface";

export function createRequestPermissionTab (type: RequestPermissionType): void {
  if (isChromeExtension()) {
    chrome.tabs.create({ url: `./pages/permision/index.html#${type}` });
  }
}

// 回放页标签的 session storage key，用于复用已打开的回放窗口
const PLAYBACK_TAB_KEY: string = 'playback_tab_id';

function getPlaybackUrl (num?: number): string {
  if (num) {
    return `../pages/record/index.html?timestamp=${num}`;
  }
  return `../pages/record/index.html`;
}

/**
 * 打开回放页：优先复用已打开的回放标签（更新 URL 并激活），避免反复录制堆积标签页。
 * 标签已被用户关闭或 id 失效时新建。
 */
export function createPlaybackTab (num?: number): void {
  if (!isChromeExtension()) {
    return;
  }

  const url: string = getPlaybackUrl(num);

  chrome.storage.session.get(PLAYBACK_TAB_KEY).then((result) => {
    const tabId: number | undefined = result[PLAYBACK_TAB_KEY] as number | undefined;
    if (tabId !== undefined) {
      chrome.tabs.get(tabId, (tab) => {
        if (!chrome.runtime.lastError && tab) {
          // 标签仍在：更新 URL 带上新的 timestamp，并激活它
          chrome.tabs.update(tabId, { url, active: true });
          if (tab.windowId !== undefined) {
            chrome.windows.update(tab.windowId, { focused: true });
          }
          return;
        }
        // 标签已关闭：清理失效 id 后新建
        chrome.storage.session.remove(PLAYBACK_TAB_KEY);
        createNewPlaybackTab(url);
      });
      return;
    }
    createNewPlaybackTab(url);
  }).catch(() => {
    // storage 不可用时退化为直接新建
    createNewPlaybackTab(url);
  });
}

function createNewPlaybackTab (url: string): void {
  chrome.tabs.create({ url }, (tab) => {
    if (tab && tab.id !== undefined) {
      chrome.storage.session.set({ [PLAYBACK_TAB_KEY]: tab.id });
    }
  });
}
