/**
 * 录音频谱采集器（offscreen 文档内运行）
 *
 * 录音开始后 popup 会关闭，音频流只存在于 offscreen 文档中，popup 拿不到 MediaStream。
 * 因此频谱必须在 offscreen 侧用 AnalyserNode 采集，再把电平帧广播给当前打开的 popup。
 * 只发送 22 个 0~255 的数值，不传音频数据本身。
 */
import { Cmd } from "../interface";

/** 采集帧率（30fps）。rAF 插值与快起慢落放在 popup 侧，这里只负责原始数据。 */
const SAMPLE_INTERVAL: number = 1000 / 30;

/** FFT 大小：512 → 256 个 bin，48kHz 下每个 bin 约 187Hz，足够覆盖人声与音乐频段 */
const FFT_SIZE: number = 512;

interface FrequencyBucket {
  start: number;
  end: number;
  /** 高频能量天然偏低，按段位做线性补偿，让右侧柱子也有可见跳动 */
  gain: number;
}

export class SpectrumAnalyzer {
  private barCount: number;

  private context?: AudioContext;

  private source?: MediaStreamAudioSourceNode;

  private analyser?: AnalyserNode;

  /** 增益为 0 的输出节点：保证 WebAudio 图被处理，又不会把录音回放出来 */
  private sink?: GainNode;

  private timerId: number = 0;

  private frequencyData?: Uint8Array<ArrayBuffer>;

  private buckets: FrequencyBucket[] = [];

  constructor (barCount: number = 22) {
    this.barCount = barCount;
  }

  /** 接上音频流并建好 FFT 图。无音频轨时静默跳过（摄像头/屏幕录制不启动频谱）。 */
  attach (stream: MediaStream): void {
    this.dispose();
    if (stream.getAudioTracks().length === 0) {
      return;
    }

    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = 0.6;
    const sink = context.createGain();
    sink.gain.value = 0;

    source.connect(analyser);
    analyser.connect(sink);
    sink.connect(context.destination);

    this.context = context;
    this.source = source;
    this.analyser = analyser;
    this.sink = sink;
    this.frequencyData = new Uint8Array(analyser.frequencyBinCount);
    this.buckets = this.createBuckets(analyser.frequencyBinCount);

    // 后台文档里 AudioContext 可能被挂起，显式恢复；失败也不影响录制本身
    if (context.state === 'suspended') {
      context.resume().catch(() => {});
    }
  }

  /** 启动定时采样并广播电平帧 */
  start (): void {
    if (this.timerId || !this.analyser) {
      return;
    }
    this.timerId = window.setInterval(() => this.sample(), SAMPLE_INTERVAL);
  }

  /** 停止采样；保留 FFT 图，便于同一段录制内重新开始 */
  stop (): void {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = 0;
    }
  }

  /** 彻底释放：断图并关闭 AudioContext，避免设备/上下文残留 */
  dispose (): void {
    this.stop();
    if (this.source) {
      this.source.disconnect();
      this.source = undefined;
    }
    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = undefined;
    }
    if (this.sink) {
      this.sink.disconnect();
      this.sink = undefined;
    }
    this.frequencyData = undefined;
    this.buckets = [];
    const context = this.context;
    this.context = undefined;
    if (context && context.state !== 'closed') {
      context.close().catch(() => {});
    }
  }

  /** 对数分桶：低频段窄、高频段宽，更贴近人耳感知与预览里的包络 */
  private createBuckets (binCount: number): FrequencyBucket[] {
    const minBin: number = 1;
    const maxBin: number = Math.min(binCount - 1, 140);
    const ratio: number = maxBin / minBin;
    const buckets: FrequencyBucket[] = [];
    for (let i = 0; i < this.barCount; i++) {
      const start: number = Math.max(minBin, Math.floor(minBin * Math.pow(ratio, i / this.barCount)));
      const next: number = Math.max(minBin, Math.ceil(minBin * Math.pow(ratio, (i + 1) / this.barCount)));
      const end: number = Math.max(start + 1, Math.min(maxBin + 1, next));
      buckets.push({ start, end, gain: 1 + i * 0.06 });
    }
    return buckets;
  }

  private sample (): void {
    const analyser = this.analyser;
    const data = this.frequencyData;
    if (!analyser || !data) {
      return;
    }
    analyser.getByteFrequencyData(data);
    const levels: number[] = [];
    for (const bucket of this.buckets) {
      let sum: number = 0;
      let count: number = 0;
      for (let i = bucket.start; i < bucket.end && i < data.length; i++) {
        sum += data[i];
        count++;
      }
      const average: number = count > 0 ? sum / count : 0;
      levels.push(Math.min(255, Math.round(average * bucket.gain)));
    }

    // popup 可能没打开（用户点了开始后 popup 会自动关闭），此时没有接收端。
    // 用 callback 消费 lastError，避免 unhandled rejection；广播失败绝不影响录制。
    try {
      chrome.runtime.sendMessage({ cmd: Cmd.SpectrumFrame, levels }, () => {
        void chrome.runtime.lastError;
      });
    } catch (_) {
      // 后台尚未就绪时静默跳过这一帧
    }
  }
}
