/**
 * 音频混音器：把多条独立音轨（屏幕系统声 + 麦克风）合成一条，供 MediaRecorder 录制。
 *
 * 为什么必须混音：MediaRecorder 对同一 MediaStream 里多条音轨的处理在不同 Chrome
 * 版本行为不一致，可能只录到其中一条；混成一条轨是最稳妥的做法。
 *
 * 关键点：混音图只连 MediaStreamAudioDestinationNode，绝不连 context.destination，
 * 否则采集的声音会从扬声器回放并与麦克风形成电子啸叫。
 */
export class AudioMixer {
  private context?: AudioContext;
  private sourceNodes: MediaStreamAudioSourceNode[] = [];
  private gainNodes: GainNode[] = [];
  private destination?: MediaStreamAudioDestinationNode;
  private outputTrack?: MediaStreamTrack;
  /** 输入轨（屏幕音轨 + 麦克风轨）：不在合成流里，必须由此处负责停止 */
  private inputTracks: MediaStreamTrack[] = [];

  /**
   * 把多条音轨混成一条。
   * @param tracks 输入音轨（可为空）
   * @param gains 每条轨的增益，缺省 1；用于平衡系统声与麦克风音量
   * @returns 混合后的单条音轨；无音轨返回 null；仅一条时原样返回
   */
  mix (tracks: MediaStreamTrack[], gains?: number[]): MediaStreamTrack | null {
    const valid: MediaStreamTrack[] = tracks.filter((track: MediaStreamTrack) => track && track.readyState === 'live');
    if (!valid.length) {
      return null;
    }
    this.inputTracks = valid;

    // 只有一条音轨时无需建 AudioContext：直接用原轨，省一层开销与潜在采样率转换
    if (valid.length === 1) {
      return valid[0];
    }

    const context: AudioContext = new AudioContext();
    this.context = context;
    this.destination = context.createMediaStreamDestination();
    valid.forEach((track: MediaStreamTrack, index: number) => {
      const source: MediaStreamAudioSourceNode = context.createMediaStreamSource(new MediaStream([track]));
      const gain: GainNode = context.createGain();
      gain.gain.value = gains?.[index] ?? 1;
      source.connect(gain);
      // 只接混音输出节点，不接 context.destination，避免回放形成啸叫
      gain.connect(this.destination as MediaStreamAudioDestinationNode);
      this.sourceNodes.push(source);
      this.gainNodes.push(gain);
    });

    // offscreen 文档里 AudioContext 可能被挂起，显式恢复；失败不影响录制本身
    context.resume().catch(() => {});

    this.outputTrack = this.destination.stream.getAudioTracks()[0];
    return this.outputTrack ?? null;
  }

  /**
   * 彻底释放：断开混音图、关闭 AudioContext、停止输入轨与输出轨。
   * 幂等，可重复调用。
   */
  dispose (): void {
    this.sourceNodes.forEach((node: MediaStreamAudioSourceNode) => {
      try { node.disconnect(); } catch (_) { /* 已断开 */ }
    });
    this.gainNodes.forEach((node: GainNode) => {
      try { node.disconnect(); } catch (_) { /* 已断开 */ }
    });
    this.sourceNodes = [];
    this.gainNodes = [];
    this.destination = undefined;

    if (this.outputTrack) {
      try { this.outputTrack.stop(); } catch (_) { /* 已停止 */ }
      this.outputTrack = undefined;
    }
    if (this.context) {
      this.context.close().catch(() => {});
      this.context = undefined;
    }
    // 麦克风轨不在合成流里，必须主动停，否则浏览器麦克风占用不释放
    this.inputTracks.forEach((track: MediaStreamTrack) => {
      try { track.stop(); } catch (_) { /* 已停止 */ }
    });
    this.inputTracks = [];
  }
}
