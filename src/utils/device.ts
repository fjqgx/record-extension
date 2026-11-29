import { BrowserUtil } from "web-browser-utils";
import { isChromeExtension } from "."
import { DevicePermission, MediaConstraints } from "../interface";

/**
 * getDisplayMedia 的渐进增强约束。
 * preferCurrentTab 是 Chrome 94+ 的 DisplayMediaStreamOptions 字段，lib.dom 未必声明，
 * 用结构扩展声明以避免类型报错；未知字段在旧版 Chrome 会被忽略，不会导致调用失败。
 */
interface ScreenCaptureOptions extends MediaStreamConstraints {
  preferCurrentTab?: boolean;
}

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
 * @returns
 */
export function requestScreen (data: MediaConstraints): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const options: ScreenCaptureOptions = {
      video: true,
      audio: data.audioEnabled === true,
    };
    // 区域共享的口径是「只录当前标签页中框选的区域」，让选择器默认落在「此标签页」。
    // 这里不强制排除其它 surface：用户改选窗口/整屏时裁剪流程依然可用，不会导致调用失败。
    if (data.regionEnabled === true) {
      options.preferCurrentTab = true;
    }
    navigator.mediaDevices.getDisplayMedia(options).then((mediaStream: MediaStream) => {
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
    if (typeof data.video === 'string' && data.video.length) {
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

/**
 * 区域共享能力检测。
 *
 * 实现刻意不依赖 Region Capture（CropTarget.fromElement / cropTo）：
 * 本项目在 offscreen 文档里调用 getDisplayMedia，拿不到被捕获标签页里的 DOM 元素，
 * self-capture 条件不成立，照它写无法工作。
 *
 * 实际做法是「抓一帧预览 -> 框选页选归一化区域 -> offscreen 用 canvas 逐帧裁剪
 * + captureStream 交给 MixRecorder」。canvas.captureStream 在桌面 Chrome 104+ 必然可用，
 * 因此统一以 Chrome 104+ 作为对外支持门槛，与设计稿的「Chrome 104+」徽标一致。
 * 即便运行时裁剪初始化失败，record-manager 也会自动退回录制整个画面，不阻断录制。
 */
export function isSupportRegionShare (): boolean {
  return isSupportScreenShare() && BrowserUtil.browserMainVersion >= 104;
}
