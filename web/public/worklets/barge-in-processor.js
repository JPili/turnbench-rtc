class TurnBenchBargeInProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._thresholdRms = 0.035;
    this._ttsSpeaking = false;
    this._bargeInArmedAtAudioMs = 0;
    this._bargeInTriggered = false;
    this._quantumCount = 0;
    this._lastFrameAudioMs = 0;
    this._accumSamples = 0;
    this._accumEnergy = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "set-threshold" && typeof msg.thresholdRms === "number") {
        this._thresholdRms = Math.max(0.005, Math.min(0.8, msg.thresholdRms));
      } else if (msg.type === "tts-state") {
        this._ttsSpeaking = Boolean(msg.speaking);
        if (this._ttsSpeaking) {
          this._bargeInTriggered = false;
          this._bargeInArmedAtAudioMs = currentTime * 1000;
        }
      } else if (msg.type === "arm-barge-in") {
        this._ttsSpeaking = true;
        this._bargeInTriggered = false;
        this._bargeInArmedAtAudioMs = currentTime * 1000;
      }
    };
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    const nowAudioMs = currentTime * 1000;
    const frameDeltaMs =
      this._lastFrameAudioMs > 0 ? nowAudioMs - this._lastFrameAudioMs : 0;
    this._lastFrameAudioMs = nowAudioMs;
    this._quantumCount += 1;

    let sumSq = 0;
    let samples = 0;
    if (input && input.length > 0 && input[0]) {
      const ch0 = input[0];
      samples = ch0.length;
      for (let i = 0; i < ch0.length; i++) {
        const s = ch0[i];
        sumSq += s * s;
        if (output && output[0]) {
          output[0][i] = s;
        }
      }
    }

    const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
    this._accumEnergy += sumSq;
    this._accumSamples += samples;

    if (this._ttsSpeaking && !this._bargeInTriggered && rms >= this._thresholdRms) {
      this._bargeInTriggered = true;
      this._ttsSpeaking = false;
      const rawDelay = Math.max(
        0.5,
        nowAudioMs - (this._bargeInArmedAtAudioMs || nowAudioMs),
      );
      this.port.postMessage({
        type: "barge-in",
        rms,
        frameDeltaMs,
        detectedAtAudioMs: nowAudioMs,
        interruptLatencyMs: Number(rawDelay.toFixed(2)),
        quantumCount: this._quantumCount,
      });
    }

    // Emit bounded telemetry roughly every 8 quanta (~21.3ms at 48kHz)
    if (this._quantumCount % 8 === 0) {
      const windowRms =
        this._accumSamples > 0
          ? Math.sqrt(this._accumEnergy / this._accumSamples)
          : 0;
      const dbFs =
        windowRms > 1e-6 ? 20 * Math.log10(windowRms) : -96;
      this.port.postMessage({
        type: "frame-metrics",
        rms: Number(windowRms.toFixed(5)),
        dbFs: Number(dbFs.toFixed(1)),
        frameDeltaMs: Number(frameDeltaMs.toFixed(2)),
        speechActive: windowRms >= this._thresholdRms,
        sampleRate,
        quantumCount: this._quantumCount,
      });
      this._accumEnergy = 0;
      this._accumSamples = 0;
    }

    return true;
  }
}

registerProcessor("turnbench-barge-in-processor", TurnBenchBargeInProcessor);
