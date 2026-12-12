import type { MediaConstraints, MediaType } from "../interface";

export interface RecordingFormProps {
  onMediaTypeSelect: (type: MediaType) => void;
  onStart: (data: MediaConstraints) => void;
  starting: boolean;
}
