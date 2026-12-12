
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

  GetRecorderState = 7,
  RetrySave = 8,
  RecorderStateChanged = 9,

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

/** 音频录制格式；仅录音 Tab 使用 */
export const enum AudioFormat {
  WebM = 'webm',
  M4A = 'm4a',
  WAV = 'wav',
}

/** 视频录制格式；摄像头与屏幕录制共用 */
export const enum VideoFormat {
  MP4 = 'mp4',
  WebM = 'webm',
}

/** 摄像头录制分辨率；auto 表示不指定宽高约束，跟随摄像头默认 */
export const enum VideoResolution {
  Auto = 'auto',
  P1080 = '1080p',
  P720 = '720p',
  P480 = '480p',
}

/** 分辨率对应的宽高；auto 返回 null，不写入约束 */
export interface ResolutionSize {
  width: number;
  height: number;
}

/** 录制文件实际格式，用于历史展示与下载后缀 */
export type MediaFormat = AudioFormat | VideoFormat;

export interface MediaConstraints {
  type: MediaType;
  audioEnabled: boolean;
  audio?: string;
  video?: string;
  /** 音频录制格式，缺省为 WebM（兼容旧调用与历史记录） */
  audioFormat?: AudioFormat;
  /** 视频/屏幕录制格式，缺省为 MP4（兼容旧调用与历史记录） */
  videoFormat?: VideoFormat;
  /** 摄像头录制分辨率，缺省 auto（兼容旧调用）；屏幕录制时表示分辨率上限 */
  videoResolution?: VideoResolution;
  /** 屏幕录制是否同时录麦克风；与 audioEnabled（系统声音）相互独立 */
  micEnabled?: boolean;
  /** 屏幕录制使用的麦克风设备 ID，缺省用系统默认 */
  micDeviceId?: string;
}

export interface PendingSave {
  taskId: number;
  status: 'saving' | 'failed';
  since: number;
  downloadUrl?: string;
  fileName?: string;
}

export interface RecorderState {
  revision: number;
  active?: { taskId: number; startedAt: number; warning?: string };
  pending: PendingSave[];
}

export interface Message {
  state?: RecorderState;
  cmd: Cmd;
  recordTime?: number;
  taskId?: number;
  data?: MediaConstraints;
  /** 致命错误：popup 保留并显示，不启动录制 */
  message?: string;
  /** 非致命警告：录制已启动，popup 保留显示供用户查看 */
  warning?: string;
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
  /** 文件实际格式（音频或视频）；旧记录缺省按类型与 blob.type 推断 */
  format?: MediaFormat;
}
