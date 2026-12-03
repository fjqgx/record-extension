
import { Button } from "antd";
import React, { useEffect, useRef, useState } from "react";
import { Cmd, Message } from "../../interface";
import { formatTime } from "../../utils/time";
import { sendExtensionMessage } from "../../utils";
import { SpectrumCapsule } from "../spectrum-capsule";
import { VersionLabel } from "../version-label";

interface StopRecordComponentProps {
  recordTime: number
}

/** 频谱帧超过这个时长没收到就隐藏胶囊（非音频录制不会发帧） */
const SPECTRUM_STALE_MS: number = 2000;
const SPECTRUM_BAR_COUNT: number = 22;

export const StopRecordComponent: React.FC<StopRecordComponentProps> = (props: StopRecordComponentProps) => {
  const [currentRecordTime, setCurrentRecordTime] = useState(0);
  const timerRef = useRef<number | null>(null);
  // 录制起始的绝对时间戳，用「当前时间 - 起始时间」计算时长，避免每秒累加造成漂移
  const startAtRef = useRef<number>(0);

  // 频谱帧只存 ref，30fps 更新不触发 React 重渲染
  const levelsRef = useRef<number[]>(new Array(SPECTRUM_BAR_COUNT).fill(0));
  const lastFrameAtRef = useRef<number>(0);
  const [spectrumVisible, setSpectrumVisible] = useState(false);
  const spectrumVisibleRef = useRef<boolean>(false);

  const onStopClick = () => {
    sendExtensionMessage(Cmd.StopRecord);
  }

  const startTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
    }

    timerRef.current = window.setInterval(() => {
      // 基于时间差计算，定时器被节流或延迟也不会累积误差
      setCurrentRecordTime(Date.now() - startAtRef.current);
    }, 1000);
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect (() => {
    if (props.recordTime > 0) {
      // props.recordTime 是后台报告的已录制时长，反推出起始时刻作为计时基准
      startAtRef.current = Date.now() - props.recordTime;
      setCurrentRecordTime(props.recordTime);
      startTimer();
    }
  }, [props.recordTime]);

  useEffect(() => {
    // 接收 offscreen 广播的频谱帧；offscreen 在 popup 未打开时广播会静默失败
    const onMessage = (message: Message) => {
      if (message.cmd === Cmd.SpectrumFrame && message.levels && message.levels.length > 0) {
        levelsRef.current = message.levels;
        lastFrameAtRef.current = Date.now();
        if (!spectrumVisibleRef.current) {
          spectrumVisibleRef.current = true;
          setSpectrumVisible(true);
        }
      }
    };
    chrome.runtime.onMessage.addListener(onMessage);
    // 定时检查是否还能收到帧，收不到就隐藏（说明不是音频录制或录制已停止）
    const checkId: number = window.setInterval(() => {
      if (spectrumVisibleRef.current && Date.now() - lastFrameAtRef.current > SPECTRUM_STALE_MS) {
        spectrumVisibleRef.current = false;
        setSpectrumVisible(false);
      }
    }, 500);
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      clearInterval(checkId);
    };
  }, []);

  useEffect(() => {
    const handleBeforeUnload = () => {
      stopTimer();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      stopTimer();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  return (
    <div style={{ width: "471px", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 600 }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--danger)" }} />
          正在录制
          <VersionLabel />
        </div>
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <div className="ui-panel spectrum-panel" style={{ padding: "26px 20px", textAlign: "center" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", color: "var(--danger)", fontSize: "13px", fontWeight: 500 }}>
            <span className="ui-pulse" />
            录制进行中
          </div>
          {spectrumVisible ? (
            <SpectrumCapsule levelsRef={levelsRef} recordTime={currentRecordTime} />
          ) : (
            <div className="ui-timer" style={{ fontSize: "46px", fontWeight: 600, margin: "10px 0 2px", color: "var(--ink)" }}>
              {formatTime(currentRecordTime)}
            </div>
          )}
          <div style={{ fontSize: "12px", color: "var(--ink-3)" }}>再次点击扩展图标可查看状态</div>
        </div>
        <Button className="ui-btn ui-btn-danger" style={{ width: "100%", marginTop: "20px" }} onClick={onStopClick}>停止录制</Button>
      </div>
    </div>
  );
};
