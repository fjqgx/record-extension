
import React, { useEffect, useRef, useState } from "react";
import { AudioFormat, DBItem, MediaType } from "../../interface";
import { AudioItemComponent } from "./audio-item-component";
import "./index.css"
import { downLoadFile } from "../../utils";
import { formatTimestamp } from "../../utils/time";
import {
  createSpectrumBuckets,
  FrequencyBucket,
  readSpectrumLevels,
  SPECTRUM_BAR_COUNT,
  SPECTRUM_FFT_SIZE,
} from "../../utils/spectrum-levels";

interface AudioListComponentProps {
  audioList: DBItem[];
  defaultItem?: DBItem;
  /** 刚录制完成的时间戳，用于把该条排到最前并高亮 */
  defaultTimestamp?: number;
  /** 所在 Tab 是否激活，切走时停止播放 */
  active?: boolean;
  onDeleteItem: (item: DBItem, mediaType: MediaType) => void | Promise<boolean>;
}

/** 回放用的 WebAudio 分析图，绑定在常驻的 audio 元素上，只创建一次 */
interface AnalyserGraph {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  analyser: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
  buckets: FrequencyBucket[];
}

/** 采样帧率，与录制侧一致（30fps） */
const SAMPLE_INTERVAL: number = 1000 / 30;

/**
 * 历史记录中音频列表
 */
