
import { Button, Select, Switch } from "antd";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { describeMediaError, enumDeviceList, watchDeviceChange } from "../../utils/device";
import { LoginComponent } from "../login-component";
import { MediaTypeTabComponent } from "../media-type-tab-component";
import { Cmd, MediaType, Message, VideoFormat, VideoResolution } from "../../interface";
import { sendExtensionMessage } from "../../utils";
import { MediaErrorTip } from "../media-error-tip";
import { VideoRecorder } from "../../utils/video-recorder";
import { formatResolutionTag, resolutionConstraints } from "../../utils/resolution";
import { VersionLabel } from "../version-label";

type OptionType = {value: string, label: string};

/** 视频格式选项：仅列出浏览器支持的格式，MP4 显式 H.264 + AAC */
const VIDEO_FORMAT_OPTIONS: OptionType[] = [
  ...(VideoRecorder.supports(VideoFormat.MP4) ? [{ value: VideoFormat.MP4, label: 'MP4 · H.264' }] : []),
  ...(VideoRecorder.supports(VideoFormat.WebM) ? [{ value: VideoFormat.WebM, label: 'WebM · VP9' }] : []),
];

/** 分辨率选项，auto 为默认档 */
const RESOLUTION_OPTIONS: OptionType[] = [
  { value: VideoResolution.Auto, label: '自动' },
  { value: VideoResolution.P1080, label: '1080p' },
  { value: VideoResolution.P720, label: '720p' },
  { value: VideoResolution.P480, label: '480p' },
];

interface VideoComponentProps {
  onMediaTypeSelect: (type: MediaType) => void;
}

