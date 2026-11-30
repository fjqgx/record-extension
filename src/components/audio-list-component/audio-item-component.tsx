import React from "react";
import { AudioFormat, DBItem } from "../../interface";
import { Flex, Typography } from "antd";
import { formatTime, formatTimestamp } from "../../utils/time";
import { PlayIcon, StopIcon, DownloadIcon, DeleteIcon } from "../icons";
import { SpectrumCapsule } from "../spectrum-capsule";
import { SPECTRUM_BAR_COUNT } from "../../utils/spectrum-levels";

interface AudioItemComponentProps {
  data: DBItem;
  playTimeStamp: number;
  highlighted?: boolean;
  /** 回放频谱电平帧（30fps 写入 ref，不触发重渲染） */
  levelsRef?: React.RefObject<number[]>;
  /** 当前播放进度（ms） */
  playTime?: number;
  /** 总时长（秒），WebM 的 Infinity 会在列表侧修正 */
  duration?: number;
  /** 进度条 DOM ref，用于点击/拖动 seek */
  trackRef?: React.RefObject<HTMLDivElement | null>;
  onTrackPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPlay: (data: DBItem) => void;
  onStop: () => void;
  onDownload: (data: DBItem) => void;
  onDelete: (data: DBItem) => void;
}

export const AudioItemComponent: React.FC<AudioItemComponentProps> = (props: AudioItemComponentProps) => {
  const onPlayClick = () => {
    // 与图标使用同一个状态来源，避免切歌后点击行为与图标不一致
    if (props.playTimeStamp === props.data.timestamp) {
      props.onStop();
    } else {
      props.onPlay(props.data);
    }
  }

  const onDownloadClick = () => {
    props.onDownload(props.data);
  }

  const onDeleteClick = () => {
    props.onDelete(props.data);
  }

  const playing = props.playTimeStamp === props.data.timestamp;
  const playTime: number = props.playTime || 0;
  const duration: number = props.duration || 0;
  const progressPercent: number = duration > 0 ? Math.min(100, (playTime / (duration * 1000)) * 100) : 0;
  // 未播放时也要传一个稳定的空 ref，避免 SpectrumCapsule 的 effect 因引用变化反复重启
  const emptyLevelsRef = React.useRef<number[]>(new Array<number>(SPECTRUM_BAR_COUNT).fill(0));
  const levelsRef = props.levelsRef || emptyLevelsRef;
  const timeTip: string = formatTime(playTime, false) + " / " + (duration > 0 ? formatTime(duration * 1000, false) : "--:--");
  // 旧记录无 format 字段，展示为 WebM，与历史行为一致
  const formatLabel: string = props.data.format === AudioFormat.M4A ? "M4A 音频"
    : props.data.format === AudioFormat.WAV ? "WAV 音频" : "WebM 音频";

  return (
    <div className="audio-item"
      style={{ background: props.highlighted ? "var(--primary-soft)" : "var(--surface)", border: `1px solid ${props.highlighted ? "var(--primary)" : "var(--line)"}`, boxShadow: props.highlighted ? "0 2px 12px rgba(59,130,246,.18)" : "0 2px 10px rgba(15,23,42,.06)" }}>
      <div className="audio-item-row">
        <button
          onClick={onPlayClick}
          style={{ width: "38px", height: "38px", borderRadius: "50%", background: "var(--primary-soft)", color: "var(--primary)", border: "none", display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}
        >
          {playing ? <StopIcon size={18} /> : <PlayIcon size={18} />}
        </button>
        {playing ? (
          // 播放时文字让位：频谱胶囊与进度条在同一行横向排列
          <div className="audio-item-inline" title={formatTimestamp(props.data.timestamp) + " · " + timeTip}>
            <SpectrumCapsule levelsRef={levelsRef} recordTime={playTime} mini />
            <div
              className="playback-progress-track"
              ref={props.trackRef}
              onPointerDown={props.onTrackPointerDown}
              role="slider"
              aria-label="播放进度"
              aria-valuemin={0}
              aria-valuemax={duration > 0 ? Math.round(duration) : 0}
              aria-valuenow={Math.round(playTime / 1000)}
            >
              <div className="playback-progress-fill" style={{ width: progressPercent + "%" }} />
              <div className="playback-progress-thumb" style={{ left: progressPercent + "%" }} />
            </div>
          </div>
        ) : (
          <Flex vertical style={{ flex: 1, minWidth: 0 }}>
            <Typography.Text style={{ fontSize: "15px", fontWeight: 500, color: "var(--ink)" }}>{formatTimestamp(props.data.timestamp)}</Typography.Text>
            <Typography.Text style={{ fontSize: "12px", color: props.highlighted ? "var(--primary)" : "var(--ink-3)" }}>
              {props.highlighted ? "刚刚录制 · " + formatLabel : formatLabel}
            </Typography.Text>
          </Flex>
        )}
        <div style={{ display: "flex", gap: "12px", flexShrink: 0 }}>
          <button className="ui-toolbar-btn" style={{ background: "var(--panel)", color: "var(--ink-3)" }} onClick={onDownloadClick} title="下载"><DownloadIcon size={20} /></button>
          <button className="ui-toolbar-btn" style={{ background: "var(--panel)", color: "var(--ink-3)" }} onClick={onDeleteClick} title="删除"><DeleteIcon size={20} /></button>
        </div>
      </div>
    </div>
  );
}
