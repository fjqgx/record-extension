import { ResolutionSize, VideoResolution } from "../interface";

/** 分辨率档位对应的宽高；auto 返回 null 表示不指定约束 */
const RESOLUTION_SIZES: Record<VideoResolution, ResolutionSize | null> = {
  [VideoResolution.Auto]: null,
  [VideoResolution.P1080]: { width: 1920, height: 1080 },
  [VideoResolution.P720]: { width: 1280, height: 720 },
  [VideoResolution.P480]: { width: 640, height: 480 },
};

/** 取档位对应的宽高；未知值按 auto 处理 */
export function getResolutionSize (resolution?: VideoResolution): ResolutionSize | null {
  if (!resolution) {
    return null;
  }
  return RESOLUTION_SIZES[resolution] ?? null;
}

/**
 * 生成 MediaTrackConstraints 的宽高 ideal 部分。
 * 用 ideal 而非 exact：摄像头不支持该档位时 exact 会抛 OverconstrainedError，
 * ideal 让浏览器选最接近的可用分辨率，不会导致预览失败。
 */
export function resolutionConstraints (resolution?: VideoResolution): MediaTrackConstraints {
  const size: ResolutionSize | null = getResolutionSize(resolution);
  return size ? { width: { ideal: size.width }, height: { ideal: size.height } } : {};
}

/** 把 getSettings() 的真实宽高格式化为角标文案；拿不到时返回空串 */
export function formatResolutionTag (settings: MediaTrackSettings): string {
  const width: number | undefined = settings.width;
  const height: number | undefined = settings.height;
  return width && height ? `${width} × ${height}` : '';
}
