import { RegionRect, RegionSnapshot } from "../interface";

/**
 * 区域裁剪管线（运行在 offscreen 文档中）。
 *
 * 不用 Region Capture（CropTarget.fromElement / cropTo）：本项目的 getDisplayMedia
 * 在 offscreen 文档里调用，拿不到被捕获标签页的 DOM 元素，self-capture 条件不成立。
 * 这里改为「抓一帧预览 -> 归一化选区 -> canvas 逐帧裁剪 -> captureStream」，
 * 全程离线、不需要 content script、不需要任何新增权限。
 */

/** 裁剪会话：供录制器使用的输出流 + 原始捕获流 + 释放函数 */
export interface CropSession {
  stream: MediaStream;
  source: MediaStream;
  dispose: () => void;
}

/** lib.dom 未必声明 rVFC，用独立接口做窄断言，避免与内置类型交叉冲突 */
interface FrameCallbackVideo {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
}

interface CanvasWithCapture {
  captureStream: (fps?: number) => MediaStream;
}

/**
 * 从捕获流里取首帧，生成框选页预览用的快照。
 * 注意：不会停止传入的流——后续裁剪还要继续使用它。
 */
export function captureFirstFrame (source: MediaStream, maxWidth: number = 1280): Promise<RegionSnapshot> {
  return new Promise((resolve, reject) => {
    if (source.getVideoTracks().length === 0) {
      reject(new Error('no video track'));
      return;
    }

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    let timeoutId = 0;

    const cleanup = (): void => {
      video.pause();
      video.srcObject = null;
    };

    const finish = (snapshot?: RegionSnapshot): void => {
      if (settled) {
        return;
      }
      settled = true;
      window.clearTimeout(timeoutId);
      cleanup();
      if (snapshot) {
        resolve(snapshot);
      } else {
        reject(new Error('capture first frame failed'));
      }
    };

    const draw = (): void => {
      if (settled) {
        return;
      }
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) {
        finish();
        return;
      }
      const scale = Math.min(1, maxWidth / vw);
      const cw = Math.max(1, Math.round(vw * scale));
      const ch = Math.max(1, Math.round(vh * scale));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        finish();
        return;
      }
      ctx.drawImage(video, 0, 0, cw, ch);
      let dataUrl = '';
      try {
        dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      } catch (e) {
        finish();
        return;
      }
      finish({ dataUrl, width: vw, height: vh });
    };

    const poll = (): void => {
      if (settled) {
        return;
      }
      // videoWidth 只有在 decoded 首帧就绪后才非 0，比 loadedmetadata 更可靠
      if (video.videoWidth > 0 && video.videoHeight > 0 && video.readyState >= 2) {
        draw();
        return;
      }
      window.setTimeout(poll, 50);
    };

    timeoutId = window.setTimeout(() => finish(), 5000);
    video.srcObject = source;
    video.play().then(() => poll()).catch(() => finish());
  });
}

/**
 * 按归一化选区把捕获流裁剪成新的 MediaStream。
 *
 * 帧驱动用 requestVideoFrameCallback 优先；offscreen 属于后台文档，
 * requestAnimationFrame 会被节流甚至暂停，因此再用 setInterval 兜底补画。
 */
export function createCroppedStream (source: MediaStream, rect: RegionRect, fps: number = 30): Promise<CropSession> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = source;

    let disposed = false;
    let frameHandle: number | undefined;
    let timerId = 0;
    let lastDrawAt = 0;
    let frameVideo: FrameCallbackVideo | undefined;

    const cleanup = (): void => {
      if (disposed) {
        return;
      }
      disposed = true;
      if (timerId) {
        window.clearInterval(timerId);
        timerId = 0;
      }
      if (frameHandle !== undefined && frameVideo && typeof frameVideo.cancelVideoFrameCallback === 'function') {
        frameVideo.cancelVideoFrameCallback(frameHandle);
      }
      video.pause();
      video.srcObject = null;
    };

    const fail = (err?: unknown): void => {
      cleanup();
      reject(err instanceof Error ? err : new Error('create cropped stream failed'));
    };

    const timeoutId = window.setTimeout(() => {
      if (!disposed && !video.videoWidth) {
        fail(new Error('video metadata timeout'));
      }
    }, 8000);

    const build = (): void => {
      const vw = video.videoWidth;
      const vh = video.videoHeight;

      // 归一化坐标 -> 源帧像素，并夹在画面范围内
      const sx = Math.max(0, Math.min(vw - 2, Math.floor(rect.x * vw)));
      const sy = Math.max(0, Math.min(vh - 2, Math.floor(rect.y * vh)));
      const sw = Math.max(2, Math.min(vw - sx, Math.round(rect.w * vw)));
      const sh = Math.max(2, Math.min(vh - sy, Math.round(rect.h * vh)));
      // 输出尺寸取偶数，兼容编码器对偶数宽高的偏好
      const dw = Math.max(2, Math.round(sw / 2) * 2);
      const dh = Math.max(2, Math.round(sh / 2) * 2);

      const canvas = document.createElement('canvas');
      canvas.width = dw;
      canvas.height = dh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        fail(new Error('no 2d context'));
        return;
      }

      const canvasWithCapture = canvas as unknown as CanvasWithCapture;
      const out = canvasWithCapture.captureStream(fps);
      // 直接复用原流的音频轨道（标签页 / 系统音频），不复制、不重采样
      source.getAudioTracks().forEach((track: MediaStreamTrack) => out.addTrack(track));

      const draw = (): void => {
        if (disposed) {
          return;
        }
        if (video.readyState >= 2) {
          ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
        }
        lastDrawAt = Date.now();
      };

      frameVideo = video as unknown as FrameCallbackVideo;
      const supportsRVFC = typeof frameVideo.requestVideoFrameCallback === 'function';
      const onFrame = (): void => {
        if (disposed) {
          return;
        }
        draw();
        if (supportsRVFC && frameVideo && frameVideo.requestVideoFrameCallback) {
          frameHandle = frameVideo.requestVideoFrameCallback(onFrame);
        }
      };
      if (supportsRVFC && frameVideo.requestVideoFrameCallback) {
        frameHandle = frameVideo.requestVideoFrameCallback(onFrame);
      }

      // 兜底：rVFC 在后台文档若不触发，定时补画，避免 captureStream 无帧
      timerId = window.setInterval(() => {
        if (disposed || Date.now() - lastDrawAt < 150) {
          return;
        }
        draw();
      }, 66);

      draw();
      resolve({
        stream: out,
        source,
        dispose: () => {
          cleanup();
          out.getVideoTracks().forEach((track: MediaStreamTrack) => track.stop());
        },
      });
    };

    const poll = (): void => {
      if (disposed) {
        return;
      }
      if (!video.videoWidth || !video.videoHeight) {
        window.setTimeout(poll, 50);
        return;
      }
      window.clearTimeout(timeoutId);
      try {
        build();
      } catch (e) {
        fail(e);
      }
    };

    video.play().then(() => poll()).catch(fail);
  });
}
