
import React, { useEffect, useRef, useState } from "react";
import { DBItem, MediaType } from "../../interface";
import { List } from "antd";
import { AudioItemComponent } from "./audio-item-component";
import "./index.css"
import { downLoadFile } from "../../utils";
import { formatTimestamp } from "../../utils/time";

interface AudioListComponentProps {
  audioList: DBItem[];
  defaultItem?: DBItem;
  /** 刚录制完成的时间戳，用于把该条排到最前并高亮 */
  defaultTimestamp?: number;
  /** 所在 Tab 是否激活，切走时停止播放 */
  active?: boolean;
  onDeleteItem: (item: DBItem, mediaType: MediaType) => void;
}

/**
 * 历史记录中音频列表
 */
export const AudioListComponent: React.FC<AudioListComponentProps> = (props: AudioListComponentProps) => {
  const [audioElement] = useState<HTMLAudioElement>(document.createElement("audio"));
  const [currentPlayTimeStamp, setCurrentPlayTimeStamp] = useState(0);
  const audioUrlRef = useRef<string>("");

  const releaseAudio = () => {
    audioElement.pause();
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = "";
    }
    audioElement.src = "";
  };

  const onPlay = (data: DBItem) => {
    // 先停上一条并释放其 Blob URL，避免播放切换时泄漏
    releaseAudio();
    audioUrlRef.current = URL.createObjectURL(data.blob);
    audioElement.src = audioUrlRef.current;
    audioElement.play().catch(() => {
      // 自动播放被浏览器拦截时恢复未播放状态
      releaseAudio();
      setCurrentPlayTimeStamp(0);
    });
    setCurrentPlayTimeStamp(data.timestamp);
  }

  const onStop = () => {
    releaseAudio();
    setCurrentPlayTimeStamp(0);
  }

  const onDownload = (item: DBItem) => {
    const fileName: string = `${formatTimestamp(item.timestamp)}.webm`;
    downLoadFile(item.blob, fileName);
  }

  const onDelete = (item: DBItem) => {
    // 正在播放的条目被删除时先停播，避免继续播放已删除的 Blob
    if (item.timestamp === currentPlayTimeStamp) {
      onStop();
    }
    props.onDeleteItem(item, MediaType.Audio);
  }

  // 切到其他 Tab 时停止播放，避免音频在后台继续播放
  useEffect(() => {
    if (props.active === false) {
      onStop();
    }
  }, [props.active]);

  useEffect(() => {
    audioElement.addEventListener("ended", () => {
      setCurrentPlayTimeStamp(0);
    })
    return () => {
      // 组件卸载时释放 audio 元素持有的 Blob URL
      releaseAudio();
    };
  }, [audioElement]);

  // 把刚录制的条目排到最前，方便定位
  const sortedList: DBItem[] = props.defaultTimestamp
    ? [...props.audioList].sort((a: DBItem, b: DBItem) => {
      if (a.timestamp === props.defaultTimestamp) return -1;
      if (b.timestamp === props.defaultTimestamp) return 1;
      return 0;
    })
    : props.audioList;

  return (
    <div style={{ overflowY: 'auto', width: "100%", height: "100%", padding: "20px 0" }}>
      <List grid={{ gutter: 14, column: 2 }} dataSource={sortedList} renderItem={(item: DBItem) => (
        <List.Item style={{ border: "none", padding: 0 }}>
          <AudioItemComponent
            playTimeStamp={currentPlayTimeStamp}
            data={item}
            highlighted={item.timestamp === props.defaultTimestamp}
            onPlay={onPlay}
            onStop={onStop}
            onDownload={onDownload}
            onDelete={onDelete} />
        </List.Item>)}
      />
    </div>
  );
}
