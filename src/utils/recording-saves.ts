import { AudioFormat, Cmd, MediaFormat, MediaType, PendingSave } from "../interface";
import { captureCover } from ".";
import { convertBlobToWav } from "./audio-recorder";
import { formatTimestamp } from "./time";
import { VideoSliceDB } from "./video-slice-db";

interface RecordingFile {
  blob: Blob;
  type: MediaType;
  format: MediaFormat;
  cover?: Blob;
}

interface SaveEntry {
  state: PendingSave;
  file?: RecordingFile;
}

/** Offscreen 持有待保存的文件，popup 只接收状态和失败后可下载的 URL。 */
export class RecordingSaves {
  private readonly entries = new Map<number, SaveEntry>();
  private readonly db = new VideoSliceDB();

  constructor (private readonly onChange: () => void) {}

  list (): PendingSave[] {
    return Array.from(this.entries.values(), entry => ({ ...entry.state }));
  }

  begin (taskId: number): void {
    if (this.entries.has(taskId)) return;
    this.entries.set(taskId, { state: { taskId, status: 'saving', since: Date.now() } });
    this.onChange();
  }

  async complete (taskId: number, type: MediaType, blob: Blob, format: MediaFormat, targetFormat?: AudioFormat): Promise<void> {
    const entry = this.entries.get(taskId);
    if (!entry || entry.file) return;
    const file: RecordingFile = { blob, format, type };
    entry.file = file;
    if (type !== MediaType.Audio) {
      file.cover = await captureCover(blob).catch(() => undefined);
    } else if (targetFormat === AudioFormat.WAV) {
      const wav = await convertBlobToWav(blob);
      if (wav) {
        file.blob = wav;
        file.format = AudioFormat.WAV;
      }
    }
    await this.write(entry, file);
  }

  retry (taskId: number): void {
    const entry = this.entries.get(taskId);
    if (!entry?.file || entry.state.status !== 'failed') return;
    entry.state.status = 'saving';
    entry.state.since = Date.now();
    this.onChange();
    void this.write(entry, entry.file);
  }

  private async write (entry: SaveEntry, file: RecordingFile): Promise<void> {
    const state = entry.state;
    try {
      await this.db.insertData(file.blob, state.taskId, file.type, file.cover, file.format);
    } catch {
      state.status = 'failed';
      if (!state.downloadUrl) {
        state.downloadUrl = URL.createObjectURL(file.blob);
        state.fileName = `${formatTimestamp(state.taskId)}.${file.format}`;
      }
      this.onChange();
      return;
    }

    this.entries.delete(state.taskId);
    const downloadUrl = state.downloadUrl;
    if (downloadUrl) {
      // 重试期间可能已点击下载，给浏览器留出开始读取文件的时间。
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60000);
    }
    this.onChange();
    void chrome.runtime.sendMessage({ cmd: Cmd.RecordSaved, taskId: state.taskId }).catch(() => {});
  }
}
