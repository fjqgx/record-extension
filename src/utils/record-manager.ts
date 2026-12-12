import { AudioFormat, Cmd, MediaConstraints, MediaFormat, MediaType, Message, RecorderState, VideoFormat } from "../interface";
import { describeMediaError, requestMicrophone, requestScreen, requestUserMedia } from "./device";
import { SpectrumAnalyzer } from "./spectrum-analyzer";
import { AudioRecorder } from "./audio-recorder";
import { VideoRecorder } from "./video-recorder";
import { AudioMixer } from "./audio-mixer";
import { RecordingSaves } from "./recording-saves";

/** 原始采集轨和合成输出都属于本次请求，包括编码器还没成功启动的阶段。 */
class CaptureResources {
  private tracks = new Set<MediaStreamTrack>();
  private detachEnded?: () => void;
  mixer?: AudioMixer;
  spectrum?: SpectrumAnalyzer;

  own (stream: MediaStream): MediaStream {
    stream.getTracks().forEach(track => this.tracks.add(track));
    return stream;
  }

  listenForEnd (stream: MediaStream, onEnd: () => void): void {
    const tracks = stream.getTracks();
    tracks.forEach(track => track.addEventListener('ended', onEnd));
    this.detachEnded = () => tracks.forEach(track => track.removeEventListener('ended', onEnd));
  }

  release (): void {
    this.detachEnded?.();
    this.spectrum?.dispose();
    this.mixer?.dispose();
    this.tracks.forEach(track => track.stop());
    this.tracks.clear();
  }
}

interface ActiveRecording {
  taskId: number;
  startedAt: number;
  warning?: string;
  stop: () => void;
}

export class RecordManager {
  private active?: ActiveRecording;
  private acquiring = false;
  private lastTaskId = 0;
  private revision = 0;
  private saves = new RecordingSaves(() => this.publishState());

  getState (): RecorderState {
    const active = this.active;
    return {
      revision: this.revision,
      active: active && { taskId: active.taskId, startedAt: active.startedAt, warning: active.warning },
      pending: this.saves.list(),
    };
  }

  private publishState (): void {
    ++this.revision;
    chrome.runtime.sendMessage({ cmd: Cmd.RecorderStateChanged, state: this.getState() }, () => {
      void chrome.runtime.lastError;
    });
  }

  retrySave (taskId: number): void {
    this.saves.retry(taskId);
  }

  async requestMedia ({ cmd, data }: Message): Promise<Message> {
    if (this.acquiring || this.active) {
      throw { cmd, message: '已有录制正在启动或进行中', state: this.getState() };
    }
    if (!data || ![MediaType.Audio, MediaType.Camera, MediaType.Screen].includes(data.type)) {
      throw { cmd, message: '无效的录制类型', state: this.getState() };
    }

    this.acquiring = true;
    const resources = new CaptureResources();
    try {
      const { stream, warning } = await this.acquire(data, resources);
      const requiredTracks = data.type === MediaType.Audio ? stream.getAudioTracks() : stream.getVideoTracks();
      if (!requiredTracks.some(track => track.readyState === 'live') || !stream.active) {
        throw new DOMException('采集已结束', 'AbortError');
      }

      const startedAt = Date.now();
      const taskId = Math.max(startedAt, this.lastTaskId + 1);
      this.lastTaskId = taskId;
      const type = data.type;
      const complete = (blob: Blob, format: MediaFormat, targetFormat?: AudioFormat) => {
        // 浏览器也可自行停止编码。延迟到达的旧 onstop 只能操作它自己的任务。
        this.stopRecord(taskId);
        this.saves.complete(taskId, type, blob, format, targetFormat);
      };

      resources.listenForEnd(stream, () => this.stopRecord(taskId));
      const encoder = this.startEncoder(stream, data, complete);
      this.active = { taskId, startedAt, warning, stop: () => {
        try {
          encoder.stopRecord();
        } finally {
          resources.release();
        }
      } };
      if (type === MediaType.Audio) {
        // 频谱为可选显示，Web Audio 不可用时仍保留已经启动的录音。
        resources.spectrum = new SpectrumAnalyzer();
        try {
          resources.spectrum.attach(stream);
          resources.spectrum.start();
        } catch (_) {
          resources.spectrum.dispose();
        }
      }
      this.publishState();
      return { cmd, taskId, warning, state: this.getState() };
    } catch (err) {
      resources.release();
      throw { cmd, message: describeMediaError(err), state: this.getState() };
    } finally {
      this.acquiring = false;
    }
  }

  stopRecord (taskId?: number): void {
    const recording = this.active;
    if (!recording || (taskId !== undefined && taskId !== recording.taskId)) {
      return;
    }
    this.active = undefined;
    this.saves.begin(recording.taskId);
    recording.stop();
  }

  private async acquire (data: MediaConstraints, resources: CaptureResources): Promise<{ stream: MediaStream; warning?: string }> {
    if (data.type !== MediaType.Screen) {
      return { stream: resources.own(await requestUserMedia(data)) };
    }

    const screen = resources.own(await requestScreen(data));
    let mic: MediaStream | undefined;
    let warning: string | undefined;
    if (data.micEnabled) {
      try {
        mic = resources.own(await requestMicrophone(data.micDeviceId));
      } catch (_) {
        warning = '麦克风不可用，本次未录入麦克风';
      }
    }
    resources.mixer = new AudioMixer();
    const tracks = [...screen.getAudioTracks(), ...(mic?.getAudioTracks() ?? [])];
    const audio = resources.mixer.mix(tracks, [1, 0.8]);
    const stream = resources.own(new MediaStream([...screen.getVideoTracks(), ...(audio ? [audio] : [])]));
    return { stream, warning };
  }

  private startEncoder (
    stream: MediaStream,
    data: MediaConstraints,
    complete: (blob: Blob, format: MediaFormat, targetFormat?: AudioFormat) => void,
  ): AudioRecorder | VideoRecorder {
    if (data.type === MediaType.Audio) {
      const format = data.audioFormat ?? AudioFormat.WebM;
      const mimeType = AudioRecorder.resolveMimeType(format);
      const actualFormat = AudioRecorder.formatOfMimeType(mimeType);
      const encoder = new AudioRecorder();
      encoder.on('complete', (blob: Blob) => complete(blob, actualFormat, format));
      encoder.startRecord(stream, mimeType, format);
      return encoder;
    }

    let format = data.videoFormat ?? VideoFormat.MP4;
    const hasAudio = stream.getAudioTracks().length > 0;
    let mimeType = VideoRecorder.resolveMimeType(format, hasAudio, data.type);
    if (!mimeType && format !== VideoFormat.WebM) {
      format = VideoFormat.WebM;
      mimeType = VideoRecorder.resolveMimeType(format, hasAudio, data.type);
    }
    if (!mimeType) {
      throw new DOMException('没有可用的视频编码格式', 'NotSupportedError');
    }
    const encoder = new VideoRecorder();
    encoder.on('complete', (blob: Blob) => complete(blob, format));
    encoder.startRecord(stream, mimeType, format);
    return encoder;
  }
}
