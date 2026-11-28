
import { Button, Select, Switch } from "antd";
import React, { useEffect, useRef, useState } from "react";
import { enumDeviceList } from "../../utils/device";
import { LoginComponent } from "../login-component";
import { MediaTypeTabComponent } from "../media-type-tab-component";
import { Cmd, MediaType, Message } from "../../interface";
import { sendExtensionMessage } from "../../utils";
import { MediaErrorTip } from "../media-error-tip";

type OptionType = {value: string, label: string};

interface VideoComponentProps {
  onMediaTypeSelect: (type: MediaType) => void;
}

export const VideoComponent: React.FC<VideoComponentProps> = (props: VideoComponentProps) => {
  const [audioDeviceList, setAudioDeviceList] = useState<OptionType[]>([]);
  const [videoDeviceList, setVideoDeviceList] = useState<OptionType[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState('');
  const [videoDeviceId, setVideoDeviceId] = useState('');
  const [audioSwitchEnabled, setAudioSwitchEnabled] = useState(true);
  const [recordAudio, setRecordAudio] = useState(true);
  const [openPreview, setOpenPreview] = useState(false);
  const [audioDeviceSelectEnabled, setAudioDeviceSelectEnabled] = useState(true);
  const [videoDeviceSelectEnabled, setVideoDeviceSelectEnabled] = useState(true);

  const [currentMediaStream, setCurrentMediaStream] = useState<MediaStream | undefined>(undefined);
  const [errorMessage, setErrorMessage] = useState('');

  const videoRef = useRef(null);

  useEffect(() => {
    enumDeviceList('audio').then((list: MediaDeviceInfo[]) => {
      const arr: OptionType[] = [];
      list.forEach((info: MediaDeviceInfo) => {
        arr.push({ value: info.deviceId, label: info.label });
      })
      setAudioDeviceList(arr);
    });
    enumDeviceList('video').then((list: MediaDeviceInfo[]) => {
      const arr: OptionType[] = [];
      list.forEach((info: MediaDeviceInfo) => {
        arr.push({ value: info.deviceId, label: info.label });
      })
      setVideoDeviceList(arr);
    })
  }, []);

  useEffect(() => {
    if (openPreview) {
      setAudioSwitchEnabled(false);
      setAudioDeviceSelectEnabled(false);
      setVideoDeviceSelectEnabled(false);
      requestDeviceAndPlay();
    } else {
      releaseDevice();
      setAudioSwitchEnabled(true);
      setVideoDeviceSelectEnabled(true);
      if (recordAudio) {
        setAudioDeviceSelectEnabled(true);
      } else {
        setAudioDeviceSelectEnabled(false);
      }

    }
  }, [openPreview]);

  const onAudioDeviceSelectChange = (value: string) => {
    setAudioDeviceId(value);
  }

  const onVideoDeviceSelectChange = (value: string) => {
    setVideoDeviceId(value);
  }

  const onAudioSwitchChange = (checked: boolean) => {
    setRecordAudio(checked);
    setAudioDeviceSelectEnabled(checked);
  }

  const onVideoSwitchChange = (checked: boolean) => {
    setOpenPreview(checked);
  }

  const requestDeviceAndPlay = () => {
    const constraints: MediaStreamConstraints = {};
    // 预览只用于看画面：关闭「录制声音」时不请求麦克风，避免无谓占用设备
    if (recordAudio) {
      if (audioDeviceId === '') {
        constraints.audio = true;
      } else {
        constraints.audio = { deviceId: { exact: audioDeviceId } }
      }
    }
    if (videoDeviceId === '') {
      constraints.video = true;
    } else {
      constraints.video = { deviceId: { exact: videoDeviceId } };
    }
    navigator.mediaDevices.getUserMedia(constraints)
      .then((mediaStream: MediaStream) => {
        setCurrentMediaStream(mediaStream)
        const videoElement: HTMLVideoElement = videoRef.current as unknown as  HTMLVideoElement;
        if (videoElement) {
          videoElement.srcObject = mediaStream;
          videoElement.play();
        }
      })
      .catch((err) => {
        console.error('摄像头权限获取失败:', err);
        // 权限被拒或弹窗关闭时，回退预览开关
        setOpenPreview(false);
      });
  }

  const releaseDevice = () => {
    if (currentMediaStream) {
      currentMediaStream.getTracks().forEach((track: MediaStreamTrack) => {
        track.stop();
      })
      setCurrentMediaStream(undefined);
    }
  }

  const onStartRecordClick = () => {
    releaseDevice();
    setErrorMessage('');
    // 使用 recordAudio（用户意图），而非 audioSwitchEnabled（UI 控件是否可交互）
    // 开启预览后 audioSwitchEnabled 会被设为 false，但用户的录制意图 recordAudio 不变
    sendExtensionMessage(Cmd.RequestMedia, { type: MediaType.Camera, audioEnabled: recordAudio, audio: audioDeviceId, video: videoDeviceId })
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
        <LoginComponent />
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
              disabled={!audioDeviceSelectEnabled}
            />
            <Switch checkedChildren={null} unCheckedChildren={null} value={recordAudio} disabled={!audioSwitchEnabled} onChange={onAudioSwitchChange} />
          </div>
          <label className="ui-field-label" style={{ marginTop: "14px" }}>摄像头</label>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Select
              className="ui-select-wrap"
              style={{ flex: 1 }}
              options={videoDeviceList}
              value={videoDeviceId}
              onChange={onVideoDeviceSelectChange}
              disabled={!videoDeviceSelectEnabled}
            />
            <Switch checkedChildren={null} unCheckedChildren={null} value={openPreview} onChange={onVideoSwitchChange} />
          </div>
          {openPreview ? (
            <div style={{ marginTop: "16px", background: "#0B1120", borderRadius: "12px", height: "272px", display: "grid", placeItems: "center", position: "relative", overflow: "hidden" }}>
              <video ref={videoRef} style={{ width: "320px", height: "240px", backgroundColor: "#000000" }} />
              <div style={{ position: "absolute", top: "12px", left: "12px", display: "flex", alignItems: "center", gap: "6px", fontSize: "11px", color: "#fff", background: "rgba(239,68,68,.9)", padding: "4px 8px", borderRadius: "6px" }}>
                <span className="ui-pulse" style={{ width: "6px", height: "6px", background: "#fff" }} />
                预览中
              </div>
            </div>
          ) : null}
        </div>
        <Button className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: "18px" }} onClick={onStartRecordClick}>开始录制</Button>
        <MediaErrorTip message={errorMessage} />
      </div>
    </div>
  );
};
