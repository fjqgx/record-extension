import { AudioFormat } from "../interface";
import { EventEmitter } from "./event-emitter";

/** 音频录制实际使用的容器 mimeType */
export const enum AudioMimeType {
  WebM = 'audio/webm',
  /** 必须带 codecs 精确探测：只写 audio/mp4 时 Chrome 可能用 Opus 装进 MP4，Output 并非 AAC */
  MP4 = 'audio/mp4;codecs=mp4a.40.2',
}

/**
 * 原生 MediaRecorder 音频录制器。
 *
 * mix-recorder 的 support() 只认 audio/webm / video/webm / video/mp4，
 * 无法录制 audio/mp4（M4A），所以音频链路改用此类；视频/屏幕仍走 mix-recorder。
 * complete 事件额外携带实际使用的 mimeType，便于 M4A 回退后按真实格式写库。
 */
export class AudioRecorder extends EventEmitter {

  private recorder?: MediaRecorder;

  /**
   * 浏览器是否真正支持 AAC-LC 编码。
   * 只探测 audio/mp4 会把 Opus-in-MP4 误判为 M4A，因此必须带上 mp4a.40.2。
   * 界面选项与录制器共用此判断，保证「看得到」就等于「录得出来」。
   */
  static supportsM4A (): boolean {
    return typeof MediaRecorder !== 'undefined'
      && MediaRecorder.isTypeSupported(AudioMimeType.MP4);
  }

  /**
   * 目标格式在当前浏览器实际可用的录制 mimeType。
   * WAV 无法由 MediaRecorder 直接产出，先用 WebM 录制、complete 后转码；
   * M4A 在无 AAC 编码能力的浏览器上回退 WebM，不输出名不副实的 Opus-in-MP4。
   */
  static resolveMimeType (format: AudioFormat): AudioMimeType {
    if (format === AudioFormat.M4A && AudioRecorder.supportsM4A()) {
      return AudioMimeType.MP4;
    }
    return AudioMimeType.WebM;
  }

  /** 实际 mimeType 对应的文件格式，用于写库与下载后缀 */
  static formatOfMimeType (mimeType: string): AudioFormat {
    return mimeType.indexOf(AudioMimeType.MP4) === 0 ? AudioFormat.M4A : AudioFormat.WebM;
  }

  startRecord (mediaStream: MediaStream, mimeType: AudioMimeType, targetFormat: AudioFormat): void {
    this.stopRecord();
    const chunks: Blob[] = [];
    // chunks / mimeType / format 捕获到局部变量：连续录制时上一次的 onstop
    // 可能晚于本次 start 触发，读实例字段会串到新一次的格式与数据
    const recorder: MediaRecorder = new MediaRecorder(mediaStream, { mimeType });
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };
    recorder.onstop = () => {
      const blob: Blob = new Blob(chunks, { type: mimeType });
      if (this.recorder === recorder) {
        this.recorder = undefined;
      }
      this.emit('complete', blob, mimeType, targetFormat);
    };
    recorder.start(1000);
    this.recorder = recorder;
  }

  stopRecord (): void {
    const recorder = this.recorder;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    this.recorder = undefined;
  }
}

/** 把 4 字节 ASCII 写进 DataView（WAV 头固定字段） */
function writeAscii (view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/** 把 AudioBuffer 编码为 16bit PCM WAV */
function encodeWav (audioBuffer: AudioBuffer): Blob {
  const channelCount: number = audioBuffer.numberOfChannels;
  const sampleRate: number = audioBuffer.sampleRate;
  const frameCount: number = audioBuffer.length;
  const bytesPerSample: number = 2;
  const blockAlign: number = channelCount * bytesPerSample;
  const dataSize: number = frameCount * blockAlign;
  const buffer: ArrayBuffer = new ArrayBuffer(44 + dataSize);
  const view: DataView = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);          // fmt 块长度
  view.setUint16(20, 1, true);           // PCM 编码
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // 字节率
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bytesPerSample * 8, true);      // 位深
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // 按帧交错写入各声道，浮点样本裁剪到 [-1,1] 后转 16bit 整型
  const channels: Float32Array[] = [];
  for (let i = 0; i < channelCount; i++) {
    channels.push(audioBuffer.getChannelData(i));
  }
  let offset: number = 44;
  for (let frame = 0; frame < frameCount; frame++) {
    for (let ch = 0; ch < channelCount; ch++) {
      const sample: number = Math.max(-1, Math.min(1, channels[ch][frame]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * 把录制得到的 WebM/M4A blob 解码并重封装为 16bit PCM WAV。
 * 解码失败时返回 null，调用方据此回退保存原始文件（按实际格式记录）。
 */
export async function convertBlobToWav (blob: Blob): Promise<Blob | null> {
  try {
    const arrayBuffer: ArrayBuffer = await blob.arrayBuffer();
    const context: AudioContext = new AudioContext();
    let audioBuffer: AudioBuffer;
    try {
      audioBuffer = await context.decodeAudioData(arrayBuffer);
    } finally {
      context.close().catch(() => {});
    }
    return encodeWav(audioBuffer);
  } catch (_) {
    return null;
  }
}
