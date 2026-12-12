import { MediaType, VideoFormat } from "../interface";
import { EventEmitter } from "./event-emitter";

// avc3 允许关键帧携带更新后的 H.264 参数，共享窗口大小变化后仍可解码。
const SCREEN_MP4_CODECS = ['avc3.42E01E', 'avc3.64001f'];
const CAMERA_MP4_CODECS = ['avc1.42E01E', 'avc1.64001f'];
const WEBM_CODECS = ['vp9', 'vp8'];

/**
 * 原生 MediaRecorder 视频录制器（摄像头 / 屏幕共用）。
 *
 * mix-recorder 的 support() 只认裸 video/mp4 / video/webm，无法使用带 codecs
 * 的 mimeType，因此视频链路也改为原生封装，与 AudioRecorder 保持同一模式。
 * complete 事件携带实际 mimeType 与目标 format，便于按真实格式写库与下载。
 */
export class VideoRecorder extends EventEmitter {

  private recorder?: MediaRecorder;

  /** 配置页在用户选择共享源前探测支持音视频的组合。 */
  static supports (format: VideoFormat, source: MediaType): boolean {
    return this.resolveMimeType(format, true, source) !== null;
  }

  /** 按实际轨道探测将传给 MediaRecorder 的完整 MIME。 */
  static resolveMimeType (format: VideoFormat, hasAudioTrack: boolean, source: MediaType): string | null {
    if (typeof MediaRecorder === 'undefined') return null;
    let codecs: string[];
    let audioCodec: string;
    switch (format) {
      case VideoFormat.MP4:
        codecs = source === MediaType.Screen ? SCREEN_MP4_CODECS : CAMERA_MP4_CODECS;
        audioCodec = 'mp4a.40.2';
        break;
      case VideoFormat.WebM:
        codecs = WEBM_CODECS;
        audioCodec = 'opus';
        break;
      default:
        return null;
    }
    for (const codec of codecs) {
      const mimeType = `video/${format};codecs=${codec}${hasAudioTrack ? ',' + audioCodec : ''}`;
      if (MediaRecorder.isTypeSupported(mimeType)) return mimeType;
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