export const VideoComponent: React.FC<VideoComponentProps> = (props: VideoComponentProps) => {
  const [audioDeviceList, setAudioDeviceList] = useState<OptionType[]>([]);
  const [videoDeviceList, setVideoDeviceList] = useState<OptionType[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState('');
  const [videoDeviceId, setVideoDeviceId] = useState('');
  // 摄像头常开预览、无开关；麦克风开关只控制「是否同时录声音」
  const [recordAudio, setRecordAudio] = useState(true);
  const [videoFormat, setVideoFormat] = useState<VideoFormat>(VIDEO_FORMAT_OPTIONS[0]?.value as VideoFormat ?? VideoFormat.WebM);
  const [videoResolution, setVideoResolution] = useState<VideoResolution>(VideoResolution.Auto);
  const [resolutionTag, setResolutionTag] = useState('');

  const [errorMessage, setErrorMessage] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  // 绑定到 video 的流对象：全程只赋值一次 srcObject，换设备只增删其中的轨，
  // 避免「停整条流→重新 getUserMedia→重赋 srcObject」导致视频画面黑一下再恢复。
  const streamRef = useRef<MediaStream | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const audioTrackRef = useRef<MediaStreamTrack | null>(null);
  // 音/视频各自独立的请求序号：快速连切时丢弃在途的过期请求，避免旧轨覆盖新轨
  const audioRequestIdRef = useRef<number>(0);
  const videoRequestIdRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  // 分辨率档位用 ref 保存：设备切换回调里读 ref 才能拿到最新选择，state 会有滞后
  const resolutionRef = useRef<VideoResolution>(VideoResolution.Auto);

  const refreshDeviceList = useCallback(() => {
    enumDeviceList('audio').then((list: MediaDeviceInfo[]) => {
      if (!mountedRef.current) {
        return;
      }
      const arr: OptionType[] = list.map((info: MediaDeviceInfo) => ({ value: info.deviceId, label: info.label }));
      setAudioDeviceList(arr);
    });
    enumDeviceList('video').then((list: MediaDeviceInfo[]) => {
      if (!mountedRef.current) {
        return;
      }
      const arr: OptionType[] = list.map((info: MediaDeviceInfo) => ({ value: info.deviceId, label: info.label }));
      setVideoDeviceList(arr);
    });
  }, []);

  useEffect(() => {
    refreshDeviceList();
    // 热插拔后重新枚举，让新插入的麦克风/摄像头即时出现在列表里
    return watchDeviceChange(refreshDeviceList);
  }, [refreshDeviceList]);

  /** 从流中移除并停止某条轨；轨可能已不在流里，用 try 兜底 */
  const stopTrack = useCallback((track: MediaStreamTrack | null, stream: MediaStream | null) => {
    if (!track) {
      return;
    }
    if (stream) {
      try { stream.removeTrack(track); } catch (_) { /* 已不在流中 */ }
    }
    try { track.stop(); } catch (_) { /* 已停止 */ }
  }, []);

  const releaseDevice = useCallback(() => {
    audioRequestIdRef.current += 1;
    videoRequestIdRef.current += 1;
    const stream = streamRef.current;
    stopTrack(audioTrackRef.current, stream);
    stopTrack(videoTrackRef.current, stream);
    audioTrackRef.current = null;
    videoTrackRef.current = null;
    streamRef.current = null;
    const videoElement: HTMLVideoElement = videoRef.current as unknown as HTMLVideoElement;
    if (videoElement) {
      videoElement.srcObject = null;
    }
  }, [stopTrack]);

  /** 从当前视频轨读取真实宽高刷新角标；auto 档也用它显示摄像头默认分辨率 */
  const refreshResolutionTag = useCallback(() => {
    const track = videoTrackRef.current;
    if (!track || typeof (track as MediaStreamTrack & { getSettings?: () => MediaTrackSettings }).getSettings !== 'function') {
      return;
    }
    const settings: MediaTrackSettings = (track as MediaStreamTrack & { getSettings: () => MediaTrackSettings }).getSettings();
    setResolutionTag(formatResolutionTag(settings));
  }, []);

  /**
   * 对现有 videoTrack 应用分辨率，不重建流、不重赋 srcObject，预览不黑屏。
   * 失败时保留实际分辨率与角标，仅提示用户所选档位未生效。
   */
  const applyResolution = useCallback((resolution: VideoResolution) => {
    const track = videoTrackRef.current;
    if (!track || typeof track.applyConstraints !== 'function') {
      return;
    }
    if (resolution === VideoResolution.Auto) {
      // auto 不施加宽高约束，角标显示摄像头实际给出的分辨率
      refreshResolutionTag();
      return;
    }
    track.applyConstraints(resolutionConstraints(resolution))
      .then(() => {
        if (mountedRef.current) {
          refreshResolutionTag();
        }
      })
      .catch((err: unknown) => {
        console.error('分辨率切换失败:', err);
        if (mountedRef.current) {
          setErrorMessage('摄像头不支持该分辨率，已保持原设置');
        }
      });
  }, [refreshResolutionTag]);

  // 摄像头常开：挂载时用默认设备申请一次流，之后 srcObject 不再改动。
  // 初始流只受 mountedRef 保护（不受切换请求序号影响），保证一定会建立。
  useEffect(() => {
    mountedRef.current = true;
    navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      .then((mediaStream: MediaStream) => {
        if (!mountedRef.current) {
          mediaStream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
          return;
        }
        streamRef.current = mediaStream;
        videoTrackRef.current = mediaStream.getVideoTracks()[0] || null;
        audioTrackRef.current = mediaStream.getAudioTracks()[0] || null;
        const videoElement: HTMLVideoElement = videoRef.current as unknown as HTMLVideoElement;
        if (videoElement) {
          videoElement.srcObject = mediaStream;
          videoElement.play().catch(() => {});
        }
        refreshResolutionTag();
      })
      .catch((err) => {
        if (!mountedRef.current) {
          return;
        }
        console.error('摄像头预览获取失败:', err);
        setErrorMessage('预览开启失败：' + describeMediaError(err));
      });
    return () => {
      mountedRef.current = false;
      audioRequestIdRef.current += 1;
      videoRequestIdRef.current += 1;
      const stream = streamRef.current;
      if (stream) {
        stream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
      }
      streamRef.current = null;
      audioTrackRef.current = null;
      videoTrackRef.current = null;
    };
  }, [refreshResolutionTag]);

  /**
   * 只替换音频轨：新轨加入原有的那条流，视频轨与 srcObject 全程不动，画面不中断。
   * enabled=false 时仅移除旧音频轨（关麦克风）。
   */
  const replaceAudioTrack = useCallback((deviceId: string, enabled: boolean) => {
    const requestId: number = ++audioRequestIdRef.current;
    const stream = streamRef.current;

    if (!enabled || !stream) {
      stopTrack(audioTrackRef.current, stream);
      audioTrackRef.current = null;
      return;
    }

    const constraints: MediaStreamConstraints = {
      audio: deviceId ? { deviceId: { exact: deviceId } } : true,
    };
    navigator.mediaDevices.getUserMedia(constraints)
      .then((newStream: MediaStream) => {
        const newTrack: MediaStreamTrack | null = newStream.getAudioTracks()[0] || null;
        if (!mountedRef.current || requestId !== audioRequestIdRef.current) {
          // 过期请求或已卸载：丢弃这一路新轨，避免串设备
          newStream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
          return;
        }
        // 旧音频轨从同一条流里移除并停止，再加入新轨；视频轨不受影响
        stopTrack(audioTrackRef.current, streamRef.current);
        const target = streamRef.current;
        if (newTrack && target) {
          target.addTrack(newTrack);
          audioTrackRef.current = newTrack;
        } else {
          audioTrackRef.current = null;
        }
        // newTrack 已移交到目标流，newStream 里若还有其它轨则停掉
        newStream.getTracks().forEach((track: MediaStreamTrack) => {
          if (track !== newTrack) {
            track.stop();
          }
        });
        setErrorMessage('');
      })
      .catch((err) => {
        if (!mountedRef.current || requestId !== audioRequestIdRef.current) {
          return;
        }
        console.error('麦克风切换失败:', err);
        setErrorMessage('麦克风切换失败：' + describeMediaError(err));
      });
  }, [stopTrack]);

  /** 只替换视频轨：srcObject 仍是同一条流，仅增删轨，避免整条流重建 */
  const replaceVideoTrack = useCallback((deviceId: string) => {
    const requestId: number = ++videoRequestIdRef.current;
    const constraints: MediaStreamConstraints = {
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        ...resolutionConstraints(resolutionRef.current),
      },
    };
    navigator.mediaDevices.getUserMedia(constraints)
      .then((newStream: MediaStream) => {
        const newTrack: MediaStreamTrack | null = newStream.getVideoTracks()[0] || null;
        if (!mountedRef.current || requestId !== videoRequestIdRef.current) {
          newStream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
          return;
        }
        stopTrack(videoTrackRef.current, streamRef.current);
        const target = streamRef.current;
        if (newTrack && target) {
          target.addTrack(newTrack);
          videoTrackRef.current = newTrack;
        } else {
          videoTrackRef.current = null;
        }
        newStream.getTracks().forEach((track: MediaStreamTrack) => {
          if (track !== newTrack) {
            track.stop();
          }
        });
        // 新设备沿用当前档位：新轨已按 resolutionConstraints 申请，这里只同步角标真实宽高
        const settingsTrack = videoTrackRef.current as (MediaStreamTrack & { getSettings?: () => MediaTrackSettings }) | null;
        if (settingsTrack && typeof settingsTrack.getSettings === 'function') {
          setResolutionTag(formatResolutionTag(settingsTrack.getSettings()));
        }
        setErrorMessage('');
      })
      .catch((err) => {
        if (!mountedRef.current || requestId !== videoRequestIdRef.current) {
          return;
        }
        console.error('摄像头切换失败:', err);
        setErrorMessage('摄像头切换失败：' + describeMediaError(err));
      });
  }, [stopTrack]);

  const onAudioDeviceSelectChange = (value: string) => {
    setAudioDeviceId(value);
    replaceAudioTrack(value, recordAudio);
  }

  const onVideoDeviceSelectChange = (value: string) => {
    setVideoDeviceId(value);
    replaceVideoTrack(value);
  }

  const onResolutionSelectChange = (value: VideoResolution) => {
    resolutionRef.current = value;
    setVideoResolution(value);
    applyResolution(value);
  }

  const onAudioSwitchChange = (checked: boolean) => {
    setRecordAudio(checked);
    // 开/关麦克风只增删音频轨，视频轨与 srcObject 都不动，画面不黑
    replaceAudioTrack(audioDeviceId, checked);
  }

  const onStartRecordClick = () => {
    releaseDevice();
    setErrorMessage('');
    sendExtensionMessage(Cmd.RequestMedia, { type: MediaType.Camera, audioEnabled: recordAudio, audio: audioDeviceId, video: videoDeviceId, videoFormat, videoResolution })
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
    if (type !== MediaType.Camera) {
      releaseDevice();
      props.onMediaTypeSelect(type);
    }
  }

  return (
    <div style={{ width: "471px", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", borderBottom: "1px solid var(--line)" }}>
        <MediaTypeTabComponent onSelectChange={onSelectChange} mediaType={MediaType.Camera} />
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <VersionLabel />
          <LoginComponent />
        </div>
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <div className="ui-panel" style={{ padding: "16px" }}>
          <label className="ui-field-label">麦克风</label>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Select
              className="ui-select-wrap"
              style={{ flex: 1 }}
              options={audioDeviceList}
              value={audioDeviceId}
              onChange={onAudioDeviceSelectChange}
              disabled={!recordAudio}
            />
            <Switch checkedChildren={null} unCheckedChildren={null} value={recordAudio} onChange={onAudioSwitchChange} />
          </div>
          <label className="ui-field-label" style={{ marginTop: "14px" }}>摄像头（始终预览）</label>
          <Select
            className="ui-select-wrap"
            style={{ width: "100%" }}
            options={videoDeviceList}
            value={videoDeviceId}
            onChange={onVideoDeviceSelectChange}
          />
          <div style={{ display: "flex", gap: "10px", marginTop: "14px" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <label className="ui-field-label">分辨率</label>
              <Select
                className="ui-select-wrap"
                style={{ width: "100%" }}
                options={RESOLUTION_OPTIONS}
                value={videoResolution}
                onChange={onResolutionSelectChange}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <label className="ui-field-label">格式</label>
              <Select
                className="ui-select-wrap"
                style={{ width: "100%" }}
                options={VIDEO_FORMAT_OPTIONS}
                value={videoFormat}
                onChange={(value: VideoFormat) => setVideoFormat(value)}
              />
            </div>
          </div>
          <div style={{ marginTop: "16px", width: "100%", aspectRatio: "16 / 9", background: "#0B1120", borderRadius: "12px", position: "relative", overflow: "hidden" }}>
            <video ref={videoRef} style={{ width: "100%", height: "100%", display: "block", objectFit: "cover", backgroundColor: "#000000" }} />
            <div style={{ position: "absolute", top: "12px", left: "12px", display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "#fff", background: "rgba(239,68,68,.9)", padding: "4px 8px", borderRadius: "6px" }}>
              <span className="ui-pulse" style={{ width: "6px", height: "6px", background: "#fff" }} />
              预览中
            </div>
            {resolutionTag ? (
              <div style={{ position: "absolute", top: "12px", right: "12px", fontSize: "11px", color: "#fff", background: "rgba(15,23,42,.72)", border: "1px solid rgba(255,255,255,.18)", padding: "4px 8px", borderRadius: "6px", fontVariantNumeric: "tabular-nums" }}>
                {resolutionTag}
              </div>
            ) : null}
          </div>
        </div>
        <Button className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: "18px" }} onClick={onStartRecordClick}>开始录制</Button>
        <MediaErrorTip message={errorMessage} />
      </div>
    </div>
  );
};
