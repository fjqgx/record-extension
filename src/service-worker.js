

// background.js
const OFFSCREEN_DOCUMENT_PATH = '../pages/offscreen/index.html';

let offScreenContext = null;

let isRecording = false;
let chunks = [];

function getOffScreen () {
  return new Promise((resolve, reject) => {
    if (offScreenContext) {
      resolve(offScreenContext);
    } else {
      chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH)]}).then((existingContexts) => {
        if (existingContexts.length > 0) {
          offScreenContext = existingContexts[0];
          resolve();
        } else {
          reject();
        }
      });
    }
  })
}

function createOffScreen () {
  return new Promise((resolve, reject) => {
    // 原因必须指定,区分DISPLAY_MEDIA和USER_MEDIA
    chrome.offscreen.createDocument({ url: OFFSCREEN_DOCUMENT_PATH, reasons: ['DISPLAY_MEDIA'], justification: '需要持久的MediaStream进行屏幕录制' }).then(() => {
      resolve();
    }).catch((err) => {
      reject(err);
    })
  })
}

function initOffscreen () {
  return new Promise((resolve, reject) => {
    if (offScreenContext) {
      resolve();
      return;
    }

    getOffScreen().then(() => {
      resolve();
    }).catch((err) => {
      createOffScreen().then(() => {
        resolve();
      }).catch((err) => {
        reject(err);
      });
    })
  }) 
}

function requestScreen () {
  return new Promise ((resolve, reject) => {
    setTimeout(() => {
      resolve();
    }, 100);
  })
}

async function test () {
  await requestScreen();
  return { cmd: 0 };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.cmd) {
    case 0:
      // 使用异步IIFE封装异步逻辑
      (async () => {
        if (isRecording) {
          sendResponse({ cmd: 0, isRecording: true });
        } else {
          initOffscreen().then(() => {
            sendResponse({ cmd: 0 });
          }).catch((err) => {
            sendResponse({ cmd: 0, message: 'create offscreen faild ' + err.message});
          })
        }
      })(); // 注意这里的括号表示立即执行这个异步函数
      return true;

    // case 6:
      
    //   chrome.action.openPopup(() => {
    //     if (chrome.runtime.lastError) {
    //       // 如果 openPopup 失败（例如，没有用户手势触发），可以降级为打开一个新窗口
    //       console.warn('无法打开弹出窗口:', chrome.runtime.lastError.message);
    //     } else {
    //       // Popup 打开成功，可以通过其他消息传递方式（如长连接）将数据发送过去
    //       console.log('Popup 已打开，ID:');
    //     }
    //   })
    //   break;
     case 7:
      const blob = new Blob([message.data], { type: 'video/webm' });
      chunks.push(blob);
      // // 将接收到的 ArrayBuffer 重新构造为 Blob
      // const receivedBlob = new Blob([message.data], { 
      //     type: message.mimeType || 'video/webm' 
      // });
      break;

    case 8:
      // record start
      chunks = [];
      isRecording = true;
      break;

    case 9:
      // 录制结束
      // 将录制的数据块合并成 Blob
      const recordedBlob = new Blob(chunks, { type: 'video/webm' });
      // 现在可以正常使用这个Blob了，例如保存到下载
      // const url = URL.createObjectURL(recordedBlob);
      chrome.downloads.download({
          url: recordedBlob,
          filename: `recording-${Date.now()}.webm`
      });
      
      // 清理URL释放内存
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      break;

    case 10:
      break;

    case 11:
      console.log(message.message);
      break;

  }
})
