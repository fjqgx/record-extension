
import { Button } from "antd";
import React, { useEffect, useRef, useState } from "react";
import { Cmd } from "../../interface";
import { formatTime } from "../../utils/time";
import { sendExtensionMessage } from "../../utils";

interface StopRecordComponentProps {
  recordTime: number
}

export const StopRecordComponent: React.FC<StopRecordComponentProps> = (props: StopRecordComponentProps) => {
  const [currentRecordTime, setCurrentRecordTime] = useState(0);
  const timerRef = useRef<number | null>(null);
  // 录制起始的绝对时间戳，用「当前时间 - 起始时间」计算时长，避免每秒累加造成漂移
  const startAtRef = useRef<number>(0);

  const onStopClick = () => {
    sendExtensionMessage(Cmd.StopRecord);
  }

  const startTimer = () => {
    // 在启动新定时器前，先清除可能存在的旧定时器[3](@ref)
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
    // 定义页面关闭前的事件处理函数
    const handleBeforeUnload = () => {
      stopTimer(); // 页面关闭前停止计时器
    };

    // 添加 beforeunload 事件监听[6](@ref)
    window.addEventListener('beforeunload', handleBeforeUnload);

    // useEffect 的清理函数：组件卸载时执行[1,6](@ref)
    return () => {
      stopTimer(); // 清除定时器
      window.removeEventListener('beforeunload', handleBeforeUnload); // 移除事件监听
    };
  }, []); // 空依赖数组表示此effect仅在组件挂载时执行一次[1,5](@ref)

  return (
    <div style={{ width: "471px", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ height: "46px", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", borderBottom: "1px solid var(--line)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 600 }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--danger)" }} />
          正在录制
        </div>
      </div>
      <div style={{ padding: "20px 22px 22px" }}>
        <div className="ui-panel" style={{ padding: "26px 20px", textAlign: "center" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", color: "var(--danger)", fontSize: "13px", fontWeight: 500 }}>
            <span className="ui-pulse" />
            录制进行中
          </div>
          <div className="ui-timer" style={{ fontSize: "46px", fontWeight: 600, margin: "10px 0 2px", color: "var(--ink)" }}>
            {formatTime(currentRecordTime)}
          </div>
          <div style={{ fontSize: "12px", color: "var(--ink-3)" }}>再次点击扩展图标可查看状态</div>
        </div>
        <Button className="ui-btn ui-btn-danger" style={{ width: "100%", marginTop: "20px" }} onClick={onStopClick}>停止录制</Button>
      </div>
    </div>
  );
};
