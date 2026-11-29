
export const enum Cmd {
  // 初始化，创建offscreen
  Init = 0,
  // 请求媒体
  RequestMedia = 1,

  // 开始录制
  StartRecord = 2,

  // 录制结束
  StopRecord = 3,

  // 录制中断
  SuspendRecord = 4,

  // 录制文件已写入 IndexedDB
  RecordSaved = 5,

  // 请求 background 关闭发送方标签页（权限页无法用 window.close 关闭 tabs.create 打开的标签）
  CloseTab = 6,

  // 录音频谱电平帧（offscreen -> popup，30fps 广播）
  SpectrumFrame = 10,
}

export const enum MediaType {
  None = '',
  Audio = 'audio',
  Camera = 'camera',
  Screen = 'screen',
}


export const enum RequestPermissionType {
  Audio = 1,
  Camera = 2,
  All = 3,
}

export interface MediaConstraints {
  type: MediaType;
  audioEnabled: boolean;
  audio?: string;
  video?: string;
}

export interface Message {
  cmd: Cmd;
  recordTime?: number;
  taskId?: number;
  data?: MediaConstraints;
  message?: string;
  /** 频谱电平帧，22 个 0~255 的数值；仅 Cmd.SpectrumFrame 携带 */
  levels?: number[];
}


export interface DevicePermission {
  audio: boolean;
  video: boolean;
}

export interface DBItem {
  id: number;
  blob: Blob;
  type: string;
  timestamp: number;
  cover: Blob;
}
