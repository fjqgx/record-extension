/**
 * 频谱电平计算（录制采集 / 历史回放共用）
 *
 * 录制时由 offscreen 的 SpectrumAnalyzer 调用；历史回放时由 AudioListComponent
 * 对 <audio> 元素做 AnalyserNode 采样时调用。两处共用分桶和增益算法，
 * 保证回放时的频谱柱与录制时看到的一致。
 */

/** 频谱柱数量，与 spectrum-capsule 的 BAR_COUNT 一致 */
export const SPECTRUM_BAR_COUNT: number = 22;

/** FFT 大小：512 → 256 个 bin，48kHz 下每 bin 约 94Hz */
export const SPECTRUM_FFT_SIZE: number = 512;

export interface FrequencyBucket {
  start: number;
  end: number;
  /** 高频能量天然偏低，按段位做线性补偿 */
  gain: number;
}

/** 对数分桶：低频段窄、高频段宽，更贴近人耳感知与胶囊的包络 */
export function createSpectrumBuckets (barCount: number, binCount: number): FrequencyBucket[] {
  const minBin: number = 1;
  const maxBin: number = Math.min(binCount - 1, 140);
  const ratio: number = maxBin / minBin;
  const buckets: FrequencyBucket[] = [];
  for (let i = 0; i < barCount; i++) {
    const start: number = Math.max(minBin, Math.floor(minBin * Math.pow(ratio, i / barCount)));
    const next: number = Math.max(minBin, Math.ceil(minBin * Math.pow(ratio, (i + 1) / barCount)));
    const end: number = Math.max(start + 1, Math.min(maxBin + 1, next));
    buckets.push({ start, end, gain: 1 + i * 0.06 });
  }
  return buckets;
}

/** 把频域数据归并成 barCount 段 0~255 电平 */
export function readSpectrumLevels (data: Uint8Array<ArrayBuffer>, buckets: FrequencyBucket[]): number[] {
  const levels: number[] = [];
  for (const bucket of buckets) {
    let sum: number = 0;
    let count: number = 0;
    for (let i = bucket.start; i < bucket.end && i < data.length; i++) {
      sum += data[i];
      count++;
    }
    const average: number = count > 0 ? sum / count : 0;
    levels.push(Math.min(255, Math.round(average * bucket.gain)));
  }
  return levels;
}
