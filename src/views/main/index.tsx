import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "antd";
import { Cmd, MediaConstraints, MediaType, Message, RecorderState } from "../../interface";
import { SelectMediaComponents } from "../../components/select-media-components";
import { StopRecordComponent } from "../../components/stop-record-components";
import { AudioComponent } from "../../components/audio-component";
import { ScreenComponent } from "../../components/screen-components";
import { VideoComponent } from "../../components/video-components";
import { MediaErrorTip } from "../../components/media-error-tip";
import { PendingSaveItem } from "./pending-save";

export const MainPage: React.FC = () => {
  const [state, setState] = useState<RecorderState>();
  const latest = useRef<RecorderState | undefined>(undefined);
  const [selectType, setSelectType] = useState(MediaType.None);
  const [showNewForm, setShowNewForm] = useState(false);
  const [starting, setStarting] = useState(false);
  const startInFlight = useRef(false);
  const [stopping, setStopping] = useState<number>();
  const [error, setError] = useState('');

  const accept = useCallback((next: RecorderState) => {
    const previous = latest.current;
    if (previous && next.revision <= previous.revision) return;
    latest.current = next;
    setState(next);
    if (previous?.active?.taskId !== next.active?.taskId) {
      setSelectType(MediaType.None);
      setShowNewForm(false);
      setError('');
    }
  }, []);

  const send = useCallback(async (request: Message): Promise<Message | undefined> => {
    try {
      const response: Message | undefined = await chrome.runtime.sendMessage(request);
      if (response?.state) accept(response.state);
      if (!response?.state || response.message) {
        throw new Error(response?.message || '无法获取录制状态，请重试');
      }
      return response;
    } catch (reason) {
      if (request.cmd !== Cmd.Init || !latest.current) {
        setError(reason instanceof Error ? reason.message : '扩展暂时无响应，请重试');
      }
    }
  }, [accept]);

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) {
      setError('请通过扩展图标打开录制窗口');
      return;
    }
    const onMessage = (message: Message) => {
      if (message.cmd === Cmd.RecorderStateChanged && message.state) accept(message.state);
    };
    chrome.runtime.onMessage.addListener(onMessage);
    void send({ cmd: Cmd.Init });
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, [accept, send]);

  const start = async (data: MediaConstraints) => {
    if (startInFlight.current || latest.current?.active) return;
    startInFlight.current = true;
    setStarting(true);
    setError('');
    try {
      const response = await send({ cmd: Cmd.RequestMedia, data });
      const active = response?.state?.active;
      if (active && active.taskId === latest.current?.active?.taskId && !active.warning && !response?.warning && !latest.current?.pending.length) {
        window.close();
      }
    } finally {
      startInFlight.current = false;
      setStarting(false);
    }
  };

  const stop = async (taskId: number) => {
    setStopping(taskId);
    setError('');
    try {
      await send({ cmd: Cmd.StopRecord, taskId });
    } finally {
      setStopping(undefined);
    }
  };

  const retry = async (taskId: number) => {
    setError('');
    await send({ cmd: Cmd.RetrySave, taskId });
  };

  const select = (type: MediaType) => {
    if (startInFlight.current) return;
    setError('');
    setSelectType(type);
  };

  const formProps = { onMediaTypeSelect: select, starting, onStart: start };
  const pending = state?.pending ?? [];
  const active = state?.active;
  const recoveryOnly = !active && pending.length > 0 && !showNewForm;

  let view: React.ReactNode;
  if (!state) {
    view = <div style={{ padding: 18 }} role="status">
      {error ? <Button onClick={() => { setError(''); void send({ cmd: Cmd.Init }); }}>重试连接</Button> : '正在读取录制状态…'}
    </div>;
  } else if (active) {
    view = <StopRecordComponent key={active.taskId} startedAt={active.startedAt} warning={active.warning}
      stopping={stopping === active.taskId} onStop={() => void stop(active.taskId)} />;
  } else if (recoveryOnly) {
    view = <div style={{ padding: "0 22px 18px" }}><Button onClick={() => setShowNewForm(true)}>开始新录制</Button></div>;
  } else {
    switch (selectType) {
      case MediaType.Audio: view = <AudioComponent {...formProps} />; break;
      case MediaType.Camera: view = <VideoComponent {...formProps} />; break;
      case MediaType.Screen: view = <ScreenComponent {...formProps} />; break;
      default: view = <SelectMediaComponents onSelect={select} />;
    }
  }

  return <main style={{ width: 471, maxHeight: 600, overflowY: "auto" }}>
    {active && view}
    {error && <div role="alert" style={{ margin: "0 22px 12px" }}><MediaErrorTip message={error} /></div>}
    {pending.length > 0 && <div style={{ padding: "16px 22px 8px" }}>
      {pending.map(entry => <PendingSaveItem key={entry.taskId} entry={entry} onRetry={retry} />)}
    </div>}
    {!active && view}
  </main>;
};
