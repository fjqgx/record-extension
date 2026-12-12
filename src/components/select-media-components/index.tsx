import { Button, Flex } from "antd";
import React, { useEffect, useRef, useState } from "react";
import { MediaType, RequestPermissionType } from "../../interface";
import { requestDevicePermission } from "../../utils/device";
import { createPlaybackTab, createRequestPermissionTab } from "../../utils/tabs";
import { LoginComponent } from "../login-component";
import { RecordItemComponent } from "../record-item-component";
import { MicIcon, CameraIcon, ScreenIcon } from "../icons";
import { VersionLabel } from "../version-label";

export interface SelectMediaComponentsProps {
  onSelect: (mediaType: MediaType) => void;
}

export const SelectMediaComponents: React.FC<SelectMediaComponentsProps> = (props: SelectMediaComponentsProps) => {
  const [checking, setChecking] = useState(false);
  const requestId = useRef(0);
  const [selectType, setSelectType] = useState<MediaType>(MediaType.None);

  const onMicClick = () => {
    if (!checking) setSelectType(MediaType.Audio);
  };

  const onCameraClick = () => {
    if (!checking) setSelectType(MediaType.Camera);
  };

  const onScreenClick = () => {
    if (!checking) setSelectType(MediaType.Screen);
  };

  useEffect(() => () => { requestId.current++; }, []);

  const onHistoryClick = () => {
    createPlaybackTab();
  };

  const onSelectClick = async () => {
    if (selectType === MediaType.None || checking) return;
    if (selectType === MediaType.Screen) {
      props.onSelect(selectType);
      return;
    }
    const id = ++requestId.current;
    setChecking(true);
    try {
      const permission = await requestDevicePermission();
      if (requestId.current !== id) return;
      const camera = selectType === MediaType.Camera;
      if (permission.audio && (!camera || permission.video)) {
        props.onSelect(selectType);
      } else {
        createRequestPermissionTab(camera ? RequestPermissionType.All : RequestPermissionType.Audio);
        window.close();
      }
    } finally {
      if (requestId.current === id) setChecking(false);
    }
  };

  return (
    <div style={{ width: "471px", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 600 }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--primary)" }} />
          屏幕录制
          <VersionLabel />
        </div>
        <LoginComponent />
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <Flex justify="space-around" align="center" gap={"middle"}>
          <RecordItemComponent checked={selectType === MediaType.Audio} icon={<MicIcon />} label="麦克风" onClick={onMicClick} />
          <RecordItemComponent checked={selectType === MediaType.Camera} icon={<CameraIcon />} label="摄像头" onClick={onCameraClick} />
          <RecordItemComponent checked={selectType === MediaType.Screen} icon={<ScreenIcon />} label="共享屏幕" onClick={onScreenClick} />
        </Flex>
        <Flex style={{ marginTop: "22px" }}>
          <Button className="ui-btn ui-btn-ghost" style={{ flex: 1 }} onClick={onHistoryClick}>查看历史</Button>
          <Button className="ui-btn ui-btn-primary" style={{ flex: 1, marginLeft: "12px" }} loading={checking} onClick={onSelectClick}>确认选择</Button>
        </Flex>
      </div>
    </div>
  );
};
