import { Button, Select, Switch, Typography } from "antd";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { describeMediaError, enumDeviceList, watchDeviceChange } from "../../utils/device";
import { LoginComponent } from "../login-component";
import { MediaTypeTabComponent } from "../media-type-tab-component";
import { AudioFormat, Cmd, MediaType } from "../../interface";
import { formatTime } from "../../utils/time";
import { sendExtensionMessage } from "../../utils";
import { WaveIcon } from "../icons";
import { MediaErrorTip } from "../media-error-tip";
import { Message } from "../../interface";
import { AudioRecorder } from "../../utils/audio-recorder";
import { VersionLabel } from "../version-label";

type OptionType = { value: string, label: string };

/** 录音格式选项：M4A 仅在浏览器真正支持 AAC-LC 时出现，避免录出 Opus-in-MP4 */
const AUDIO_FORMAT_OPTIONS: OptionType[] = [
  { value: AudioFormat.WebM, label: 'WebM · Opus' },
  ...(AudioRecorder.supportsM4A() ? [{ value: AudioFormat.M4A, label: 'M4A · AAC' }] : []),
  { value: AudioFormat.WAV, label: 'WAV · PCM' },
];

interface AudioComponentProps {
  onMediaTypeSelect: (type: MediaType) => void;
}

/** 耳返电平条采样间隔（30fps），只更新 DOM style，不触发组件重渲染 */
const LEVEL_INTERVAL: number = 1000 / 30;

/** 电平条增益：原始平均电平普遍偏低，放大后视觉上更接近真实说话起伏 */
const LEVEL_GAIN: number = 1.8;

interface AnalyserNodes {
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  sink: GainNode;
}

