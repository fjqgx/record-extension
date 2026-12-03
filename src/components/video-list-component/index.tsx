import { Flex, Typography } from "antd";
import React, { useEffect, useRef, useState } from "react";
import { AudioFormat, DBItem, MediaType, VideoFormat } from "../../interface";
import { downLoadFile } from "../../utils";
import { formatTimestamp } from "../../utils/time";
import { DownloadIcon, DeleteIcon } from "../icons";

import './index.css';

interface VideoListComponentProps {
  videoList: DBItem[];
  /** 录制完成后打开回放页时携带的时间戳，用于自动定位刚录制的条目 */
  defaultTimestamp?: number;
  onDeleteItem: (item: DBItem, mediaType: MediaType) => Promise<boolean>;
}

/** 删除确认气泡的触发位置：列表项 / 播放器工具条 */
type ConfirmSource = 'list' | 'player';

export const VideoListComponent: React.FC<VideoListComponentProps> = (props: VideoListComponentProps) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [selectItemTimeStamp, setSelectItemTimeStamp] = useState(0);
  const [videoList, setVideoList] = useState<DBItem[]>([]);
  const [currentItem, setCurrentItem] = useState<DBItem | undefined>(undefined);
  const [mouseHover, setMouseHover] = useState(false);

  // 删除确认：同一时刻只允许一个气泡；confirmSource 决定气泡渲染在列表项还是播放器上
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [confirmSource, setConfirmSource] = useState<ConfirmSource>('list');
  const [deleteError, setDeleteError] = useState('');

  // Blob URL 统一管理：播放器一个、封面每个条目一个，切换/卸载时释放
  const videoUrlRef = useRef<string>("");
  const coverUrlsRef = useRef<Map<number, string>>(new Map());

  // 记录上次定位依据，避免删除导致列表更新时把播放器重置回第一条
  const prevDefaultTsRef = useRef<number | undefined>(props.defaultTimestamp);
  const firstLoadRef = useRef<boolean>(true);

  const closeConfirm = (): void => {
    setConfirmingId(null);
    setDeleteError('');
  };

  const setVideoSrc = (blob: Blob): void => {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
    }
    videoUrlRef.current = URL.createObjectURL(blob);
    if (videoRef.current) {
      videoRef.current.src = videoUrlRef.current;
    }
  };

  const clearPlayer = (): void => {
    if (videoUrlRef.current) {
      URL.revokeObjectURL(videoUrlRef.current);
      videoUrlRef.current = "";
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.src = '';
    }
    setCurrentItem(undefined);
    setSelectItemTimeStamp(0);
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
      // 优先按写库时的 format；旧记录无 format 时退回 blob.type 判断
      const ext: string = currentItem.format === VideoFormat.MP4 ? 'mp4'
        : currentItem.format === VideoFormat.WebM || currentItem.format === AudioFormat.WebM ? 'webm'
        : currentItem.blob.type.indexOf('mp4') > -1 ? 'mp4' : 'webm';
      const fileName: string = `${formatTimestamp(currentItem.timestamp)}.${ext}`;
      downLoadFile(currentItem.blob, fileName);
    }
  }

  /** 打开确认气泡；两处入口共用同一状态，保证同时只有一个气泡 */
  const askDelete = (item: DBItem, source: ConfirmSource): void => {
    setConfirmingId(item.id);
    setConfirmSource(source);
    setDeleteError('');
  };

  /** 真正执行删除：等数据库结果，成功才动本地列表与播放器 */
  const doDelete = (item: DBItem): void => {
    closeConfirm();
    props.onDeleteItem(item, MediaType.Camera).then((success: boolean) => {
      if (!success) {
        setDeleteError('删除失败，请重试');
        return;
      }

      // 释放被删条目的封面 URL（播放器 URL 由切下一条时的 setVideoSrc 释放）
      const coverUrl: string | undefined = coverUrlsRef.current.get(item.id);
      if (coverUrl) {
        URL.revokeObjectURL(coverUrl);
        coverUrlsRef.current.delete(item.id);
      }

      const remaining: DBItem[] = videoList.filter(data => data.id !== item.id);
      setVideoList(remaining);

      // 删的是当前播放项：切到下一条，没有下一条则退到上一条，并暂停等待手动播放
      if (currentItem && currentItem.id === item.id) {
        const index: number = videoList.findIndex(data => data.id === item.id);
        const nextItem: DBItem | undefined = remaining[index] || remaining[index - 1];
        if (nextItem) {
          setVideoSrc(nextItem.blob);
          setCurrentItem(nextItem);
          setSelectItemTimeStamp(nextItem.timestamp);
          if (videoRef.current) {
            videoRef.current.pause();
          }
        } else {
          clearPlayer();
        }
      }
      setMouseHover(false);
    }).catch(() => {
      setDeleteError('删除失败，请重试');
    });
  };

  /** 确认气泡：点击气泡外区域关闭（气泡自身与删除触发按钮不关闭） */
  useEffect(() => {
    if (confirmingId === null) {
      return;
    }
    const onDocumentPointerDown = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null;
      if (!target) {
        return;
      }
      if (target.closest('.video-history-confirm')
        || target.closest('.video-history-confirm-inner')
        || target.closest('.video-history-del-trigger')) {
        return;
      }
      closeConfirm();
    };
    document.addEventListener('pointerdown', onDocumentPointerDown);
    return () => document.removeEventListener('pointerdown', onDocumentPointerDown);
  }, [confirmingId]);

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

    const defaultChanged: boolean = prevDefaultTsRef.current !== props.defaultTimestamp;
    const firstLoad: boolean = firstLoadRef.current;
    prevDefaultTsRef.current = props.defaultTimestamp;
    firstLoadRef.current = false;

    if (props.videoList.length === 0) {
      clearPlayer();
      closeConfirm();
      return;
    }

    // 仅首次加载与「新录制完成」时定位播放器；删除导致的列表更新不重置，
    // 否则会把 doDelete 里刚切好的下一条又拉回第一条。
    if (firstLoad || defaultChanged) {
      const target: DBItem = (props.defaultTimestamp
        ? props.videoList.find(item => item.timestamp === props.defaultTimestamp)
        : undefined) || props.videoList[0];
      setVideoSrc(target.blob);
      setCurrentItem(target);
      setSelectItemTimeStamp(target.timestamp);
      return;
    }

    // 兜底：当前项已不在列表（如其他入口删除）时切到第一条
    if (currentItem && !props.videoList.some(item => item.id === currentItem.id)) {
      const target: DBItem = props.videoList[0];
      setVideoSrc(target.blob);
      setCurrentItem(target);
      setSelectItemTimeStamp(target.timestamp);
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
    closeConfirm();
    setVideoSrc(item.blob);
    setSelectItemTimeStamp(item.timestamp);
    setCurrentItem(item);
    // 用户明确点击后尝试播放；若被自动播放策略拦截，用户可手动点播放
    if (videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
  };

  /** 确认气泡内容：两处入口共用 */
  const renderConfirmPop = (item: DBItem): React.ReactNode => (
    <div className="video-history-confirm-inner" onClick={(event: React.MouseEvent) => event.stopPropagation()}>
      <span className="confirm-text">删除这条？</span>
      <button type="button" className="confirm-yes" onClick={() => doDelete(item)}>删除</button>
      <button type="button" onClick={closeConfirm}>取消</button>
    </div>
  );

  const confirmingItem: DBItem | undefined = confirmingId === null
    ? undefined
    : videoList.find(item => item.id === confirmingId);

  return (
    <div className="video-history-layout" style={{ width: "100%", height: "100%", display: "flex", gap: "20px", padding: "20px 0", justifyContent: "center" }}>
      <div className="video-history-player" style={{ position: "relative", flex: "0 0 720px", maxWidth: "720px" }} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
        <video
          ref={videoRef}
          style={{ width: "720px", height: "405px", maxWidth: "100%", borderRadius: "12px", backgroundColor: "#0B1120", display: "block" }}
          controls
          controlsList="nofullscreen nodownload noremoteplayback noplaybackrate"
          disablePictureInPicture
        />
        <Typography.Text style={{ fontWeight: "400", fontSize: "12px", color: "#FFFFFF", position: "absolute", top: "14px", left: "16px" }}>
          {currentItem ? formatTimestamp(currentItem.timestamp) : ""}
        </Typography.Text>
        {deleteError && (
          <div className="video-history-delete-error" role="alert">{deleteError}</div>
        )}
        <Flex style={{ bottom: "12px", right: "14px", position: "absolute", visibility: mouseHover ? "visible" : "hidden" }} gap={"middle"}>
          <button className="ui-toolbar-btn" onClick={onDownloadClick} title="下载"><DownloadIcon size={18} /></button>
          <button
            className="ui-toolbar-btn video-history-del-trigger"
            onClick={() => currentItem && askDelete(currentItem, 'player')}
            title="删除"
          ><DeleteIcon size={18} /></button>
        </Flex>
        {confirmSource === 'player' && confirmingItem && (
          <div className="video-history-confirm player-confirm">{renderConfirmPop(confirmingItem)}</div>
        )}
      </div>
      <div className="video-history-side">
        <div className="video-history-side-head">
          <span>录制列表</span>
          <span className="side-badge">{videoList.length} 条</span>
        </div>
        <div className="video-history-list">
          {videoList.length === 0 ? (
            <div className="video-history-empty">暂无录制视频</div>
          ) : videoList.map((item: DBItem) => (
            <div
              key={item.id}
              className={"video-history-item" + (item.timestamp === selectItemTimeStamp ? " on" : "")}
              onClick={() => onItemClick(item)}
            >
              <img src={coverUrlsRef.current.get(item.id)} alt="" draggable={false} />
              <span className="video-history-item-stamp">{formatTimestamp(item.timestamp)}</span>
              <button
                type="button"
                className="video-history-item-del video-history-del-trigger"
                onClick={(event: React.MouseEvent) => {
                  event.stopPropagation();
                  askDelete(item, 'list');
                }}
                title="删除"
              ><DeleteIcon size={14} /></button>
              {confirmSource === 'list' && confirmingId === item.id && (
                <div className="video-history-confirm">{renderConfirmPop(item)}</div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
