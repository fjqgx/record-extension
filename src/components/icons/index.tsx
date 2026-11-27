/**
 * 内联 SVG 图标集 — 对应 design/index.html 设计稿
 * 使用 currentColor 继承文字颜色，选中态自动变色
 */
import React from 'react';

type IconProps = {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
};

const base = (size: number): React.CSSProperties => ({
  width: size,
  height: size,
  display: 'block',
  flexShrink: 0,
});

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/* ---------- 大图标（首页类型卡片，viewBox 48） ---------- */
export const MicIcon: React.FC<IconProps> = ({ size = 40, style }) => (
  <svg viewBox="0 0 48 48" style={{ ...base(size), ...style }} {...stroke}>
    <rect x="17" y="7" width="14" height="24" rx="7" />
    <path d="M11 23a13 13 0 0 0 26 0M24 36v5M17 41h14" />
  </svg>
);

export const CameraIcon: React.FC<IconProps> = ({ size = 40, style }) => (
  <svg viewBox="0 0 48 48" style={{ ...base(size), ...style }} {...stroke}>
    <rect x="6" y="13" width="28" height="22" rx="4" />
    <path d="m34 21 8-5v16l-8-5" />
  </svg>
);

export const ScreenIcon: React.FC<IconProps> = ({ size = 40, style }) => (
  <svg viewBox="0 0 48 48" style={{ ...base(size), ...style }} {...stroke}>
    <rect x="5" y="9" width="38" height="26" rx="3" />
    <path d="M18 41h12M24 35v6" />
  </svg>
);

/* ---------- 小图标（顶部切换 tab，viewBox 24） ---------- */
export const MicSmallIcon: React.FC<IconProps> = ({ size = 17, style }) => (
  <svg viewBox="0 0 24 24" style={{ ...base(size), ...style }} {...stroke}>
    <rect x="9" y="3" width="6" height="12" rx="3" />
    <path d="M6 11a6 6 0 0 0 12 0M12 17v3M9 20h6" />
  </svg>
);

export const CameraSmallIcon: React.FC<IconProps> = ({ size = 17, style }) => (
  <svg viewBox="0 0 24 24" style={{ ...base(size), ...style }} {...stroke}>
    <rect x="3" y="6" width="14" height="12" rx="2" />
    <path d="m17 10 4-3v10l-4-3" />
  </svg>
);

export const ScreenSmallIcon: React.FC<IconProps> = ({ size = 17, style }) => (
  <svg viewBox="0 0 24 24" style={{ ...base(size), ...style }} {...stroke}>
    <rect x="2" y="4" width="20" height="14" rx="2" />
    <path d="M9 21h6M12 18v3" />
  </svg>
);

/* ---------- 操作图标 ---------- */
export const PlayIcon: React.FC<IconProps> = ({ size = 18, style }) => (
  <svg viewBox="0 0 24 24" style={{ ...base(size), ...style }}>
    <path d="M8 5v14l11-7z" fill="currentColor" />
  </svg>
);

export const StopIcon: React.FC<IconProps> = ({ size = 18, style }) => (
  <svg viewBox="0 0 24 24" style={{ ...base(size), ...style }}>
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
  </svg>
);

export const DownloadIcon: React.FC<IconProps> = ({ size = 18, style }) => (
  <svg viewBox="0 0 24 24" style={{ ...base(size), ...style }} {...stroke}>
    <path d="M12 3v12m0 0 4-4m-4 4-4-4M4 19h16" />
  </svg>
);

export const DeleteIcon: React.FC<IconProps> = ({ size = 18, style }) => (
  <svg viewBox="0 0 24 24" style={{ ...base(size), ...style }} {...stroke}>
    <path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13" />
  </svg>
);

export const WaveIcon: React.FC<IconProps> = ({ size = 20, style }) => (
  <svg viewBox="0 0 24 24" style={{ ...base(size), ...style }} {...stroke}>
    <path d="M3 12h2l2-7 3 14 3-10 2 5h6" />
  </svg>
);
