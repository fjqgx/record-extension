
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

  // 打开区域框选页（offscreen -> background）
  RegionSelect = 7,

  // 用户确认选区（框选页 -> offscreen）
  RegionConfirm = 8,

  // 用户取消框选（框选页 -> offscreen）
  RegionCancel = 9,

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
  /** 是否启用区域共享：先抓帧预览，再对捕获流做逐帧裁剪 */
  regionEnabled?: boolean;
}

/**
 * 归一化选区，取值 0~1，相对捕获帧的宽高。
 * 用归一化坐标而不是 CSS 像素，避免 devicePixelRatio / 页面缩放 / 缩略图缩放带来的换算误差。
 */
export interface RegionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 框选页预览用的首帧快照，序列化成 JSON 字符串放进 Message.snapshot */
export interface RegionSnapshot {
  dataUrl: string;
  /** 捕获帧原始宽（px），用于把归一化选区换算成像素展示 */
  width: number;
  /** 捕获帧原始高（px） */
  height: number;
}

export interface Message {
  cmd: Cmd;
  recordTime?: number;
  taskId?: number;
  data?: MediaConstraints;
  message?: string;
  /** 用户确认的选区 */
  rect?: RegionRect;
  /** RegionSnapshot 的 JSON 字符串 */
  snapshot?: string;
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

/** 框选页读取的快照缓存 key（extension/pages/region/index.js 中硬编码同一字符串） */
export const REGION_SNAPSHOT_KEY: string = 'region_snapshot';

/** popup 展示「已选区域」卡片用的上次选区缓存 key */
export const REGION_LAST_KEY: string = 'region_last';