export const AudioComponent: React.FC<AudioComponentProps> = (props: AudioComponentProps) => {
  const [audioDeviceList, setAudioDeviceList] = useState<OptionType[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState('');
  const [audioFormat, setAudioFormat] = useState<AudioFormat>(AudioFormat.WebM);
  const [openAudioPlayback, setOpenAudioPlayback] = useState(false);

  const [playTime, setPlayTime] = useState('00:00');
  const [errorMessage, setErrorMessage] = useState('');
  const [playbackError, setPlaybackError] = useState('');

  // 流和音频元素用 ref 管理：Promise 回调里必须能读到最新实例，state 会有滞后
  const audioElementRef = useRef<HTMLAudioElement | null>(null);
  if (audioElementRef.current === null && typeof document !== 'undefined') {
    audioElementRef.current = document.createElement('audio');
  }
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNodes | null>(null);
  const levelTimerRef = useRef<number>(0);
  const levelBarRef = useRef<HTMLDivElement | null>(null);

  /** 每次申请/释放耳返都递增，用来丢弃切换开关时在途的过期 Promise 回调 */
  const requestIdRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  const refreshDeviceList = useCallback(() => {
    enumDeviceList('audio').then((list: MediaDeviceInfo[]) => {
      if (!mountedRef.current) {
        return;
      }
      // 权限未授予时 deviceId / label 都是空串，这种 option 选了也等于没选
      const arr: OptionType[] = list
        .filter((info: MediaDeviceInfo) => Boolean(info.deviceId) && Boolean(info.label))
        .map((info: MediaDeviceInfo) => ({ value: info.deviceId, label: info.label }));
      setAudioDeviceList(arr);
    }).catch(() => {
      // 设备枚举失败时保留空列表，用户仍可用系统默认设备
    });
  }, []);

  useEffect(() => {
    refreshDeviceList();
    // 热插拔后重新枚举，让新插入的麦克风即时出现在列表里
    return watchDeviceChange(refreshDeviceList);
  }, [refreshDeviceList]);

  useEffect(() => {
    const audio = audioElementRef.current;
    if (!audio) {
      return;
    }
    const onTimeUpdate = () => {
      setPlayTime(formatTime(audio.currentTime * 1000, false));
    };
    audio.addEventListener('timeupdate', onTimeUpdate);
    return () => {
      mountedRef.current = false;
      audio.removeEventListener('timeupdate', onTimeUpdate);
      requestIdRef.current += 1;
      releaseDevice();
    };
  }, [audioElementRef]);

  useEffect(() => {
    if (openAudioPlayback) {
      requestDeviceAndPlay();
    }
  }, [openAudioPlayback]);

  const stopLevelSampler = useCallback(() => {
    if (levelTimerRef.current) {
      clearInterval(levelTimerRef.current);
      levelTimerRef.current = 0;
    }
  }, []);

  const disposeAnalyser = useCallback(() => {
    const nodes = analyserRef.current;
    if (!nodes) {
      return;
    }
    try { nodes.source.disconnect(); } catch (_) { /* 已断开 */ }
    try { nodes.analyser.disconnect(); } catch (_) { /* 已断开 */ }
    try { nodes.sink.disconnect(); } catch (_) { /* 已断开 */ }
    if (nodes.context.state !== 'closed') {
      nodes.context.close().catch(() => {});
    }
    analyserRef.current = null;
  }, []);

  /** 释放当前耳返流：使在途请求失效、停轨、断开分析器、重置进度与电平条 */
  const releaseDevice = useCallback(() => {
    requestIdRef.current += 1;
    stopLevelSampler();
    disposeAnalyser();

    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
      streamRef.current = null;
    }
    const audio = audioElementRef.current;
    if (audio) {
      audio.pause();
      audio.srcObject = null;
    }
    if (levelBarRef.current) {
      levelBarRef.current.style.width = '0%';
    }
    setPlayTime('00:00');
  }, [stopLevelSampler, disposeAnalyser]);

  /** 用 AnalyserNode 读真实电平，直接改 DOM 宽度，避免每帧 setState 重渲染整个 popup */
  const startLevelSampler = useCallback((stream: MediaStream) => {
    try {
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.7;

      // 增益为 0 的 sink：保证 WebAudio 图被处理，又不会把麦克风流重复回放一次
      const sink = context.createGain();
      sink.gain.value = 0;
      source.connect(analyser);
      analyser.connect(sink);
      sink.connect(context.destination);
      if (context.state === 'suspended') {
        context.resume().catch(() => {});
      }
      analyserRef.current = { context, source, analyser, sink };

      const data: Uint8Array<ArrayBuffer> = new Uint8Array(analyser.frequencyBinCount);
      stopLevelSampler();
      levelTimerRef.current = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        // 跳过 0 号 bin（直流分量），取人声主要能量段
        const end: number = Math.min(data.length, 96);
        let sum: number = 0;
        for (let i = 1; i < end; i++) {
          sum += data[i];
        }
        const avg: number = end > 1 ? sum / (end - 1) : 0;
        const percent: number = Math.min(100, Math.round((avg / 255) * 100 * LEVEL_GAIN));
        if (levelBarRef.current) {
          levelBarRef.current.style.width = percent + '%';
        }
      }, LEVEL_INTERVAL);
    } catch (_) {
      // 电平分析失败不影响耳返播放本身
    }
  }, [stopLevelSampler]);

  const requestDeviceAndPlay = useCallback((deviceIdOverride?: string) => {
    // 先停旧流再申请新流；releaseDevice 会使所有在途请求失效
    releaseDevice();
    const requestId: number = requestIdRef.current;
    setPlaybackError('');

    // 切换设备时 state 更新是异步的，用传入的新 id 而不是闭包里的旧 state。
    // 开关耳返时不传，仍用 state 当前值。
    const targetDeviceId: string = deviceIdOverride !== undefined ? deviceIdOverride : audioDeviceId;

    // exact：用户明确选了某个麦克风就必须用它，不允许 Chrome 静默回退到默认设备。
    // 那些「有问题的麦克风」正是 ideal 约束下最容易被悄悄选中的设备。
    const constraints: MediaStreamConstraints = targetDeviceId
      ? { audio: { deviceId: { exact: targetDeviceId } } }
      : { audio: true };

    navigator.mediaDevices.getUserMedia(constraints).then((stream: MediaStream) => {
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        // 开关已被切换/组件已卸载：丢弃这一路流，避免泄漏和串音
        stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
        return;
      }

      const audio = audioElementRef.current;
      if (!audio) {
        stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
        return;
      }

      streamRef.current = stream;
      audio.srcObject = stream;
      audio.muted = false;
      audio.volume = 1;
      startLevelSampler(stream);

      return audio.play().then(() => {
        if (requestId !== requestIdRef.current) {
          stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
        }
      }).catch((err: unknown) => {
        if (requestId !== requestIdRef.current) {
          return;
        }
        setPlaybackError('耳返播放失败：' + describeMediaError(err));
      });
    }).catch((err: unknown) => {
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      setPlaybackError('耳返开启失败：' + describeMediaError(err));
    });
  }, [audioDeviceId, releaseDevice, startLevelSampler]);

  const onAudioDeviceSelectChange = (value: string) => {
    setAudioDeviceId(value);
    // 耳返开着时换设备：立刻停旧流并用新设备重建，否则会出现"选了没生效"。
    // 传 value 而非依赖 state，避免异步更新拿到旧 id。
    if (openAudioPlayback) {
      requestDeviceAndPlay(value);
    }
  }

  const onSwitchChange = (checked: boolean) => {
    setOpenAudioPlayback(checked);
    setPlaybackError('');
    if (!checked) {
      releaseDevice();
    }
  }

  const onStartRecordClick = () => {
    releaseDevice();
    setOpenAudioPlayback(false);
    setErrorMessage('');
    // 等 offscreen 回传结果：成功再关 popup，失败则留在页面显示原因
    sendExtensionMessage(Cmd.RequestMedia, {
      type: MediaType.Audio,
      audioEnabled: true,
      audio: audioDeviceId,
      audioFormat,
    })
      .then((response: Message) => {
        if (response && response.message) {
          setErrorMessage(response.message);
          return;
        }
        window.close();
      })
      .catch(() => {
        setErrorMessage('请求录制失败，请重新打开扩展重试');
      });
  }

  const onSelectChange = (type: MediaType) => {
    if (type !== MediaType.Audio) {
      releaseDevice();
      props.onMediaTypeSelect(type);
    }
  }

  return (
    <div style={{ width: "471px", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", borderBottom: "1px solid var(--line)" }}>
        <MediaTypeTabComponent onSelectChange={onSelectChange} mediaType={MediaType.Audio} />
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <VersionLabel />
          <LoginComponent />
        </div>
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <div className="ui-panel" style={{ padding: "16px" }}>
          <label className="ui-field-label">麦克风设备</label>
          <Select
            className="ui-select-wrap"
            style={{ width: "100%" }}
            options={audioDeviceList}
            value={audioDeviceId}
            placeholder="系统默认设备"
            onChange={onAudioDeviceSelectChange}
          />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "16px", fontSize: "13px", color: "var(--ink-2)" }}>
            <span>播放耳返（实时监听）</span>
            <Switch checkedChildren={null} unCheckedChildren={null} value={openAudioPlayback} onChange={onSwitchChange} />
          </div>
          <label className="ui-field-label" style={{ marginTop: "16px" }}>录制格式</label>
          <Select
            className="ui-select-wrap"
            style={{ width: "100%" }}
            options={AUDIO_FORMAT_OPTIONS}
            value={audioFormat}
            onChange={(value: AudioFormat) => setAudioFormat(value)}
          />
          {openAudioPlayback ? (
            <div style={{ marginTop: "16px", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "10px", padding: "14px", display: "flex", alignItems: "center", gap: "12px" }}>
              <WaveIcon size={20} style={{ color: "var(--primary)" }} />
              <div style={{ flex: 1, height: "6px", background: "var(--line)", borderRadius: "99px", overflow: "hidden" }}>
                <div ref={levelBarRef} style={{ width: "0%", height: "100%", background: "var(--primary)", borderRadius: "99px", transition: "width 60ms linear" }} />
              </div>
              <Typography.Text style={{ fontSize: "12px", color: "var(--ink-3)" }}>{playTime}</Typography.Text>
            </div>
          ) : null}
          {playbackError ? (
            <div style={{
              marginTop: "12px",
              padding: "9px 11px",
              background: "var(--danger-soft, #FEF2F2)",
              border: "1px solid var(--danger, #EF4444)",
              borderRadius: "9px",
              color: "var(--danger, #EF4444)",
              fontSize: "12px",
              lineHeight: 1.6,
            }}>
              {playbackError}
              <div style={{ opacity: 0.75, marginTop: "4px" }}>若听不到声音，请检查系统默认输出设备是否为你正在使用的耳机/扬声器。</div>
            </div>
          ) : null}
        </div>
        <Button className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: "18px" }} onClick={onStartRecordClick}>开始录制</Button>
        <MediaErrorTip message={errorMessage} />
      </div>
    </div>
  );
};
