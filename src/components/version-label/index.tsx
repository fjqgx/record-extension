import React from "react";

/** 从 manifest 读取版本号；非扩展环境（如本地预览）返回空串不渲染 */
function readVersion (): string {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getManifest === 'function') {
      return chrome.runtime.getManifest().version || '';
    }
  } catch {
    // 扩展 API 不可用时静默降级
  }
  return '';
}

/** popup 标题栏版本号小字，跟在标题文字后 */
export const VersionLabel: React.FC = () => {
  const version = readVersion();
  if (!version) {
    return null;
  }
  return <span style={{ fontSize: "11px", fontWeight: 400, color: "var(--ink-3)", whiteSpace: "nowrap" }}>· v{version}</span>;
};
