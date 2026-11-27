import React from "react";
import { DBItem } from "../../interface";
import { Flex, Typography } from "antd";
import { formatTimestamp } from "../../utils/time";
import { PlayIcon, StopIcon, DownloadIcon, DeleteIcon } from "../icons";

interface AudioItemComponentProps {
  data: DBItem;
  playTimeStamp: number;
  highlighted?: boolean;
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

  return (
    <div style={{ width: "100%", height: "88px", background: props.highlighted ? "var(--primary-soft)" : "var(--surface)", border: `1px solid ${props.highlighted ? "var(--primary)" : "var(--line)"}`, borderRadius: "14px", boxShadow: props.highlighted ? "0 2px 12px rgba(59,130,246,.18)" : "0 2px 10px rgba(15,23,42,.06)", display: "flex", alignItems: "center", gap: "14px", padding: "0 18px" }}>
      <button
        onClick={onPlayClick}
        style={{ width: "38px", height: "38px", borderRadius: "50%", background: "var(--primary-soft)", color: "var(--primary)", border: "none", display: "grid", placeItems: "center", cursor: "pointer", flexShrink: 0 }}
      >
        {playing ? <StopIcon size={18} /> : <PlayIcon size={18} />}
      </button>
      <Flex vertical style={{ flex: 1, minWidth: 0 }}>
        <Typography.Text style={{ fontSize: "15px", fontWeight: 500, color: "var(--ink)" }}>{formatTimestamp(props.data.timestamp)}</Typography.Text>
        <Typography.Text style={{ fontSize: "12px", color: props.highlighted ? "var(--primary)" : "var(--ink-3)" }}>
          {props.highlighted ? "刚刚录制 · WebM 音频" : "WebM 音频"}
        </Typography.Text>
      </Flex>
      <div style={{ display: "flex", gap: "12px" }}>
        <button className="ui-toolbar-btn" style={{ background: "var(--panel)", color: "var(--ink-3)" }} onClick={onDownloadClick} title="下载"><DownloadIcon size={20} /></button>
        <button className="ui-toolbar-btn" style={{ background: "var(--panel)", color: "var(--ink-3)" }} onClick={onDeleteClick} title="删除"><DeleteIcon size={20} /></button>
      </div>
    </div>
  );
}
