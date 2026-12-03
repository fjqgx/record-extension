
import { Button, Select, Switch } from "antd";
import React, { useCallback, useEffect, useState } from "react";
import { MediaTypeTabComponent } from "../media-type-tab-component";
import { Cmd, MediaType, Message, VideoFormat, VideoResolution } from "../../interface";
import { LoginComponent } from "../login-component";
import { sendExtensionMessage } from "../../utils";
import { enumDeviceList, watchDeviceChange } from "../../utils/device";
import { MediaErrorTip } from "../media-error-tip";
import { VideoRecorder } from "../../utils/video-recorder";
import { VersionLabel } from "../version-label";

type OptionType = { value: string, label: string };

/** 视频格式选项：与摄像头页共用同一套能力探测 */
const VIDEO_FORMAT_OPTIONS: OptionType[] = [
  ...(VideoRecorder.supports(VideoFormat.MP4) ? [{ value: VideoFormat.MP4, label: 'MP4 · H.264' }] : []),
  ...(VideoRecorder.supports(VideoFormat.WebM) ? [{ value: VideoFormat.WebM, label: 'WebM · VP9' }] : []),
];

/** 屏幕分辨率上限：不放 480p（4:3 档位与屏幕常见 16:9 不符，档位名与结果对不上） */
const RESOLUTION_OPTIONS: OptionType[] = [
  { value: VideoResolution.Auto, label: '自动' },
  { value: VideoResolution.P1080, label: '1080p' },
  { value: VideoResolution.P720, label: '720p' },
];

export interface ScreenComponentProps {
  onMediaTypeSelect: (type: MediaType) => void;
}

export const ScreenComponent: React.FC<ScreenComponentProps> = (props: ScreenComponentProps) => {
  const [errorMessage, setErrorMessage] = useState('');
  const [videoFormat, setVideoFormat] = useState<VideoFormat>(VIDEO_FORMAT_OPTIONS[0]?.value as VideoFormat ?? VideoFormat.WebM);
  const [videoResolution, setVideoResolution] = useState<VideoResolution>(VideoResolution.Auto);
  const [micEnabled, setMicEnabled] = useState(false);
  const [audioDeviceList, setAudioDeviceList] = useState<OptionType[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState('');

  const refreshDeviceList = useCallback(() => {
    enumDeviceList('audio').then((list: MediaDeviceInfo[]) => {
      const arr: OptionType[] = list.map((info: MediaDeviceInfo) => ({ value: info.deviceId, label: info.label }));
      setAudioDeviceList(arr);
    });
  }, []);

  useEffect(() => {
    refreshDeviceList();
    return watchDeviceChange(refreshDeviceList);
  }, [refreshDeviceList]);

  const onStartRecordClick = () => {
    setErrorMessage('');
    // 屏幕共享被用户取消时 offscreen 会回传错误，此时保留 popup 并提示
    sendExtensionMessage(Cmd.RequestMedia, {
      type: MediaType.Screen,
      audioEnabled: true,
      videoFormat,
      videoResolution,
      micEnabled,
      micDeviceId: audioDeviceId || undefined,
    })
      .then((response: Message) => {
        // 致命错误或降级警告都保留 popup 让用户看到：录制此时已在后台启动，
        // 关闭 popup 不影响录制，但提示必须可见（如麦克风不可用）
        const tip: string | undefined = response?.message || response?.warning;
        if (tip) {
          setErrorMessage(tip);
          return;
        }
        window.close();
      })
      .catch(() => {
        setErrorMessage('请求录制失败，请重新打开扩展重试');
      });
  }

  const onSelectChange = (type: MediaType) => {
    if (type !== MediaType.Screen) {
      props.onMediaTypeSelect(type);
    }
  }

  const resolutionHint = videoResolution === VideoResolution.Auto
    ? '画质由你共享的内容决定，这里设置的是上限。共享小窗口时按原始尺寸录制，不会放大。'
    : `${videoResolution} 是上限，不是强制。共享 4K 屏幕会缩到 ${videoResolution}；共享的窗口只有 720p 则保持 720p。`;

  return (
    <div style={{ width: "471px", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", borderBottom: "1px solid var(--line)" }}>
        <MediaTypeTabComponent onSelectChange={onSelectChange} mediaType={MediaType.Screen} />
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <VersionLabel />
          <LoginComponent />
        </div>
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <div className="ui-hint-box">
          点击「开始录制」后，浏览器会弹出选择框，可录制整个屏幕、某个窗口或标签页。<br />
          是否录制系统声音，请在弹出的选择框中勾选「分享音频」。
        </div>

        <div style={{ display: "flex", gap: "10px", marginTop: "16px" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <label className="ui-field-label">分辨率上限</label>
            <Select
              className="ui-select-wrap"
              style={{ width: "100%" }}
              options={RESOLUTION_OPTIONS}
              value={videoResolution}
              onChange={(value: VideoResolution) => setVideoResolution(value)}
            />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <label className="ui-field-label">录制格式</label>
            <Select
              className="ui-select-wrap"
              style={{ width: "100%" }}
              options={VIDEO_FORMAT_OPTIONS}
              value={videoFormat}
              onChange={(value: VideoFormat) => setVideoFormat(value)}
            />
          </div>
        </div>

        <div style={{
          marginTop: "12px",
          display: "flex",
          gap: "9px",
          alignItems: "flex-start",
          borderRadius: "10px",
          padding: "10px 12px",
          fontSize: "12px",
          lineHeight: 1.65,
          background: videoResolution === VideoResolution.Auto ? "var(--panel)" : "rgba(217,119,6,.08)",
          border: `1px solid ${videoResolution === VideoResolution.Auto ? "var(--line)" : "rgba(217,119,6,.3)"}`,
          color: videoResolution === VideoResolution.Auto ? "var(--ink-3)" : "#92400E",
        }}>
          <span style={{
            flex: "0 0 auto",
            width: "16px",
            height: "16px",
            borderRadius: "50%",
            fontSize: "11px",
            display: "grid",
            placeItems: "center",
            marginTop: "1px",
            background: videoResolution === VideoResolution.Auto ? "var(--ink-3)" : "#D97706",
            color: "#fff",
          }}>{videoResolution === VideoResolution.Auto ? 'i' : '!'}</span>
          <span>{resolutionHint}</span>
        </div>

        <div style={{ marginTop: "16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "13px", color: "var(--ink)" }}>同时录制麦克风</span>
          <Switch checked={micEnabled} onChange={(checked: boolean) => setMicEnabled(checked)} />
        </div>
        {micEnabled && (
          <>
            <Select
              className="ui-select-wrap"
              style={{ width: "100%", marginTop: "10px" }}
              options={audioDeviceList}
              value={audioDeviceId || undefined}
              placeholder="默认麦克风"
              onChange={(value: string) => setAudioDeviceId(value)}
            />
            <div style={{ marginTop: "8px", fontSize: "11px", color: "var(--ink-3)", lineHeight: 1.6 }}>
              若同时录制系统声音，建议佩戴耳机，避免麦克风重复拾取扬声器声音。
            </div>
          </>
        )}

        <Button className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: "18px" }} onClick={onStartRecordClick}>开始录制</Button>
        <MediaErrorTip message={errorMessage} />
      </div>
    </div>
  );
};
