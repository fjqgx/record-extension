import { Flex, Image, List, Typography } from "antd";
import React, { useEffect, useRef, useState } from "react";
import { DBItem, MediaType } from "../../interface";
import { downLoadFile } from "../../utils";
import { formatTimestamp } from "../../utils/time";
import { DownloadIcon, DeleteIcon } from "../icons";

import './index.css';

interface VideoListComponentProps {
  videoList: DBItem[];
  /** 录制完成后打开回放页时携带的时间戳，用于自动定位刚录制的条目 */
  defaultTimestamp?: number;
  onDeleteItem: (item: DBItem, mediaType: MediaType) => void;
}

export const VideoListComponent: React.FC<VideoListComponentProps> = (props: VideoListComponentProps) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [selectItemTimeStamp, setSelectItemTimeStamp] = useState(0);
  const [videoList, setVideoList] = useState<DBItem[]>([]);
  const [currentItem, setCurrentItem] = useState<DBItem | undefined>(undefined);
  const [mouseHover, setMouseHover] = useState(false);

  // Blob URL 统一管理：播放器一个、封面每个条目一个，切换/卸载时释放
  const videoUrlRef = useRef<string>("");
  const coverUrlsRef = useRef<Map<number, string>>(new Map());

  const setVideoSrc = (blob: Blob): void => {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
    }
    videoUrlRef.current = URL.createObjectURL(blob);
    if (videoRef.current) {
      videoRef.current.src = videoUrlRef.current;
    }
  };

  const releaseCoverUrls = (): void => {
    coverUrlsRef.current.forEach((url: string) => URL.revokeObjectURL(url));
    coverUrlsRef.current = new Map<number, string>();
  };

  const onMouseEnter = () => {
    if (currentItem) {
      setMouseHover(true);
    }
  }

  const onMouseLeave = () => {
    setMouseHover(false);
  }

  const onDownloadClick = () => {
    if (currentItem) {
      let fileName: string;
      if (currentItem.blob.type.indexOf('mp4') > -1) {
        fileName = `${formatTimestamp(currentItem.timestamp)}.mp4`;
      } else {
        fileName = `${formatTimestamp(currentItem.timestamp)}.webm`;
      }
      downLoadFile(currentItem.blob, fileName);
    }
  }

  const onDeleteClick = () => {
    if (currentItem) {
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
        videoUrlRef.current = "";
      }
      if (videoRef.current) {
        videoRef.current.src = '';
      }
      setVideoList(currentList => currentList.filter(item => item.id !== currentItem.id));
      props.onDeleteItem(currentItem, MediaType.Camera);
      setCurrentItem(undefined);
    }
    setMouseHover(false);
  }

  useEffect(() => {
    // 列表变化时重建封面 URL，旧的先释放，避免每次重渲染都 createObjectURL
    releaseCoverUrls();
    const coverMap: Map<number, string> = new Map<number, string>();
    props.videoList.forEach((item: DBItem) => {
      if (item.cover) {
        coverMap.set(item.id, URL.createObjectURL(item.cover));
      }
    });
    coverUrlsRef.current = coverMap;
    setVideoList([...props.videoList]);

    if (props.videoList.length > 0) {
      // 优先定位到刚录制的条目，找不到时回退到第一条
      const target: DBItem = (props.defaultTimestamp
        ? props.videoList.find(item => item.timestamp === props.defaultTimestamp)
        : undefined) || props.videoList[0];
      setVideoSrc(target.blob);
      setCurrentItem(target);
      setSelectItemTimeStamp(target.timestamp);
    } else {
      if (videoRef.current) {
        videoRef.current.src = '';
      }
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
        videoUrlRef.current = "";
      }
      setCurrentItem(undefined);
      setSelectItemTimeStamp(0);
    }
  }, [props.videoList, props.defaultTimestamp]);

  useEffect(() => {
    return () => {
      // 组件卸载时释放播放器与全部封面的 Blob URL
      if (videoUrlRef.current) {
        URL.revokeObjectURL(videoUrlRef.current);
      }
      releaseCoverUrls();
    };
  }, []);

  const onItemClick = (item: DBItem): void => {
    setVideoSrc(item.blob);
    setSelectItemTimeStamp(item.timestamp);
    setCurrentItem(item);
    // 用户明确点击后尝试播放；若被自动播放策略拦截，用户可手动点播放
    if (videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  };

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", gap: "18px", padding: "20px 0" }}>
      <div style={{ position: "relative", display: "inline-block", flexShrink: 0 }} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
        <video
          ref={videoRef}
          style={{ width: "720px", height: "405px", borderRadius: "12px", backgroundColor: "#0B1120", display: "block" }}
          controls
          controlsList="nofullscreen nodownload noremoteplayback noplaybackrate"
          disablePictureInPicture
        />
        <Typography.Text style={{ fontWeight: "400", fontSize: "12px", color: "#FFFFFF", position: "absolute", top: "14px", left: "16px" }}>
          {currentItem ? formatTimestamp(currentItem.timestamp) : ""}
        </Typography.Text>
        <Flex style={{ bottom: "12px", right: "14px", position: "absolute", visibility: mouseHover ? "visible" : "hidden" }} gap={"middle"}>
          <button className="ui-toolbar-btn" onClick={onDownloadClick} title="下载"><DownloadIcon size={18} /></button>
          <button className="ui-toolbar-btn" onClick={onDeleteClick} title="删除"><DeleteIcon size={18} /></button>
        </Flex>
      </div>
      <List
        style={{ flex: 1, height: "405px", overflow: "auto" }}
        dataSource={videoList}
        renderItem={(item: DBItem) => (
          <List.Item key={item.id} style={{ height: "86px", marginBottom: "12px", position: "relative", display: "inline-block", padding: 0, border: "none" }}>
            <Image
              preview={false}
              style={{ width: "100%", height: "78px", borderRadius: "10px", border: item.timestamp === selectItemTimeStamp ? "2px solid var(--primary)" : "2px solid transparent", objectFit: "cover", backgroundColor: "#0F172A", cursor: "pointer" }}
              src={coverUrlsRef.current.get(item.id)}
              onClick={() => onItemClick(item)}
            />
            <Typography.Text style={{ position: "absolute", bottom: "6px", right: "8px", fontSize: "10px", color: "#94A3B8" }}>
              {formatTimestamp(item.timestamp)}
            </Typography.Text>
          </List.Item>
        )}
      />
    </div>
  );
}
