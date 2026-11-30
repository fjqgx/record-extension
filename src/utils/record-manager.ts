import { AudioFormat, Cmd, MediaConstraints, MediaType, Message, VideoFormat } from "../interface";
import { describeMediaError, requestScreen, requestUserMedia } from "./device";
import { EventEmitter } from "./event-emitter";
import { captureCover, sendExtensionMessage } from ".";
import { VideoSliceDB } from "./video-slice-db";
import { SpectrumAnalyzer } from "./spectrum-analyzer";
import { AudioMimeType, AudioRecorder, convertBlobToWav } from "./audio-recorder";
import { VideoRecorder } from "./video-recorder";

export class RecordManager extends EventEmitter {

  protected taskId: number = 0;

  protected mediaType: MediaType = MediaType.None;

  protected currentMediaStream?: MediaStream;

  protected dbUtil: VideoSliceDB = new VideoSliceDB();

  /** 视频/屏幕录制器；显式 codecs 以保证 MP4 内是 H.264 + AAC */
  protected videoRecorder: VideoRecorder = new VideoRecorder();

  /** 音频录制器，支持 WebM / M4A 容器，WAV 由 complete 后转码得到 */
  protected audioRecorder: AudioRecorder = new AudioRecorder();

  /** 录音频谱采集器；只有 MediaType.Audio 时 attach/start */
  protected spectrum: SpectrumAnalyzer = new SpectrumAnalyzer();

  constructor () {
    super();
    // 视频/屏幕：audio blob 没有视频轨道，<video> 的 seeked 不会触发，截封面会永久挂起
    // 所以音频走下面的 audioRecorder 分支直接写库；视频先截封面，失败再退回无封面写入
    // format 来自事件参数而非实例字段，避免连续录制时上一次的 onstop 串到新一次的格式
    this.videoRecorder.on('complete', (blob: Blob, _mimeType: string, format: VideoFormat) => {
      const taskId: number = this.taskId;
      const mediaType: MediaType = this.mediaType;
      const savePromise = captureCover(blob).then((coverBlob: Blob) => {
        return this.dbUtil.insertData(blob, taskId, mediaType, coverBlob, format);
      }).catch(() => {
        return this.dbUtil.insertData(blob, taskId, mediaType, undefined, format);
      });
      this.notifySaved(savePromise, taskId);
    })

    // 音频：complete 携带实际 mimeType 与目标格式，WAV 先转码再写库。
    // 格式来自事件参数而非实例字段，避免连续录制时上一次的 onstop 串到新一次的格式。
    this.audioRecorder.on('complete', (blob: Blob, mimeType: AudioMimeType, targetFormat: AudioFormat) => {
      const taskId: number = this.taskId;
      const actualFormat: AudioFormat = AudioRecorder.formatOfMimeType(mimeType);

      const savePromise = targetFormat === AudioFormat.WAV
        ? convertBlobToWav(blob).then((wavBlob: Blob | null) => {
          // 转码失败回退保存原始容器，并按实际格式记录，保证下载后缀正确
          return wavBlob
            ? this.dbUtil.insertData(wavBlob, taskId, MediaType.Audio, undefined, AudioFormat.WAV)
            : this.dbUtil.insertData(blob, taskId, MediaType.Audio, undefined, actualFormat);
        })
        : this.dbUtil.insertData(blob, taskId, MediaType.Audio, undefined, actualFormat);

      this.notifySaved(savePromise, taskId);
    })
  }

  /** 写库完成后再通知后台打开回放页；写库失败也要通知，避免回放页永远不打开 */
  private notifySaved (savePromise: Promise<unknown>, taskId: number): void {
    savePromise.then(() => {
      chrome.runtime.sendMessage({ cmd: Cmd.RecordSaved, taskId });
    }).catch(() => {
      chrome.runtime.sendMessage({ cmd: Cmd.RecordSaved, taskId });
    })
  }

