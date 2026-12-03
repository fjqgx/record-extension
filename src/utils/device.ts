import { BrowserUtil } from "web-browser-utils";
import { isChromeExtension } from "."
import { DevicePermission, MediaConstraints, MediaType } from "../interface";
import { resolutionConstraints } from "./resolution";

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

/**
 * 订阅设备热插拔（插入/拔出/启用/禁用），设备列表变化时回调重新枚举。
 * 返回取消订阅函数，供组件卸载或 effect 清理时调用，避免泄漏监听器。
 * 权限未授予时 enumerateDevices 拿不到 label，枚举到空属正常，不影响订阅本身。
 */
export function watchDeviceChange (callback: () => void): () => void {
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices || typeof mediaDevices.addEventListener !== 'function') {
    return () => {};
  }
  mediaDevices.addEventListener('devicechange', callback);
  return () => mediaDevices.removeEventListener('devicechange', callback);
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
 * video 分辨率用 ideal 约束（仅上限、不放大）：getDisplayMedia 支持 ideal/max，
 * 但 exact/min 会被拒绝；用户未勾选「分享音频」时流里没有音轨，属正常情况。
 * @returns
 */
export function requestScreen (data: MediaConstraints): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const options: DisplayMediaStreamOptions = {
      video: resolutionConstraints(data.videoResolution),
      audio: data.audioEnabled === true,
    };
    navigator.mediaDevices.getDisplayMedia(options).then((mediaStream: MediaStream) => {
      resolve(mediaStream);
    }).catch((err) => {
      reject(err);
    })
  })
}

/**
 * 请求麦克风（仅音频），供屏幕录制时叠加人声。
 * 与屏幕流彼此独立：屏幕音轨来自共享选择器，麦克风来自本机设备。
 * @returns
 */
export function requestMicrophone (deviceId?: string): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const constraints: MediaStreamConstraints = {
      audio: deviceId && deviceId.length ? { deviceId: { exact: deviceId } } : true,
    };
    navigator.mediaDevices.getUserMedia(constraints).then((mediaStream: MediaStream) => {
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
        // exact：录制必须用用户选中的设备，ideal 会让 Chrome 在多麦克风时
        // 静默回退到默认设备（可能是故障的那一个），导致耳返正常但录制内容不对
        constraints.audio = { deviceId: { exact: data.audio } };
      } else {
        constraints.audio = true;
      }
    }
    // 摄像头分辨率只在录制请求里生效（屏幕共享由 getDisplayMedia 自行决定）
    if (data.type === MediaType.Camera) {
      constraints.video = {
        ...(typeof data.video === 'string' && data.video.length ? { deviceId: { exact: data.video } } : {}),
        ...resolutionConstraints(data.videoResolution),
      };
    } else if (typeof data.video === 'string' && data.video.length) {
      constraints.video = { deviceId: { exact: data.video } };
    }
    navigator.mediaDevices.getUserMedia(constraints).then((mediaStream: MediaStream) => {
      resolve(mediaStream);
    }).catch((err) => {
      reject(err);
    })
  })
}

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
