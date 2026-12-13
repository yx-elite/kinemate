// The browser runs this in its sound thread. It turns the microphone's sound into 16,000 samples
// a second, which every speech model takes, and posts them to the page a tenth of a second at a
// time. A browser that records at 48,000 a second gets the average of each 3 samples: averaging
// also takes out the high sounds that would otherwise come back as noise.
class VoiceCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    // `sampleRate` is the rate the browser records at, given to every sound thread.
    this.step = sampleRate / options.processorOptions.rate;
    this.size = options.processorOptions.rate / 10;
    this.chunk = new Float32Array(this.size);
    this.filled = 0;
    this.sum = 0;
    this.count = 0;
    this.gone = 0;
  }

  process(inputs) {
    const sound = inputs[0]?.[0];
    if (!sound) return true;
    for (const sample of sound) {
      this.sum += sample;
      this.count += 1;
      this.gone += 1;
      if (this.gone < this.step) continue;
      this.chunk[this.filled++] = this.sum / this.count;
      this.sum = 0;
      this.count = 0;
      this.gone -= this.step;
      if (this.filled === this.size) {
        // Handed over, not copied: the chunk sent is empty here after, so the next one is new.
        this.port.postMessage(this.chunk, [this.chunk.buffer]);
        this.chunk = new Float32Array(this.size);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("voice-capture", VoiceCapture);
