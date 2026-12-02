import { midiToNoteInfo } from '@music-sim/instrument-core';

export interface TunerReading {
  frequencyHz: number;
  midi: number;
  noteName: string;
  noteNameTr: string;
  /** Deviation from exact equal-temperament pitch (-50 to +50 cents) */
  cents: number;
  confidence: number;
}

/**
 * Pure autocorrelation / YIN-inspired pitch estimator for monophonic instruments
 * (clarinet, recorder, flute, saxophone, and single piano notes).
 */
export function detectPitchFromBuffer(
  buffer: Float32Array,
  sampleRate: number,
  minFreq = 65,
  maxFreq = 2100
): { frequencyHz: number; confidence: number } | null {
  // Check signal energy (silence gate)
  let rms = 0;
  for (let i = 0; i < buffer.length; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / buffer.length);
  if (rms < 0.012) return null;

  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxLag = Math.min(Math.floor(buffer.length / 2), Math.floor(sampleRate / minFreq));
  if (maxLag <= minLag) return null;

  // YIN difference function + cumulative mean normalized difference (CMND)
  const diff = new Float32Array(maxLag + 1);
  for (let tau = minLag; tau <= maxLag; tau++) {
    let sum = 0;
    for (let i = 0; i < maxLag; i++) {
      const d = buffer[i] - buffer[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  let runningSum = 0;
  let bestTau = -1;
  let bestCmnd = 1;
  const threshold = 0.16;

  for (let tau = minLag; tau <= maxLag; tau++) {
    runningSum += diff[tau];
    const cmnd = runningSum > 0 ? (diff[tau] * (tau - minLag + 1)) / runningSum : 1;
    if (cmnd < threshold) {
      // Find local minimum
      while (tau + 1 <= maxLag && diff[tau + 1] < diff[tau]) {
        tau++;
      }
      bestTau = tau;
      bestCmnd = cmnd;
      break;
    }
    if (cmnd < bestCmnd) {
      bestCmnd = cmnd;
      bestTau = tau;
    }
  }

  if (bestTau <= 0 || bestCmnd > 0.35) return null;

  // Parabolic interpolation for sub-sample accuracy
  let betterTau = bestTau;
  if (bestTau > minLag && bestTau < maxLag) {
    const s0 = diff[bestTau - 1];
    const s1 = diff[bestTau];
    const s2 = diff[bestTau + 1];
    const denom = 2 * s1 - s2 - s0;
    if (Math.abs(denom) > 1e-6) {
      betterTau = bestTau + (s2 - s0) / (2 * denom);
    }
  }

  const frequencyHz = sampleRate / betterTau;
  if (frequencyHz < minFreq || frequencyHz > maxFreq) return null;

  return {
    frequencyHz,
    confidence: Math.max(0, Math.min(1, 1 - bestCmnd)),
  };
}

export function frequencyToTunerReading(
  frequencyHz: number,
  confidence: number
): TunerReading {
  const exactMidi = 69 + 12 * Math.log2(frequencyHz / 440);
  const nearestMidi = Math.round(exactMidi);
  const cents = Math.round((exactMidi - nearestMidi) * 100);
  const info = midiToNoteInfo(nearestMidi);
  return {
    frequencyHz: Number(frequencyHz.toFixed(1)),
    midi: nearestMidi,
    noteName: info.name,
    noteNameTr: info.nameTr,
    cents,
    confidence: Number(confidence.toFixed(2)),
  };
}

/**
 * Real-time microphone chromatic tuner (serves both Faz 5 Studio Tuner and Faz 7 Physical Instrument Lessons).
 */
export class ChromaticTuner {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private buffer: Float32Array<ArrayBuffer> | null = null;
  private rafId: number | null = null;
  private running = false;

  public async start(onReading: (reading: TunerReading | null) => void): Promise<void> {
    if (this.running) return;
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
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    src.connect(this.analyser);

    this.buffer = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.running = true;

    const tick = () => {
      if (!this.running || !this.analyser || !this.buffer || !this.ctx) return;
      this.analyser.getFloatTimeDomainData(this.buffer);
      const result = detectPitchFromBuffer(this.buffer, this.ctx.sampleRate);
      onReading(result ? frequencyToTunerReading(result.frequencyHz, result.confidence) : null);
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.analyser = null;
  }
}
