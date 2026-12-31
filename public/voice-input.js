// Batch 16 kHz mono input in 80 ms packets. The output is intentionally silent.
class VoiceInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(1280);
    this.offset = 0;
  }
  process(inputs) {
    for (const v of inputs[0]?.[0] || []) {
      this.samples[this.offset++] = v;
      if (this.offset === this.samples.length) {
        this.port.postMessage(this.samples, [this.samples.buffer]);
        this.samples = new Float32Array(1280);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
