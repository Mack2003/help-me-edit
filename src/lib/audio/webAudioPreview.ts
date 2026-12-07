import type { AudioEditPipelineConfig } from "./audioEffects";

/**
 * Lightweight real-time Web Audio live FX graph attached to an HTMLMediaElement
 * so users hear EQ, Gain, High/Low-pass, Compression, and Speed adjustments
 * non-destructively with zero latency prior to FFmpeg WASM export.
 */
export class WebAudioLivePreviewController {
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private bass: BiquadFilterNode | null = null;
  private mid: BiquadFilterNode | null = null;
  private treble: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private gainNode: GainNode | null = null;
  private connectedElement: HTMLMediaElement | null = null;

  attach(element: HTMLMediaElement): boolean {
    if (typeof window === "undefined" || typeof AudioContext === "undefined") {
      return false;
    }
    if (this.connectedElement === element && this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    }

    this.dispose();

    try {
      const ctx = new AudioContext();
      const source = ctx.createMediaElementSource(element);
      const highpass = ctx.createBiquadFilter();
      highpass.type = "highpass";
      highpass.frequency.value = 10;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.value = 22000;

      const bass = ctx.createBiquadFilter();
      bass.type = "lowshelf";
      bass.frequency.value = 110;

      const mid = ctx.createBiquadFilter();
      mid.type = "peaking";
      mid.frequency.value = 1000;
      mid.Q.value = 1.0;

      const treble = ctx.createBiquadFilter();
      treble.type = "highshelf";
      treble.frequency.value = 6000;

      const compressor = ctx.createDynamicsCompressor();
      const gain = ctx.createGain();

      source
        .connect(highpass)
        .connect(lowpass)
        .connect(bass)
        .connect(mid)
        .connect(treble)
        .connect(compressor)
        .connect(gain)
        .connect(ctx.destination);

      this.ctx = ctx;
      this.sourceNode = source;
      this.highpass = highpass;
      this.lowpass = lowpass;
      this.bass = bass;
      this.mid = mid;
      this.treble = treble;
      this.compressor = compressor;
      this.gainNode = gain;
      this.connectedElement = element;
      return true;
    } catch {
      return false;
    }
  }

  applyConfig(config: AudioEditPipelineConfig, bypass: boolean): void {
    const el = this.connectedElement;
    if (el) {
      if (bypass) {
        el.playbackRate = 1;
        el.preservesPitch = true;
      } else {
        const pitchRatio =
          config.pitchSemitones !== 0 ? Math.pow(2, config.pitchSemitones / 12) : 1;
        el.playbackRate = Math.max(0.5, Math.min(2.0, config.speed || 1));
        el.preservesPitch = config.preservePitch && pitchRatio === 1;
      }
    }

    if (!this.ctx || !this.highpass || !this.lowpass || !this.bass || !this.mid || !this.treble || !this.compressor || !this.gainNode) {
      return;
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }

    const t = this.ctx.currentTime;
    if (bypass) {
      this.highpass.frequency.setTargetAtTime(10, t, 0.02);
      this.lowpass.frequency.setTargetAtTime(22000, t, 0.02);
      this.bass.gain.setTargetAtTime(0, t, 0.02);
      this.mid.gain.setTargetAtTime(0, t, 0.02);
      this.treble.gain.setTargetAtTime(0, t, 0.02);
      this.compressor.threshold.setTargetAtTime(0, t, 0.02);
      this.compressor.ratio.setTargetAtTime(1, t, 0.02);
      this.gainNode.gain.setTargetAtTime(1, t, 0.02);
      return;
    }

    this.highpass.frequency.setTargetAtTime(config.highpassHz > 0 ? config.highpassHz : 10, t, 0.02);
    this.lowpass.frequency.setTargetAtTime(config.lowpassHz > 0 ? config.lowpassHz : 22000, t, 0.02);
    this.bass.gain.setTargetAtTime(config.bassDb, t, 0.02);
    this.mid.gain.setTargetAtTime(config.midDb, t, 0.02);
    this.treble.gain.setTargetAtTime(config.trebleDb, t, 0.02);

    if (config.compressorMode === "none") {
      this.compressor.threshold.setTargetAtTime(0, t, 0.02);
      this.compressor.ratio.setTargetAtTime(1, t, 0.02);
    } else if (config.compressorMode === "vocal") {
      this.compressor.threshold.setTargetAtTime(-20, t, 0.02);
      this.compressor.ratio.setTargetAtTime(3.5, t, 0.02);
    } else if (config.compressorMode === "broadcast") {
      this.compressor.threshold.setTargetAtTime(-18, t, 0.02);
      this.compressor.ratio.setTargetAtTime(5, t, 0.02);
    } else {
      this.compressor.threshold.setTargetAtTime(-16, t, 0.02);
      this.compressor.ratio.setTargetAtTime(2.8, t, 0.02);
    }

    const linearGain = Math.pow(10, Math.max(-24, Math.min(24, config.gainDb)) / 20);
    this.gainNode.gain.setTargetAtTime(linearGain, t, 0.02);
  }

  dispose(): void {
    try {
      this.sourceNode?.disconnect();
      this.ctx?.close().catch(() => {});
    } catch {
      // ignore cleanup failures
    }
    this.ctx = null;
    this.sourceNode = null;
    this.highpass = null;
    this.lowpass = null;
    this.bass = null;
    this.mid = null;
    this.treble = null;
    this.compressor = null;
    this.gainNode = null;
    this.connectedElement = null;
  }
}
