/**
 * High-precision Web Audio lookahead metronome (Chris Wilson scheduling pattern).
 * Guarantees rock-solid musical timing independent of main-thread UI renders.
 */
export class StudioMetronome {
  private ctx: AudioContext | null = null;
  private timerId: number | null = null;
  private bpm = 100;
  private beatsPerMeasure = 4;
  private currentBeat = 0;
  private nextNoteTime = 0;
  private running = false;
  private volume = 0.55;
  private onBeat?: (beatIndex: number, isAccent: boolean) => void;

  private readonly lookaheadMs = 25;
  private readonly scheduleAheadSec = 0.1;

  constructor(onBeat?: (beatIndex: number, isAccent: boolean) => void) {
    this.onBeat = onBeat;
  }

  public setBpm(bpm: number): void {
    this.bpm = Math.max(40, Math.min(240, Math.round(bpm)));
  }

  public setBeatsPerMeasure(beats: number): void {
    this.beatsPerMeasure = Math.max(2, Math.min(12, Math.round(beats)));
    this.currentBeat = 0;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  public isRunning(): boolean {
    return this.running;
  }

  public start(audioContext: AudioContext): void {
    if (this.running) return;
    this.ctx = audioContext;
    this.currentBeat = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.running = true;
    this.timerId = window.setInterval(() => this.scheduler(), this.lookaheadMs);
  }

  public stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.currentBeat = 0;
  }

  private scheduler(): void {
    if (!this.ctx || !this.running) return;
    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadSec) {
      const beatIndex = this.currentBeat;
      const isAccent = beatIndex === 0;
      this.scheduleClick(this.nextNoteTime, isAccent);

      const delayMs = Math.max(0, (this.nextNoteTime - this.ctx.currentTime) * 1000);
      window.setTimeout(() => {
        if (this.running) this.onBeat?.(beatIndex, isAccent);
      }, delayMs);

      const secondsPerBeat = 60.0 / this.bpm;
      this.nextNoteTime += secondsPerBeat;
      this.currentBeat = (this.currentBeat + 1) % this.beatsPerMeasure;
    }
  }

  private scheduleClick(time: number, isAccent: boolean): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAccent ? 1320 : 880, time);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 660 : 440, time + 0.03);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(this.volume * (isAccent ? 0.45 : 0.28), time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(time);
    osc.stop(time + 0.05);
  }
}
