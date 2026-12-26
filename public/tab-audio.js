// Output stays silent: never feed the captured tab back into itself.
class TabAudio extends AudioWorkletProcessor {
  constructor() {
    super();
    this.offset = 0;
    this.pcm = new Float32Array(1024);
  }
  process(inputs, outputs) {
    const input = inputs[0]?.[0];
    const length = outputs[0][0].length;
    for (let i = 0; i < length; i++) {
      this.pcm[this.offset++] = input?.[i] ?? 0;
      if (this.offset === this.pcm.length) {
        this.port.postMessage(
          { frame: currentFrame + i + 1 - this.offset, pcm: this.pcm },
          [this.pcm.buffer],
        );
        this.pcm = new Float32Array(1024);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("uta-tab-audio", TabAudio);
