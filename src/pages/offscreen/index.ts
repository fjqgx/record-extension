/**
 * 扩展中的offscreen页面
 */

import { Cmd, Message } from "../../interface";
import { RecordManager } from "../../utils/record-manager";


const recordManager: RecordManager = new RecordManager();


chrome.runtime.onMessage.addListener((message: Message, sender: chrome.runtime.MessageSender, sendResponse: (response?: any) => void) => {
  switch (message.cmd) {
    case Cmd.RequestMedia:
      (async () => {
        recordManager.requestMedia(message).then((res: Message) => {
          sendResponse(res);
        }).catch((err) => {
          sendResponse(err);
        })
      })(); // 注意这里的括号表示立即执行这个异步函数
      return true;

    case Cmd.StopRecord:
      recordManager.stopRecord();
      sendResponse(undefined);
      return false;

    case Cmd.RegionConfirm:
      // 框选页确认选区后，才开始裁剪并录制
      if (message.rect) {
        recordManager.confirmRegion(message.rect);
      }
      sendResponse(undefined);
      return false;

    case Cmd.RegionCancel:
      // 取消框选（或框选页被直接关闭）时释放尚未录制的捕获流
      recordManager.cancelRegion();
      sendResponse(undefined);
      return false;
  }
})