  /**
   * 请求媒体使用权限，可以是屏幕共享或者摄像头
   * @param message
   * @returns
   */
  requestMedia (message: Message): Promise<Message> {
    return new Promise((resolve, reject) => {
      if (!message.data) {
        reject({ cmd: message.cmd, message: 'invalid message.data' });
        return;
      }
      switch (message.data.type) {

        case MediaType.Audio:
          requestUserMedia(message.data).then((mediaStream: MediaStream) => {
            this.mediaType = MediaType.Audio;
            const format: AudioFormat = message.data?.audioFormat ?? AudioFormat.WebM;
            const mimeType: AudioMimeType = AudioRecorder.resolveMimeType(format);
            this.startAudioRecord(mediaStream, mimeType, format);
            // startRecord 内部会 releaseMediaStream，所以 attach 必须在它之后
            this.spectrum.attach(mediaStream);
            this.spectrum.start();
            resolve({ cmd: message.cmd });
          }).catch((err: unknown) => {
            reject({ cmd: message.cmd, message: describeMediaError(err) });
          });
          break;

        case MediaType.Camera:
          requestUserMedia(message.data).then((mediaStream: MediaStream) => {
            this.mediaType = MediaType.Camera;
            this.startVideoRecord(mediaStream, message.data?.videoFormat);
            resolve({ cmd: message.cmd });
          }).catch((err: unknown) => {
            reject({ cmd: message.cmd, message: describeMediaError(err) });
          });
          break;


        case MediaType.Screen:
          requestScreen(message.data).then((mediaStream: MediaStream) => {
            this.mediaType = MediaType.Screen;
            this.startVideoRecord(mediaStream, message.data?.videoFormat);
            resolve({ cmd: message.cmd });
          }).catch((err: unknown) => {
            reject({ cmd: message.cmd, message: describeMediaError(err) });
          });
          break;

        default:
          reject({ cmd: message.cmd, message: 'invalid message.data.type' });
          break;
      }
    })
  }

  /**
   * 停止录制
   */
  stopRecord (): void {
    // 两个录制器都停：连续录制切换类型时，mediaType 可能已被本次请求改写，
    // 只按类型停一个会漏停上一次的录制器。两者 stopRecord 均幂等，重复调用安全。
    this.videoRecorder.stopRecord();
    this.audioRecorder.stopRecord();
    this.releaseMediaStream();
  }

  /**
   * 开始录制（视频/屏幕）
   * @param mediaStream
   * @param requestedFormat 请求的格式，缺省 MP4；不支持时 VideoRecorder 回退
   */
  protected startVideoRecord (mediaStream: MediaStream, requestedFormat?: VideoFormat): void {
    const format: VideoFormat = requestedFormat ?? VideoFormat.MP4;
    const hasAudioTrack: boolean = mediaStream.getAudioTracks().length > 0;
    const mimeType: string | null = VideoRecorder.resolveMimeType(format, hasAudioTrack);
    // 界面已按 supports() 隐藏不支持的格式，这里仍兜底：请求格式不可用时回退 WebM
    const finalFormat: VideoFormat = mimeType ? format : VideoFormat.WebM;
    const finalMimeType: string | null = mimeType ?? VideoRecorder.resolveMimeType(finalFormat, hasAudioTrack);
    if (!finalMimeType) {
      throw new Error('no supported video mimeType');
    }
    this.prepareRecord(mediaStream);
    this.videoRecorder.startRecord(mediaStream, finalMimeType, finalFormat);
  }

  /**
   * 开始录制（音频）
   */
  protected startAudioRecord (mediaStream: MediaStream, mimeType: AudioMimeType, format: AudioFormat): void {
    this.prepareRecord(mediaStream);
    this.audioRecorder.startRecord(mediaStream, mimeType, format);
  }

  /** 录制公共准备：停旧录制、释放旧流、分配 taskId 并通知后台 */
  private prepareRecord (mediaStream: MediaStream): void {
    if (this.taskId > 0) {
      this.stopRecord();
    }
    // 频谱 attach 在 startRecord 之后，因此 release 必须留在 prepareRecord 内部
    this.releaseMediaStream();
    this.taskId = Date.now();
    this.initCurrentMediaStream(mediaStream);
    chrome.runtime.sendMessage({ cmd: Cmd.StartRecord, taskId: this.taskId});
  }

  private initCurrentMediaStream (mediaStream: MediaStream): void {
    this.currentMediaStream = mediaStream;
    // 屏幕共享带系统音频时有两 track，原生「停止共享」会逐条触发 ended，
    // 用一次性守卫确保只执行一次停止，避免重复写库 / 多个回放页
    let streamEnded: boolean = false;
    this.currentMediaStream.getTracks().forEach((track: MediaStreamTrack) => {
      track.addEventListener('ended', () => {
        if (streamEnded) {
          return;
        }
        streamEnded = true;
        this.stopRecord();
        chrome.runtime.sendMessage({ cmd: Cmd.SuspendRecord, taskId: this.taskId });
      })
    })
  }

  private releaseMediaStream (): void {
    // 频谱采集器持有独立的 AudioContext，需要主动关闭，否则设备占用无法释放
    this.spectrum.dispose();
    if (this.currentMediaStream) {
      this.currentMediaStream.getTracks().forEach((track: MediaStreamTrack) => {
        track.stop();
      })
      this.currentMediaStream = undefined;
    }
  }
}
