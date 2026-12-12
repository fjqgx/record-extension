import React, { useEffect, useState } from "react";
import { Button } from "antd";
import { PendingSave } from "../../interface";
import { formatTimestamp } from "../../utils/time";

interface PendingSaveProps {
  entry: PendingSave;
  onRetry: (taskId: number) => Promise<void>;
}

export function PendingSaveItem ({ entry, onRetry }: PendingSaveProps) {
  const [now, setNow] = useState(Date.now);
  const [retrying, setRetrying] = useState(false);
  const slowAt = entry.since + 3000;
  const failed = entry.status === 'failed';

  useEffect(() => {
    if (failed) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, slowAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [failed, slowAt]);

  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry(entry.taskId);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <section className="ui-panel" style={{ padding: 14, marginBottom: 8 }}>
      <div style={{ fontSize: 12, color: "var(--ink-2)" }}>录制于 {formatTimestamp(entry.taskId)}</div>
      <p role="status" style={{ margin: "6px 0" }}>
        {failed ? '保存到历史记录失败' : now >= slowAt ? '仍在保存，完成后会打开回放页…' : '正在保存录制…'}
      </p>
      {failed && (
        <>
          <p style={{ fontSize: 12, margin: "8px 0" }}>本次录制暂存在扩展中。请下载备份或重试保存。</p>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {entry.downloadUrl && <a href={entry.downloadUrl} download={entry.fileName}>下载备份</a>}
            <Button size="small" loading={retrying} onClick={retry}>重试保存</Button>
          </div>
        </>
      )}
    </section>
  );
}
