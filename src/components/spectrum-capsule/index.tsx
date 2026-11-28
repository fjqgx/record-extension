/**
 * 录音频谱胶囊（popup 侧）
 *
 * 黑色胶囊 + 22 根主题蓝渐变柱 + 录音红点 + 计时，对应设计稿的灵动岛形态。
 * 电平帧由 offscreen 通过 Cmd.SpectrumFrame 广播，父组件把帧缓存在 ref 里传入，
 * 组件内部用 rAF 读取 ref 并做快起慢落插值，30fps 更新不触发 React 重渲染。
 */
import React, { useEffect, useRef } from "react";
import { formatTime } from "../../utils/time";

/** 与 spectrum-analyzer 的 BAR_COUNT 保持一致 */
const BAR_COUNT: number = 22;

/** 方案①：主题蓝渐变（同一蓝的不同明度），取自项目 --primary #3B82F6 色系 */
const BAR_COLORS: string[] = ["#60A5FA", "#3B82F6", "#2563EB", "#3B82F6", "#93C5FD"];

/** 快起慢落插值系数：上升快、回落慢，还原灵动岛手感 */
const ATTACK: number = 0.5;
const DECAY: number = 0.12;

/** 单柱最大高度（px），胶囊内可用高度 36px */
const MAX_BAR_HEIGHT: number = 34;
const MIN_BAR_HEIGHT: number = 3;

interface SpectrumCapsuleProps {
  /** 最新电平帧的 ref（22 个 0~255 的数值），由父组件从消息里更新 */
  levelsRef: React.RefObject<number[]>;
  /** 当前录制时长（ms） */
  recordTime: number;
  /** 历史列表 item 内的迷你形态：只留柱状条，放在文字右侧 */
  mini?: boolean;
}

export const SpectrumCapsule: React.FC<SpectrumCapsuleProps> = (props: SpectrumCapsuleProps) => {
  const barsHostRef = useRef<HTMLDivElement>(null);
  const heightsRef = useRef<number[]>(new Array(BAR_COUNT).fill(MIN_BAR_HEIGHT));
  const rafRef = useRef<number>(0);
  const maxBarHeight: number = props.mini ? 20 : MAX_BAR_HEIGHT;

  useEffect(() => {
    const render = () => {
      const host = barsHostRef.current;
      if (host) {
        const children = host.children;
        const levels = props.levelsRef.current || [];
        const heights = heightsRef.current;
        for (let i = 0; i < BAR_COUNT; i++) {
          // 低频能量高、高频低，用指数包络收敛，避免右侧柱子顶满
          const envelope: number = Math.exp(-i / 8);
          const normalized: number = (levels[i] || 0) / 255;
          const target: number = MIN_BAR_HEIGHT + (maxBarHeight - MIN_BAR_HEIGHT) * normalized * (0.55 + 0.45 * envelope);
          const delta: number = target - heights[i];
          heights[i] += delta * (delta > 0 ? ATTACK : DECAY);
          const bar = children[i] as HTMLElement | undefined;
          if (bar) {
            bar.style.height = Math.max(MIN_BAR_HEIGHT, heights[i]).toFixed(1) + "px";
          }
        }
      }
      rafRef.current = window.requestAnimationFrame(render);
    };
    rafRef.current = window.requestAnimationFrame(render);
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [props.levelsRef, maxBarHeight]);

  return (
    <div className={"spectrum-capsule" + (props.mini ? " spectrum-capsule-mini" : "")}>
      {props.mini ? null : <span className="spectrum-capsule-dot" />}
      <div className="spectrum-capsule-bars" ref={barsHostRef}>
        {Array.from({ length: BAR_COUNT }, (_, index: number) => (
          <span
            key={index}
            className="spectrum-capsule-bar"
            style={{ background: BAR_COLORS[index % BAR_COLORS.length] }}
          />
        ))}
      </div>
      {props.mini ? null : <span className="spectrum-capsule-time">{formatTime(props.recordTime)}</span>}
    </div>
  );
};
