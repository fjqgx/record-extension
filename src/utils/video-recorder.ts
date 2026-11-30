import { VideoFormat } from "../interface";
import { EventEmitter } from "./event-emitter";

/**
 * 视频录制 mimeType 候选，按兼容性优先排序。
 *
 * 不能直接用裸 video/mp4：Chromium 的 MP4 封装器默认编码是 VP9 + Opus，
 * 录出的文件虽是 .mp4，QuickTime / iOS / 微信等却无法正确识别。
 * 必须显式写出 codecs，H.264 优先用 Baseline（avc1.42E01E）兼容性最好。
 */
const VIDEO_MIME_CANDIDATES: Record<VideoFormat, string[]> = {
  [VideoFormat.MP4]: [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.64001f,mp4a.40.2',
  ],
  [VideoFormat.WebM]: [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
  ],
};

/** 去掉音频 codec，得到纯视频轨可用的 mimeType */
function videoOnlyMimeType (mimeType: string): string {
  return mimeType.split(',')[0];
}

/**
 * 原生 MediaRecorder 视频录制器（摄像头 / 屏幕共用）。
 *
 * mix-recorder 的 support() 只认裸 video/mp4 / video/webm，无法使用带 codecs
 * 的 mimeType，因此视频链路也改为原生封装，与 AudioRecorder 保持同一模式。
 * complete 事件携带实际 mimeType 与目标 format，便于按真实格式写库与下载。
 */
export class VideoRecorder extends EventEmitter {

  private recorder?: MediaRecorder;

  /** 目标格式在当前浏览器是否可用；按带音轨的完整候选探测 */
  static supports (format: VideoFormat): boolean {
    if (typeof MediaRecorder === 'undefined') {
      return false;
    }
    const candidates: string[] | undefined = VIDEO_MIME_CANDIDATES[format];
    if (!candidates) {
      return false;
    }
    return candidates.some((mimeType: string) => MediaRecorder.isTypeSupported(mimeType));
  }

  /**
   * 解析实际可用的 mimeType。
   * 流中没有音轨时（摄像头关麦克风 / 屏幕未勾选分享音频）去掉音频 codec，
   * 避免 Encoder 因声明了不存在的音轨而拒绝启动。
   */
  static resolveMimeType (format: VideoFormat, hasAudioTrack: boolean): string | null {
    if (typeof MediaRecorder === 'undefined') {
      return null;
    }
    const candidates: string[] | undefined = VIDEO_MIME_CANDIDATES[format];
    if (!candidates) {
      return null;
    }
    for (const mimeType of candidates) {
      if (MediaRecorder.isTypeSupported(mimeType)) {
        return hasAudioTrack ? mimeType : videoOnlyMimeType(mimeType);
      }
    }
    return null;
  }

  /** 实际 mimeType 对应的文件格式，用于写库与下载后缀 */
  static formatOfMimeType (mimeType: string): VideoFormat {
    return mimeType.indexOf('video/mp4') === 0 ? VideoFormat.MP4 : VideoFormat.WebM;
  }

  startRecord (mediaStream: MediaStream, mimeType: string, format: VideoFormat): boolean {
    this.stopRecord();
    const chunks: Blob[] = [];
    // chunks / mimeType / format 捕获到局部变量，防止连续录制时上一次的 onstop
    // 晚于本次 start 触发，读到新一次的数据或格式
    const recorder: MediaRecorder = new MediaRecorder(mediaStream, { mimeType });
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };
    recorder.onstop = () => {
      // blob 用裸容器 type：回放页 <video> 与下载后缀都依赖它，带 codecs 的参数会造成兼容问题
      const containerType: string = format === VideoFormat.MP4 ? 'video/mp4' : 'video/webm';
      const blob: Blob = new Blob(chunks, { type: containerType });
      if (this.recorder === recorder) {
        this.recorder = undefined;
      }
      this.emit('complete', blob, mimeType, format);
    };
    recorder.start(1000);
    this.recorder = recorder;
    return true;
  }

  stopRecord (): void {
    const recorder = this.recorder;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    this.recorder = undefined;
  }
}