export const AudioListComponent: React.FC<AudioListComponentProps> = (props: AudioListComponentProps) => {
  const [audioElement] = useState<HTMLAudioElement>(document.createElement("audio"));
  const [currentPlayTimeStamp, setCurrentPlayTimeStamp] = useState(0);
  const [playTime, setPlayTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioUrlRef = useRef<string>("");

  // 频谱帧只存 ref，30fps 采样不触发 React 重渲染；渲染由胶囊内部 rAF 完成
  const levelsRef = useRef<number[]>(new Array<number>(SPECTRUM_BAR_COUNT).fill(0));
  const analyserRef = useRef<AnalyserGraph | null>(null);
  const sampleTimerRef = useRef<number>(0);
  const timeTimerRef = useRef<number>(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const seekCleanupRef = useRef<(() => void) | null>(null);

  // MediaRecorder 生成的 WebM 常常没有时长元数据（duration = Infinity），
  // 需要先 seek 到极大值让浏览器回填真实时长，再 seek 回 0。这些标记管控该过程。
  const pendingPlayRef = useRef<boolean>(false);
  const fixingDurationRef = useRef<boolean>(false);

  const stopSampling = () => {
    if (sampleTimerRef.current) {
      clearInterval(sampleTimerRef.current);
      sampleTimerRef.current = 0;
    }
    if (timeTimerRef.current) {
      clearInterval(timeTimerRef.current);
      timeTimerRef.current = 0;
    }
    levelsRef.current = new Array<number>(SPECTRUM_BAR_COUNT).fill(0);
  };

  /**
   * 首次播放时建立分析图。createMediaElementSource 对同一个元素只能调用一次，
   * 但换 blob src 后仍持续生效，所以创建后复用即可。
   * analyser 必须连到 destination，否则接管后的音频没有输出、播放会变静音。
   */
  const ensureAnalyser = (): AnalyserGraph | null => {
    if (analyserRef.current) {
      return analyserRef.current;
    }
    try {
      const context = new AudioContext();
      const source = context.createMediaElementSource(audioElement);
      const analyser = context.createAnalyser();
      analyser.fftSize = SPECTRUM_FFT_SIZE;
      // 与录制侧保持一致：放宽 dB 窗口，避免安静输入在低频段直接顶满。
      analyser.minDecibels = -70;
      analyser.maxDecibels = -10;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);
      analyser.connect(context.destination);
      const graph: AnalyserGraph = {
        context,
        source,
        analyser,
        data: new Uint8Array(analyser.frequencyBinCount),
        buckets: createSpectrumBuckets(SPECTRUM_BAR_COUNT, analyser.frequencyBinCount),
      };
      analyserRef.current = graph;
      return graph;
    } catch (_) {
      // WebAudio 不可用时退化为普通播放，只是没有频谱
      return null;
    }
  };

  const startSampling = () => {
    const graph = analyserRef.current;
    if (!graph) {
      return;
    }
    stopSampling();
    if (graph.context.state === 'suspended') {
      graph.context.resume().catch(() => {});
    }
    sampleTimerRef.current = window.setInterval(() => {
      graph.analyser.getByteFrequencyData(graph.data);
      levelsRef.current = readSpectrumLevels(graph.data, graph.buckets);
    }, SAMPLE_INTERVAL);
    // 播放进度单独更新，100ms 让进度条更平滑，同时驱动胶囊计时
    timeTimerRef.current = window.setInterval(() => {
      setPlayTime(Math.round(audioElement.currentTime * 1000));
    }, 100);
  };

  /** 真正开始播放（时长解析完成后调用），音频输出已由 analyser 图接管 */
  const doPlay = () => {
    const graph = analyserRef.current;
    if (graph && graph.context.state === 'suspended') {
      graph.context.resume().catch(() => {});
    }
    audioElement.play().then(() => {
      startSampling();
    }).catch(() => {
      // 自动播放被浏览器拦截时恢复未播放状态
      releaseAudio();
      setCurrentPlayTimeStamp(0);
    });
  };

  const releaseAudio = () => {
    audioElement.pause();
    stopSampling();
    if (seekCleanupRef.current) {
      seekCleanupRef.current();
      seekCleanupRef.current = null;
    }
    pendingPlayRef.current = false;
    fixingDurationRef.current = false;
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = "";
    }
    audioElement.src = "";
    setPlayTime(0);
    setDuration(0);
  };

  const onPlay = (data: DBItem) => {
    // 先停上一条并释放其 Blob URL，避免播放切换时泄漏
    releaseAudio();
    // createMediaElementSource 与 resume 都放在点击手势内，避开自动播放限制
    ensureAnalyser();
    audioUrlRef.current = URL.createObjectURL(data.blob);
    audioElement.src = audioUrlRef.current;
    pendingPlayRef.current = true;
    setCurrentPlayTimeStamp(data.timestamp);
    setPlayTime(0);
    setDuration(0);
  }

  const onStop = () => {
    releaseAudio();
    setCurrentPlayTimeStamp(0);
  }

  const onDownload = (item: DBItem) => {
    // 旧记录没有 format 字段，按 WebM 处理，保持原有下载行为
    const ext: string = item.format || AudioFormat.WebM;
    const fileName: string = `${formatTimestamp(item.timestamp)}.${ext}`;
    downLoadFile(item.blob, fileName);
  }

  const onDelete = (item: DBItem) => {
    // 正在播放的条目被删除时先停播，避免继续播放已删除的 Blob
    if (item.timestamp === currentPlayTimeStamp) {
      onStop();
    }
    props.onDeleteItem(item, MediaType.Audio);
  }

  /** 进度条点击/拖动跳转 */
  const onTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0 || fixingDurationRef.current) {
      return;
    }
    const track = trackRef.current;
    if (!track) {
      return;
    }
    const seek = (clientX: number) => {
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) {
        return;
      }
      const ratio: number = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      audioElement.currentTime = ratio * duration;
      setPlayTime(Math.round(ratio * duration * 1000));
    };
    seek(e.clientX);
    try { track.setPointerCapture(e.pointerId); } catch (_) { /* 不支持捕获时仅响应点击 */ }
    const onMove = (ev: PointerEvent) => seek(ev.clientX);
    const onUp = () => {
      track.removeEventListener('pointermove', onMove);
      track.removeEventListener('pointerup', onUp);
      seekCleanupRef.current = null;
    };
    track.addEventListener('pointermove', onMove);
    track.addEventListener('pointerup', onUp);
    seekCleanupRef.current = () => {
      track.removeEventListener('pointermove', onMove);
      track.removeEventListener('pointerup', onUp);
    };
  }

  // 切到其他 Tab 时停止播放，避免音频在后台继续播放
  useEffect(() => {
    if (props.active === false) {
      onStop();
    }
  }, [props.active]);

  useEffect(() => {
    /**
     * WebM 的 Infinity 时长修正：seek 到极大值会触发 seeked，此时 duration 变成真实值。
     * 修正完成后 seek 回 0，再执行之前挂起的播放。
     */
    const onLoadedMetadata = () => {
      const value: number = audioElement.duration;
      if (Number.isFinite(value) && value > 0) {
        setDuration(value);
        if (pendingPlayRef.current) {
          pendingPlayRef.current = false;
          doPlay();
        }
        return;
      }
      // duration = Infinity：先不播放，借 seek 触发时长回填
      fixingDurationRef.current = true;
      try {
        audioElement.currentTime = 1e101;
      } catch (_) {
        // 极端情况下修正失败，仍照常播放，只是进度条不可用
        fixingDurationRef.current = false;
        if (pendingPlayRef.current) {
          pendingPlayRef.current = false;
          doPlay();
        }
      }
    };

    const onSeeked = () => {
      if (!fixingDurationRef.current) {
        return;
      }
      const value: number = audioElement.duration;
      if (!Number.isFinite(value) || value <= 0) {
        return;
      }
      fixingDurationRef.current = false;
      setDuration(value);
      try { audioElement.currentTime = 0; } catch (_) { /* 忽略 seek 失败 */ }
      if (pendingPlayRef.current) {
        pendingPlayRef.current = false;
        doPlay();
      }
    };

    const onEnded = () => {
      stopSampling();
      setCurrentPlayTimeStamp(0);
      setPlayTime(0);
    };

    audioElement.addEventListener("loadedmetadata", onLoadedMetadata);
    audioElement.addEventListener("seeked", onSeeked);
    audioElement.addEventListener("ended", onEnded);
    return () => {
      audioElement.removeEventListener("loadedmetadata", onLoadedMetadata);
      audioElement.removeEventListener("seeked", onSeeked);
      audioElement.removeEventListener("ended", onEnded);
      // 组件卸载时释放 audio 元素持有的 Blob URL 和 WebAudio 图
      releaseAudio();
      const graph = analyserRef.current;
      if (graph && graph.context.state !== 'closed') {
        graph.context.close().catch(() => {});
      }
    };
  }, [audioElement]);

  // 把刚录制的条目排到最前，方便定位
  const sortedList: DBItem[] = props.defaultTimestamp
    ? [...props.audioList].sort((a: DBItem, b: DBItem) => {
      if (a.timestamp === props.defaultTimestamp) return -1;
      if (b.timestamp === props.defaultTimestamp) return 1;
      return 0;
    })
    : props.audioList;

  return (
    <div className="audio-list-container">
      <div className="audio-list-grid">
        {sortedList.map((item: DBItem) => (
          <AudioItemComponent
            key={item.timestamp}
            playTimeStamp={currentPlayTimeStamp}
            data={item}
            highlighted={item.timestamp === props.defaultTimestamp}
            levelsRef={levelsRef}
            playTime={playTime}
            duration={duration}
            trackRef={trackRef}
            onTrackPointerDown={onTrackPointerDown}
            onPlay={onPlay}
            onStop={onStop}
            onDownload={onDownload}
            onDelete={onDelete} />
        ))}
      </div>
    </div>
  );
}
