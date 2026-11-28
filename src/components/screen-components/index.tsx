
import { Button, Switch } from "antd";
import React, { useEffect, useState } from "react";
import { MediaTypeTabComponent } from "../media-type-tab-component";
import { Cmd, MediaType, Message, REGION_LAST_KEY, RegionRect, RegionSnapshot } from "../../interface";
import { LoginComponent } from "../login-component";
import { sendExtensionMessage } from "../../utils";
import { MediaErrorTip } from "../media-error-tip";
import { isSupportRegionShare } from "../../utils/device";

export interface ScreenComponentProps {
  onMediaTypeSelect: (type: MediaType) => void;
}

/** popup 展示「已选区域」卡片用的缓存结构 */
interface RegionLast {
  snapshot: string;
  rect: RegionRect;
}

/** 虚线框选图标，与 design/index.html 的 .ic-line 风格一致 */
const RegionIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="2" strokeDasharray="3.5 2.5" />
    <path d="M8 5V3.4M16 5V3.4M8 19v1.6M16 19v1.6" />
  </svg>
);

export const ScreenComponent: React.FC<ScreenComponentProps> = (props: ScreenComponentProps) => {
  const [errorMessage, setErrorMessage] = useState('');
  const [regionEnabled, setRegionEnabled] = useState(false);
  const [regionLast, setRegionLast] = useState<RegionLast | null>(null);
  const [regionHint, setRegionHint] = useState('');
  const supportRegion = isSupportRegionShare();

  useEffect(() => {
    if (!supportRegion) {
      return;
    }
    try {
      chrome.storage.session.get(REGION_LAST_KEY, (result) => {
        const last = result ? result[REGION_LAST_KEY] as RegionLast | undefined : undefined;
        if (last && last.snapshot && last.rect) {
          setRegionLast(last);
        }
      });
    } catch (e) {
      // 非扩展环境（本地预览）不读取缓存
    }
  }, [supportRegion]);

  const onStartRecordClick = () => {
    setErrorMessage('');
    // 屏幕共享被用户取消时 offscreen 会回传错误，此时保留 popup 并提示
    sendExtensionMessage(Cmd.RequestMedia, {
      type: MediaType.Screen,
      audioEnabled: true,
      regionEnabled: supportRegion && regionEnabled,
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

  const onReSelect = () => {
    try {
      chrome.storage.session.remove(REGION_LAST_KEY);
    } catch (e) {
      // 忽略
    }
    setRegionLast(null);
    setRegionHint('下次开始录制时会重新打开框选页');
  }

  // 解析上次选区快照，失败时退回空缩略图，不影响主流程
  let snapshot: RegionSnapshot | null = null;
  if (regionLast) {
    try {
      snapshot = JSON.parse(regionLast.snapshot) as RegionSnapshot;
    } catch (e) {
      snapshot = null;
    }
  }
  const rect: RegionRect | null = regionLast ? regionLast.rect : null;
  const pixelSize = snapshot && rect
    ? `${Math.max(2, Math.round(rect.w * snapshot.width))} × ${Math.max(2, Math.round(rect.h * snapshot.height))}`
    : '';

  const hintText = regionEnabled
    ? <>点击「开始录制」后，先在浏览器选择框中选「此标签页」，再在新页面框选要录制的区域。<br />音频请在弹出的选择框中勾选「分享标签页音频」。</>
    : <>点击「开始录制」后，浏览器会弹出选择框，可录制整个屏幕、某个窗口或标签页。<br />是否录制系统声音，请在弹出的选择框中勾选「分享音频」。</>;

  return (
    <div style={{ width: "471px", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", borderBottom: "1px solid var(--line)" }}>
        <MediaTypeTabComponent onSelectChange={onSelectChange} mediaType={MediaType.Screen} />
        <LoginComponent />
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <div className="ui-hint-box">{hintText}</div>

        {supportRegion ? (
          <>
            <div className="region-feat-row">
              <span className="region-feat-icon"><RegionIcon /></span>
              <span className="region-feat-text">
                <span className="region-feat-title">
                  区域共享
                  <span className="region-badge on">Chrome 104+</span>
                </span>
                <span className="region-feat-desc">只录制当前标签页中框选的区域</span>
              </span>
              <Switch checked={regionEnabled} onChange={(checked: boolean) => {
                setRegionEnabled(checked);
                setRegionHint('');
              }} />
            </div>

            {regionEnabled && (
              <div className="region-card">
                <div className="region-card-head">
                  <b>{snapshot ? '已选区域' : '区域共享'}</b>
                  <span className="region-card-size">{pixelSize || '尚未框选'}</span>
                </div>
                <div className="region-thumb">
                  {snapshot ? (
                    <img src={snapshot.dataUrl} alt="上次框选区域" />
                  ) : null}
                  <span className="region-thumb-label">{snapshot ? '当前标签页画面' : '开始录制后框选'}</span>
                  <span className="region-thumb-sel" style={{
                    left: `${(rect ? rect.x : 0.1) * 100}%`,
                    top: `${(rect ? rect.y : 0.1) * 100}%`,
                    width: `${(rect ? rect.w : 0.8) * 100}%`,
                    height: `${(rect ? rect.h : 0.8) * 100}%`,
                  }} />
                </div>
                <div className="region-card-foot">
                  <span>{snapshot ? '下次录制仍会重新打开框选页确认' : '开始录制后在新页面拖框选择区域'}</span>
                  <button className="region-link" onClick={onReSelect}>重新框选</button>
                </div>
                {regionHint ? <div className="region-hint">{regionHint}</div> : null}
              </div>
            )}
          </>
        ) : (
          <div className="region-unsupported">
            <span className="region-badge off">区域共享不可用（需 Chrome 104+）</span>
          </div>
        )}

        <Button className="ui-btn ui-btn-primary" style={{ width: "100%", marginTop: "18px" }} onClick={onStartRecordClick}>开始录制</Button>
        <MediaErrorTip message={errorMessage} />
      </div>
    </div>
  );
};
