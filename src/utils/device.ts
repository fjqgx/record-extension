import { BrowserUtil } from "web-browser-utils";
import { isChromeExtension } from "."
import { DevicePermission, MediaConstraints } from "../interface";

/**
 * 请求设备权限，包括音频和视频
 * @returns 
 */
export function requestDevicePermission (): Promise<DevicePermission> {
  return new Promise((resolve) => {
    if (!isChromeExtension()) {
      resolve({audio: true, video: true});
      return;
    }

    let result: DevicePermission = {audio: false, video: false};
    requiestMediaDevice({ audio: true }).then(() => {
      result.audio = true;
    }).catch(() => {
      return;
    }).finally(() => {
      requiestMediaDevice({ video: true }).then(() => {
        result.video = true;
      }).catch(() => {
        return
      }).finally(() => {
        resolve(result);
      })
    })
  })
}

export function enumDeviceList (type: 'audio' | 'video'): Promise<MediaDeviceInfo[]> {
  return new Promise((resolve, reject) => {
    navigator.mediaDevices.enumerateDevices().then((list: MediaDeviceInfo[]) => {
      const arr: MediaDeviceInfo[] = [];
      list.forEach((info: MediaDeviceInfo) => {
        if ('audio' === type) {
          if (info.kind === 'audioinput') {
            arr.push(info);
          }
        } else if ('video' === type) {
          if (info.kind === 'videoinput') {
            arr.push(info);
          }
        }
      })
      resolve(arr);
    })
  })
}

function requiestMediaDevice (constraints: MediaStreamConstraints): Promise<void> {
  return new Promise((resolve, reject) => {
    navigator.mediaDevices.getUserMedia(constraints).then((mediaStream: MediaStream) => {
      mediaStream.getTracks().forEach((track: MediaStreamTrack) => {
        track.stop();
      })
      resolve();
    }).catch((err) => {
      reject(err);
    })
  })
}

/**
 * 请求屏幕共享的MediaStream
 * @returns 
 */
export function requestScreen (data: MediaConstraints): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    navigator.mediaDevices.getDisplayMedia({ video: true, audio: data.audioEnabled === true }).then((mediaStream: MediaStream) => {
      resolve(mediaStream);
    }).catch((err) => {
      reject(err);
    })
  })
}

/**
 * 请求摄像头/麦克风
 * @returns 
 */
export function requestUserMedia (data: MediaConstraints): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const constraints: MediaStreamConstraints = {};
    if (data.audioEnabled === true) {
      if (data.audio && data.audio.length) {
        constraints.audio = { deviceId: data.audio };
      } else {
        constraints.audio = true;
      }
    }
    if (typeof data.video === 'string') {
      constraints.video = { deviceId: data.video };
    }
    navigator.mediaDevices.getUserMedia(constraints).then((mediaStream: MediaStream) => {
      resolve(mediaStream);
    }).catch((err) => {
      reject(err);
    })
  })
}

/**
 * 获取当前浏览器是否支持屏幕共享
 */
/**
 * 把设备/共享权限相关的 DOMException 转成可读提示，供配置页展示
 */
export function describeMediaError (err: unknown): string {
  const name: string = err && typeof err === 'object' && 'name' in err
    ? String((err as { name: unknown }).name)
    : 'Error';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return '权限被拒绝，请在浏览器地址栏允许对应的设备或屏幕共享权限后重试';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return '未检测到可用设备，请确认麦克风或摄像头已正确连接';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return '设备被其他程序占用，请关闭正在使用设备的程序后重试';
  }
  if (name === 'AbortError') {
    return '操作已取消，请重新点击开始录制';
  }
  return `无法开始录制（${name}），请重试`;
}

export function isSupportScreenShare (): boolean {
  if (BrowserUtil.isChrome) {
    if (BrowserUtil.browserMainVersion >= 72) {
      // Chrome从72版本开始支持屏幕共享
      return true;
    }
  }
  return false;
}

export function isSupportScreenShareAudio (): boolean {
  // Chrome从74版本开始支持共享声音
  return isSupportScreenShare() && BrowserUtil.browserMainVersion >= 74;
}