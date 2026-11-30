
import { Button, Select } from "antd";
import React, { useState } from "react";
import { MediaTypeTabComponent } from "../media-type-tab-component";
import { Cmd, MediaType, Message, VideoFormat } from "../../interface";
import { LoginComponent } from "../login-component";
import { sendExtensionMessage } from "../../utils";
import { MediaErrorTip } from "../media-error-tip";
import { VideoRecorder } from "../../utils/video-recorder";

type OptionType = { value: string, label: string };

/** 视频格式选项：与摄像头页共用同一套能力探测 */
const VIDEO_FORMAT_OPTIONS: OptionType[] = [
  ...(VideoRecorder.supports(VideoFormat.MP4) ? [{ value: VideoFormat.MP4, label: 'MP4 · H.264' }] : []),
  ...(VideoRecorder.supports(VideoFormat.WebM) ? [{ value: VideoFormat.WebM, label: 'WebM · VP9' }] : []),
];

export interface ScreenComponentProps {
  onMediaTypeSelect: (type: MediaType) => void;
}

export const ScreenComponent: React.FC<ScreenComponentProps> = (props: ScreenComponentProps) => {
  const [errorMessage, setErrorMessage] = useState('');
  const [videoFormat, setVideoFormat] = useState<VideoFormat>(VIDEO_FORMAT_OPTIONS[0]?.value as VideoFormat ?? VideoFormat.WebM);

  const onStartRecordClick = () => {
    setErrorMessage('');
    // 屏幕共享被用户取消时 offscreen 会回传错误，此时保留 popup 并提示
    sendExtensionMessage(Cmd.RequestMedia, {
      type: MediaType.Screen,
      audioEnabled: true,
      videoFormat,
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
    if (type !== MediaType.Screen) {
      props.onMediaTypeSelect(type);
    }
  }

  return (
    <div style={{ width: "471px", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", borderBottom: "1px solid var(--line)" }}>
        <MediaTypeTabComponent onSelectChange={onSelectChange} mediaType={MediaType.Screen} />
        <LoginComponent />
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <div className="ui-hint-box">
          点击「开始录制」后，浏览器会弹出选择框，可录制整个屏幕、某个窗口或标签页。<br />
          是否录制系统声音，请在弹出的选择框中勾选「分享音频」。
        </div>

        <label className="ui-field-label" style={{ marginTop: "16px" }}>录制格式</label>
        <Select
          className="ui-select-wrap"
          style={{ width: "100%" }}
          options={VIDEO_FORMAT_OPTIONS}
          value={videoFormat}
          onChange={(value: VideoFormat) => setVideoFormat(value)}
        />

        <Button className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: "18px" }} onClick={onStartRecordClick}>开始录制</Button>
        <MediaErrorTip message={errorMessage} />
      </div>
    </div>
  );
};
