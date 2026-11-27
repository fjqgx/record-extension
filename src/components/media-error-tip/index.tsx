import React from "react";

interface MediaErrorTipProps {
  message: string;
}

/** 配置页的媒体请求失败提示条 */
export const MediaErrorTip: React.FC<MediaErrorTipProps> = (props: MediaErrorTipProps) => {
  if (!props.message) {
    return null;
  }
  return (
    <div style={{
      marginTop: "14px",
      padding: "10px 12px",
      background: "var(--danger-soft, #FEF2F2)",
      border: "1px solid var(--danger, #EF4444)",
      borderRadius: "10px",
      color: "var(--danger, #EF4444)",
      fontSize: "12px",
      lineHeight: 1.6,
    }}>
      {props.message}
    </div>
  );
};
