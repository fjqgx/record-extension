import React, { useEffect, useState } from "react";
import { Cmd, MediaType, Message } from "../../interface";
import { SelectMediaComponents } from "../../components/select-media-components";
import { StopRecordComponent } from "../../components/stop-record-components";
import { AudioComponent } from "../../components/audio-component";
import { ScreenComponent } from "../../components/screen-components";
import { VideoComponent } from "../../components/video-components";
import { sendExtensionMessage } from "../../utils";


export const MainPage: React.FC = () => {

  const [isRecording, setIsRecording] = useState(false);
  const [selectType, setSelectType] = useState(MediaType.None);
  const [recordTime, setRecordTime] = useState(0);

  const onSelect = (type: MediaType) => {
    setSelectType(type);
  }

  useEffect(() => {
    sendExtensionMessage(Cmd.Init).then((message: Message) => {
      if (message && message.recordTime && message.recordTime > 0) {
        setIsRecording(true);
        setRecordTime(message.recordTime);
      }
    }).catch(() => {
      // 后台未就绪时保持首页，不影响后续操作
    });
  }, []);

  const onMediaTypeSelect = (type: MediaType) => {
    setSelectType(type);
  }

  return isRecording ? 
    <StopRecordComponent recordTime={recordTime} /> : (selectType === MediaType.None ? 
    <SelectMediaComponents onSelect={onSelect} /> : (selectType === MediaType.Audio ? 
    <AudioComponent onMediaTypeSelect={onMediaTypeSelect} /> : (selectType === MediaType.Camera ? 
    <VideoComponent onMediaTypeSelect={onMediaTypeSelect} /> : 
    <ScreenComponent onMediaTypeSelect={onMediaTypeSelect} />)));
};
