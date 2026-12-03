
import React, { useEffect, useState } from "react";
import { VideoSliceDB } from "../../utils/video-slice-db";
import { Tabs, TabsProps } from "antd";
import { DBItem, MediaType } from "../../interface";
import { AudioListComponent } from "../audio-list-component";
import { VideoListComponent } from "../video-list-component";



export const RecordComponent: React.FC = () => {


  const [dbUtil] = useState(new VideoSliceDB());

  const [defaultBlob, setDefaultBlob] = useState<Blob | null>(null);

  const [audioFileList, setAudioFileList] = useState<DBItem[]>([]);

  const [videoFileList, setVideoFileLis] = useState<DBItem[]>([]);

  const [defaultItem, setDefaultItem] = useState<DBItem | undefined>(undefined);

  const [activeKey, setActiveKey] = useState<string>('video');

  // 停止录制后带上本次 taskId 打开回放页，用它定位刚录制的条目
  const [defaultTimestamp, setDefaultTimestamp] = useState<number>(0);

  /**
   * 删除单条记录。返回是否真正删除成功：
   * 只有 IndexedDB 删除成功才更新列表，失败时保留条目，避免「界面已删、数据库还在」的不一致。
   */
  const onDeleteItem = (item: DBItem, mediaType: MediaType): Promise<boolean> => {
    return dbUtil.deleteDataById(item.id).then(() => {
      switch (mediaType) {
        case MediaType.Audio:
          // 过滤掉被删项，保留其余记录；用 id 与数据库删除的主键保持一致
          setAudioFileList(currentList => currentList.filter(data => data.id !== item.id));
          break;

        case MediaType.Camera:
        case MediaType.Screen:
          // 同步父组件列表，避免切 Tab 或重开历史页时已删除的视频再次出现
          setVideoFileLis(currentList => currentList.filter(data => data.id !== item.id));
          break;
      }
      return true;
    }).catch(() => false);
  }


  const items: TabsProps['items'] = [
    { key: 'audio', label: '音频', children: <AudioListComponent onDeleteItem={onDeleteItem} audioList={audioFileList} defaultTimestamp={defaultTimestamp} active={activeKey === 'audio'} /> },
    { key: 'video', label: '视频', children: <VideoListComponent onDeleteItem={onDeleteItem} videoList={videoFileList} defaultTimestamp={defaultTimestamp} /> }
  ];

  useEffect(() => {
    const tempCanvas: HTMLCanvasElement = document.createElement("canvas");
    tempCanvas.width = 320;
    tempCanvas.height = 240;
    const ctx: CanvasRenderingContext2D | null = tempCanvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height); 
      tempCanvas.toBlob((blob: Blob | null) => {
        setDefaultBlob(blob);
      })
    }
  }, []);

  useEffect(() => {
    if (!defaultBlob) {
      return;
    }
    const urlParams = new URLSearchParams(window.location.search);
    const timeStampStr: string | null = urlParams.get('timestamp')
    const timestamp: number = timeStampStr ? parseInt(timeStampStr) : 0;
    setDefaultTimestamp(timestamp);
    updateList().then((dataList: DBItem[]) => {
      if (dataList.length > 0) {
        const audioList: DBItem[] = [];
        const cameraList: DBItem[] = [];

        dataList.forEach((item: DBItem) => {
          if (item.timestamp === timestamp) {
            item.type === MediaType.Audio ? setActiveKey('audio'): setActiveKey("video");
          }
          switch (item.type) {
            case MediaType.Audio:
              audioList.push(item);
              break;

            case MediaType.Camera:
            case MediaType.Screen:
              if (!item.cover) {
                item.cover = defaultBlob;
              }
              cameraList.push(item);
              break;
            
            default:
              break;
          }
        })

        setAudioFileList([...audioList]);
        setVideoFileLis([...cameraList]);
      }
    })
  }, [defaultBlob]);

  const updateList = (): Promise<DBItem[]> => {
    return new Promise((resolve, reject) => {
      dbUtil.getAllData().then((dataList: DBItem[]) => {
        resolve(dataList);
      })
    })
  }

  const onTabsActiveChange = (activeKey: string) => {
    setActiveKey(activeKey);
  }

  return (
    <div style={{ width: "100%", minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--canvas)" }}>
      <div style={{ background: "var(--surface)", borderBottom: "1px solid var(--line)", height: "60px", display: "flex", alignItems: "center", flexShrink: 0 }}>
        <div style={{ width: "100%", maxWidth: "1100px", margin: "0 auto", padding: "0 20px", display: "flex", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "16px", fontWeight: 600 }}>
            <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "var(--primary)" }} />
            录制历史
          </div>
        </div>
      </div>
      <div style={{ flex: 1, width: "100%", display: "flex", flexDirection: "column", minHeight: 0 }}>
        <div style={{ width: "100%", maxWidth: "1100px", margin: "0 auto", padding: "0 20px 26px", display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
          <Tabs
            className="ui-tab"
            activeKey={activeKey}
            onChange={onTabsActiveChange}
            items={items}
            style={{ flex: 1, minHeight: 0 }}
          />
        </div>
      </div>
    </div>
  );
};
