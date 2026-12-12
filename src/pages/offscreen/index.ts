import { Cmd, Message } from "../../interface";
import { RecordManager } from "../../utils/record-manager";

const recorder = new RecordManager();

chrome.runtime.onMessage.addListener((message: Message, _sender, respond) => {
  switch (message.cmd) {
    case Cmd.RequestMedia:
      recorder.requestMedia(message).then(respond, respond);
      return true;

    case Cmd.StopRecord:
      recorder.stopRecord(message.taskId);
      break;

    case Cmd.RetrySave:
      if (message.taskId !== undefined) recorder.retrySave(message.taskId);
      break;

    case Cmd.GetRecorderState:
      break;

    default:
      return;
  }
  respond({ cmd: message.cmd, state: recorder.getState() });
});
