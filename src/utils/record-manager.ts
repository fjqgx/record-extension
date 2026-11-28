import { MixRecorder } from "mix-recorder";
import { Cmd, MediaConstraints, MediaType, Message, REGION_LAST_KEY, RegionRect, RegionSnapshot } from "../interface";
import { describeMediaError, requestScreen, requestUserMedia } from "./device";
import { EventEmitter } from "./event-emitter";
import { captureCover, sendExtensionMessage } from ".";
import { VideoSliceDB } from "./video-slice-db";
import { captureFirstFrame, createCroppedStream, CropSession } from "./region-crop";
import { SpectrumAnalyzer } from "./spectrum-analyzer";

export enum MimeType {
  Audio_WebM = 'audio/webm',
  Video_WebM = 'video/webm',
  Video_MP4 = 'video/mp4',
}

/** startRecord 的可选附加资源，用于区域共享 */
interface StartRecordOptions {
  /** 需要一起监听 ended 的额外流（原始捕获流） */
  extraStreams?: MediaStream[];
  /** 当前裁剪会话，录制结束时一并释放 */
  cropSession?: CropSession;
  /** 原始捕获流，录制结束时一并停止，避免「停止共享」后源流残留 */
  regionSource?: MediaStream;
}

export class RecordManager extends EventEmitter {

  protected taskId: number = 0;

  protected mediaType: MediaType = MediaType.None;

  protected currentMediaStream?: MediaStream;

  protected dbUtil: VideoSliceDB = new VideoSliceDB();

  protected recorder: MixRecorder = new MixRecorder();

  /** 等待框选确认的原始捕获流（此时尚未开始录制） */
  protected pendingRegionSource?: MediaStream;

  /** 等待框选确认的首帧快照（RegionSnapshot 的 JSON 字符串） */
  protected pendingSnapshot?: string;

  /** 当前录制正在使用的裁剪会话 */
  protected cropSession?: CropSession;

  /** 当前录制的原始捕获流（裁剪输出流的来源） */
  protected regionSource?: MediaStream;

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
            if (message.data && message.data.regionEnabled === true) {
              // 区域共享：先抓帧并打开框选页，录制要等用户确认选区后才开始。
              // 立即回复 popup 让它关闭，避免它在框选期间一直等待响应。
              this.beginRegionShare(mediaStream);
              resolve({ cmd: message.cmd });
              return;
            }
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
   * 开始区域共享流程：抓一帧预览，交给框选页，暂不开始录制
   */
  protected beginRegionShare (source: MediaStream): void {
    this.cancelPendingRegion();
    this.pendingRegionSource = source;

    captureFirstFrame(source).then((snapshot: RegionSnapshot) => {
      if (this.pendingRegionSource !== source) {
        // 抓帧期间用户已取消共享，丢弃结果
        return;
      }
      const raw: string = JSON.stringify(snapshot);
      this.pendingSnapshot = raw;
      chrome.runtime.sendMessage({ cmd: Cmd.RegionSelect, snapshot: raw });
    }).catch(() => {
      // 抓帧失败：不弹框选页，按原流程直接录整个画面，保证录制可用
      if (this.pendingRegionSource !== source) {
        return;
      }
      this.pendingRegionSource = undefined;
      this.startRecord(source, this.getSupportVideoMimeType());
    });
  }

  /** 框选页确认选区 */
  confirmRegion (rect: RegionRect): void {
    const source = this.pendingRegionSource;
    if (!source) {
      return;
    }
    // 先取走引用，避免 startRecord 内部的 releaseMediaStream 把源流停掉
    this.pendingRegionSource = undefined;
    const snapshot = this.pendingSnapshot;
    this.pendingSnapshot = undefined;

    createCroppedStream(source, rect).then((session: CropSession) => {
      this.startRecord(session.stream, this.getSupportVideoMimeType(), {
        extraStreams: [source],
        cropSession: session,
        regionSource: source,
      });
      // 缓存上次选区，供 popup 的「已选区域」卡片展示
      if (snapshot) {
        chrome.storage.session.set({ [REGION_LAST_KEY]: { snapshot, rect } });
      }
    }).catch(() => {
      // 裁剪初始化失败：退回录整个画面，不阻断录制
      this.startRecord(source, this.getSupportVideoMimeType(), { regionSource: source });
    });
  }

  /** 框选页取消 / 框选页被直接关闭 */
  cancelRegion (): void {
    this.cancelPendingRegion();
  }

  private cancelPendingRegion (): void {
    if (this.pendingRegionSource) {
      this.pendingRegionSource.getTracks().forEach((track: MediaStreamTrack) => track.stop());
      this.pendingRegionSource = undefined;
    }
    this.pendingSnapshot = undefined;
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
   * @param options
   */
  protected startRecord (mediaStream: MediaStream, mimeType: MimeType, options: StartRecordOptions = {}): void {
    if (this.taskId > 0) {
      this.stopRecord();
    }
    this.releaseMediaStream();
    // release 之后再挂载本轮资源，避免刚创建的裁剪会话被上一轮清理逻辑停掉
    this.cropSession = options.cropSession;
    this.regionSource = options.regionSource;
    this.taskId = Date.now();
    this.initCurrentMediaStream(mediaStream, options.extraStreams || []);
    chrome.runtime.sendMessage({ cmd: Cmd.StartRecord, taskId: this.taskId});
    this.recorder.startRecord(mediaStream, { mimeType: mimeType });
  }

  private initCurrentMediaStream (mediaStream: MediaStream, extraStreams: MediaStream[]): void {
    this.currentMediaStream = mediaStream;
    // 屏幕共享带系统音频时有两 track，原生「停止共享」会逐条触发 ended，
    // 用一次性守卫确保只执行一次停止，避免重复写库 / 多个回放页。
    // 区域共享时还要监听原始捕获流的 track，因为裁剪输出流的 video track 由 canvas 生成。
    let streamEnded: boolean = false;
    const streams: MediaStream[] = [mediaStream].concat(extraStreams);
    const tracks: MediaStreamTrack[] = [];
    streams.forEach((stream: MediaStream) => {
      stream.getTracks().forEach((track: MediaStreamTrack) => {
        if (tracks.indexOf(track) === -1) {
          tracks.push(track);
        }
      })
    });
    tracks.forEach((track: MediaStreamTrack) => {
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
    if (this.cropSession) {
      this.cropSession.dispose();
      this.cropSession = undefined;
    }
    if (this.currentMediaStream) {
      this.currentMediaStream.getTracks().forEach((track: MediaStreamTrack) => {
        track.stop();
      })
      this.currentMediaStream = undefined;
    }
    // 裁剪输出流不持有原始 video track，必须单独停掉，否则「停止共享」后源流仍在
    if (this.regionSource) {
      this.regionSource.getTracks().forEach((track: MediaStreamTrack) => track.stop());
      this.regionSource = undefined;
    }
    this.cancelPendingRegion();
  }

  private getSupportVideoMimeType (): MimeType {
    if (this.recorder.support(MimeType.Video_MP4)) {
      return MimeType.Video_MP4;
    }
    return MimeType.Video_WebM;
  }
}
