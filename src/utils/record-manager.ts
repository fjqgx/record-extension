import { MixRecorder } from "mix-recorder";
import { Cmd, MediaConstraints, MediaType, Message } from "../interface";
import { describeMediaError, requestScreen, requestUserMedia } from "./device";
import { EventEmitter } from "./event-emitter";
import { captureCover, sendExtensionMessage } from ".";
import { VideoSliceDB } from "./video-slice-db";
import { SpectrumAnalyzer } from "./spectrum-analyzer";

export enum MimeType {
  Audio_WebM = 'audio/webm',
  Video_WebM = 'video/webm',
  Video_MP4 = 'video/mp4',
}

export class RecordManager extends EventEmitter {

  protected taskId: number = 0;

  protected mediaType: MediaType = MediaType.None;

  protected currentMediaStream?: MediaStream;

  protected dbUtil: VideoSliceDB = new VideoSliceDB();

  protected recorder: MixRecorder = new MixRecorder();

  /** 录音频谱采集器；只有 MediaType.Audio 时 attach/start */
  protected spectrum: SpectrumAnalyzer = new SpectrumAnalyzer();

  constructor () {
    super();
    this.recorder.on('complete', (blob: Blob) => {
      // 固定本次 taskId，避免停止后又被新录制覆盖
      const taskId: number = this.taskId;
      const mediaType: MediaType = this.mediaType;

      // 音频 blob 没有视频轨道，<video> 的 seeked 不会触发，截封面会永久挂起
      // 所以音频直接写库；视频先截封面，失败再退回无封面写入
      const savePromise = mediaType === MediaType.Audio
        ? this.dbUtil.insertData(blob, taskId, mediaType)
        : captureCover(blob).then((coverBlob: Blob) => {
          return this.dbUtil.insertData(blob, taskId, mediaType, coverBlob);
        }).catch(() => {
          return this.dbUtil.insertData(blob, taskId, mediaType);
        });

      savePromise.then(() => {
        // 写库完成后再通知后台打开回放页，避免回放页读到空列表
        chrome.runtime.sendMessage({ cmd: Cmd.RecordSaved, taskId });
      }).catch(() => {
        // 写库失败也要通知，避免回放页永远不打开
        chrome.runtime.sendMessage({ cmd: Cmd.RecordSaved, taskId });
      })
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
            this.startRecord(mediaStream, MimeType.Audio_WebM);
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
            this.startRecord(mediaStream, this.getSupportVideoMimeType());
            resolve({ cmd: message.cmd });
          }).catch((err: unknown) => {
            reject({ cmd: message.cmd, message: describeMediaError(err) });
          });
          break;


        case MediaType.Screen:
          requestScreen(message.data).then((mediaStream: MediaStream) => {
            this.mediaType = MediaType.Screen;
            this.startRecord(mediaStream, this.getSupportVideoMimeType());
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
    this.recorder.stopRecord();
    this.releaseMediaStream();
  }

  /**
   * 开始录制
   * @param mediaStream
   * @param mimeType
   */
  protected startRecord (mediaStream: MediaStream, mimeType: MimeType): void {
    if (this.taskId > 0) {
      this.stopRecord();
    }
    // 频谱 attach 在 startRecord 之后，因此 release 必须留在 startRecord 内部
    this.releaseMediaStream();
    this.taskId = Date.now();
    this.initCurrentMediaStream(mediaStream);
    chrome.runtime.sendMessage({ cmd: Cmd.StartRecord, taskId: this.taskId});
    this.recorder.startRecord(mediaStream, { mimeType: mimeType });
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

  private getSupportVideoMimeType (): MimeType {
    if (this.recorder.support(MimeType.Video_MP4)) {
      return MimeType.Video_MP4;
    }
    return MimeType.Video_WebM;
  }
}
