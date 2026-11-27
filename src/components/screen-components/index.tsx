
import { Button } from "antd";
import React, { useState } from "react";
import { MediaTypeTabComponent } from "../media-type-tab-component";
import { Cmd, MediaType, Message } from "../../interface";
import { LoginComponent } from "../login-component";
import { sendExtensionMessage } from "../../utils";
import { MediaErrorTip } from "../media-error-tip";

export interface ScreenComponentProps {
  onMediaTypeSelect: (type: MediaType) => void;
}

export const ScreenComponent: React.FC<ScreenComponentProps> = (props: ScreenComponentProps) => {
  const [errorMessage, setErrorMessage] = useState('');

  const onStartRecordClick = () => {
    setErrorMessage('');
    // 屏幕共享被用户取消时 offscreen 会回传错误，此时保留 popup 并提示
    sendExtensionMessage(Cmd.RequestMedia, { type: MediaType.Screen, audioEnabled: true })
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
        <div style={{ fontSize: "12px", color: "var(--ink-3)", lineHeight: 1.6, background: "var(--panel)", border: "1px dashed var(--line)", borderRadius: "10px", padding: "12px 14px" }}>
          点击「开始录制」后，浏览器会弹出选择框，可录制整个屏幕、某个窗口或标签页。<br />
          是否录制系统声音，请在弹出的选择框中勾选「分享音频」。
        </div>
        <Button className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: "18px" }} onClick={onStartRecordClick}>开始录制</Button>
        <MediaErrorTip message={errorMessage} />
      </div>
    </div>
  );
};
