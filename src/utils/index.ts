import { Cmd, MediaConstraints, Message } from "../interface";

export function isChromeExtension (): boolean {
  return chrome && chrome.runtime && typeof chrome.runtime.id === 'string';
}

export function sendExtensionMessage (cmd: Cmd, data?: MediaConstraints): Promise<Message> {
  return new Promise((resolve, reject) => {
    if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
      reject({ code: -1, message: 'not extension' });
      return;
    }
    chrome.runtime.sendMessage({cmd, data}, (response: Message) => {
      // SW 未就绪 / 接收端未回复时，response 为 undefined 且 lastError 有值。
      // 部分调用方直接读 response.xxx，不能让其为 undefined；
      // 这里统一返回一个带 message 的对象，配置页据此显示错误，其余调用方也不会抛异常。
      const lastError = chrome.runtime.lastError;
      if (lastError || !response) {
        resolve({ cmd, message: lastError?.message || '扩展后台无响应，请重试' });
        return;
      }
      resolve(response);
    })
  })
}

export function downLoadFile (obj: Blob | string, fileName: string): void {
  let url: string;
  if (obj instanceof Blob) {
    url = URL.createObjectURL(obj);
  } else {
    url = obj;
  }
  const link = document.createElement('a');
  
  link.href = url
  link.download = fileName
  link.style.display = 'none';

  // 添加到 DOM 并触发点击
  document.body.appendChild(link);
  link.click();

  // 清理 DOM；Blob URL 延迟释放，避免大文件还没开始下载就被 revoke 导致失败或 0 字节
  document.body.removeChild(link);
  if (obj instanceof Blob) {
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}

/**
 * 从视频的Bolb上截取首帧
 * @param videoData 视频的blob 
 * @returns 
 */
export function captureCover (videoData: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const videoElement: HTMLVideoElement = document.createElement("video");
    const canvas: HTMLCanvasElement = document.createElement("canvas");
    const objectUrl: string = URL.createObjectURL(videoData);
    let settled: boolean = false;

    // 统一收尾：只生效一次，避免重复 resolve/reject，同时释放 Blob URL
    const finish = (blob?: Blob): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeoutId);
      videoElement.removeAttribute('src');
      videoElement.load();
      URL.revokeObjectURL(objectUrl);
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('截封面失败'));
      }
    };

    // 有些视频编码 / 零时长视频不会触发 seeked，加超时兜底防止写库流程永久挂起
    const timeoutId: number = window.setTimeout(() => finish(), 5000);

    videoElement.addEventListener('loadedmetadata', () => {
      videoElement.currentTime = 0;
    });
    videoElement.addEventListener('seeked', () => {
      if (settled || !videoElement.videoWidth || !videoElement.videoHeight) {
        finish();
        return;
      }
      canvas.width = videoElement.videoWidth;
      canvas.height = videoElement.videoHeight;
      const ctx: CanvasRenderingContext2D | null = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob: Blob | null) => finish(blob || undefined));
      } else {
        finish();
      }
    });
    videoElement.addEventListener('error', () => finish());
    videoElement.src = objectUrl;
  })
}
