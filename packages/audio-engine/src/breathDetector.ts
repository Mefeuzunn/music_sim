/**
 * Real-time microphone breath / air-flow pressure detector for virtual woodwind instruments.
 * Computes normalized RMS energy (0..1) from microphone input so users can blow gently
 * to articulate clarinet, recorder, flute, and saxophone notes.
 */
export class MicrophoneBreathDetector {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private dataArray: Float32Array<ArrayBuffer> | null = null;
  private rafId: number | null = null;
  private smoothedPressure = 0;
  private active = false;

  public async start(
    onBreath: (pressure: number, isBlowing: boolean) => void,
    threshold = 0.06
  ): Promise<void> {
    if (this.active) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    const source = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.4;
    source.connect(this.analyser);

    this.dataArray = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.active = true;

    const tick = () => {
      if (!this.active || !this.analyser || !this.dataArray) return;
      this.analyser.getFloatTimeDomainData(this.dataArray);
      let sumSq = 0;
      for (let i = 0; i < this.dataArray.length; i++) {
        sumSq += this.dataArray[i] * this.dataArray[i];
      }
      const rms = Math.sqrt(sumSq / this.dataArray.length);
      const normalized = Math.min(1, rms * 4.5);
      this.smoothedPressure = this.smoothedPressure * 0.72 + normalized * 0.28;
      onBreath(this.smoothedPressure, this.smoothedPressure >= threshold);
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    this.active = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.analyser = null;
    this.smoothedPressure = 0;
  }
}
