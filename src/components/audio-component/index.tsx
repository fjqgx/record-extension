import { Button, Select, Switch, Typography } from "antd";
import React, { useEffect, useState } from "react";
import { enumDeviceList } from "../../utils/device";
import { LoginComponent } from "../login-component";
import { MediaTypeTabComponent } from "../media-type-tab-component";
import { Cmd, MediaType } from "../../interface";
import { formatTime } from "../../utils/time";
import { sendExtensionMessage } from "../../utils";
import { WaveIcon } from "../icons";
import { MediaErrorTip } from "../media-error-tip";
import { Message } from "../../interface";

type OptionType = {value: string, label: string};

interface AudioComponentProps {
  onMediaTypeSelect: (type: MediaType) => void;
}

export const AudioComponent: React.FC<AudioComponentProps> = (props: AudioComponentProps) => {
  const [audioDeviceList, setAudioDeviceList] = useState<OptionType[]>([]);
  const [audioDeviceId, setAudioDeviceId] = useState('');
  const [openAudioPlayback, setOpenAudioPlayback] = useState(false);
  const [audioDeviceSelectEnabled, setAudioDeviceSelectEnabled] = useState(true);

  const [audioElement] = useState(document.createElement('audio'));
  const [playTime, setPlayTime] = useState('00:00');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    enumDeviceList('audio').then((list: MediaDeviceInfo[]) => {
      const arr: OptionType[] = [];
      list.forEach((info: MediaDeviceInfo) => {
        arr.push({ value: info.deviceId, label: info.label });
      })
      setAudioDeviceList(arr);
    });
  }, []);

  useEffect(() => {
    if (openAudioPlayback) {
      setAudioDeviceSelectEnabled(false);
      requestDeviceAndPlay();
    } else {
      setAudioDeviceSelectEnabled(true);
    }
  }, [openAudioPlayback]);

  useEffect(() => {
    audioElement.addEventListener('timeupdate', () => {
      setPlayTime(formatTime(audioElement.currentTime * 1000, false));
    })
  }, [audioElement])

  const onAudioDeviceSelectChange = (value: string) => {
    setAudioDeviceId(value);
  }

  const onSwitchChange = (checked: boolean) => {
    setOpenAudioPlayback(checked);
    if (!checked) {
      releaseDevice();
    }
  }

  const requestDeviceAndPlay = () => {
    const constraints: MediaStreamConstraints = audioDeviceId === '' ?  { audio: true } : { audio: { deviceId: audioDeviceId }};
    navigator.mediaDevices.getUserMedia(constraints).then((mediaStream: MediaStream) => {
      audioElement.srcObject = mediaStream;
      audioElement.play();
    })
    releaseDevice();
  }

  const releaseDevice = () => {
    if (audioElement.srcObject) {
      (audioElement.srcObject as MediaStream).getTracks().forEach((track: MediaStreamTrack) => {
        track.stop();
      })
      audioElement.srcObject = null;
      setPlayTime("00:00")
    }
  }

  const onStartRecordClick = () => {
    releaseDevice();
    setErrorMessage('');
    // 等 offscreen 回传结果：成功再关 popup，失败则留在页面显示原因
    sendExtensionMessage(Cmd.RequestMedia, { type: MediaType.Audio, audioEnabled: true, audio: audioDeviceId })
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
        <LoginComponent />
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <div className="ui-panel" style={{ padding: "16px" }}>
          <label className="ui-field-label">麦克风设备</label>
          <Select
            className="ui-select-wrap"
            style={{ width: "100%" }}
            options={audioDeviceList}
            value={audioDeviceId}
            onChange={onAudioDeviceSelectChange}
            disabled={!audioDeviceSelectEnabled}
          />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "16px", fontSize: "13px", color: "var(--ink-2)" }}>
            <span>播放耳返（实时监听）</span>
            <Switch checkedChildren={null} unCheckedChildren={null} value={openAudioPlayback} onChange={onSwitchChange} />
          </div>
          {openAudioPlayback ? (
            <div style={{ marginTop: "16px", background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "10px", padding: "14px", display: "flex", alignItems: "center", gap: "12px" }}>
              <WaveIcon size={20} style={{ color: "var(--primary)" }} />
              <div style={{ flex: 1, height: "6px", background: "var(--line)", borderRadius: "99px", overflow: "hidden" }}>
                <div style={{ width: "62%", height: "100%", background: "var(--primary)", borderRadius: "99px" }} />
              </div>
              <Typography.Text style={{ fontSize: "12px", color: "var(--ink-3)" }}>{playTime}</Typography.Text>
            </div>
          ) : null}
        </div>
        <Button className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: "18px" }} onClick={onStartRecordClick}>开始录制</Button>
        <MediaErrorTip message={errorMessage} />
      </div>
    </div>
  );
};
