import { Flex } from "antd";
import React from "react";
import { TabItemComponent } from "./tab-item-component";
import { MediaType } from "../../interface";
import { MicSmallIcon, CameraSmallIcon, ScreenSmallIcon } from "../icons";

interface MediaTypeTabComponentProps {
  mediaType: MediaType;
  onSelectChange: (meidaType: MediaType) => void;
}

export const MediaTypeTabComponent: React.FC<MediaTypeTabComponentProps> = (props: MediaTypeTabComponentProps) => {
  return (
    <Flex style={{ marginLeft: "20px", position: "absolute" }} gap={"small"}>
      <TabItemComponent
        onClick={() => props.onSelectChange(MediaType.Audio)}
        icon={<MicSmallIcon />}
        checked={props.mediaType === MediaType.Audio}
      />
      <TabItemComponent
        onClick={() => props.onSelectChange(MediaType.Camera)}
        icon={<CameraSmallIcon />}
        checked={props.mediaType === MediaType.Camera}
      />
      <TabItemComponent
        onClick={() => props.onSelectChange(MediaType.Screen)}
        icon={<ScreenSmallIcon />}
        checked={props.mediaType === MediaType.Screen}
      />
    </Flex>
  );
};
