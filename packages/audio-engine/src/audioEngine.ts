import {
  INSTRUMENT_PROFILES,
  midiToFrequency,
  type InstrumentId,
} from '@music-sim/instrument-core';
import { Soundfont, SplendidGrandPiano } from 'smplr';

export type AudioLoadState = 'idle' | 'loading' | 'ready' | 'fallback';

interface ActiveSynthVoice {
  osc: OscillatorNode;
  subOsc?: OscillatorNode;
  gain: GainNode;
  filter: BiquadFilterNode;
}

interface ActiveSamplerVoice {
  stop: () => void;
}

/**
 * Low-latency synchronous-hot-path Web Audio engine supporting all 5 core instruments.
 * Eliminates async noteOn/noteOff race conditions so notes can NEVER stick.
 */
export class MusicSimAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;

  private activeInstrument: InstrumentId = 'piano';
  private transposeSemitones = 0;
  private loadStates: Record<InstrumentId, AudioLoadState> = {
    piano: 'idle',
    clarinet: 'idle',
    recorder: 'idle',
    flute: 'idle',
    saxophone: 'idle',
  };

  private pianoSampler: SplendidGrandPiano | null = null;
  private soundfontSamplers = new Map<InstrumentId, Soundfont>();

  private heldNotes = new Set<number>();
  private activeSamplerVoices = new Map<number, ActiveSamplerVoice>();
  private activeSynthVoices = new Map<number, ActiveSynthVoice>();
  private sustainedNotes = new Set<number>();

  private sustainActive = false;
  private breathPressure = 0.85;
  private masterVolume = 0.85;
  private reverbMix = 0.22;

  private onStateChange?: (instrument: InstrumentId, state: AudioLoadState) => void;

  constructor(onStateChange?: (instrument: InstrumentId, state: AudioLoadState) => void) {
    this.onStateChange = onStateChange;
  }

  public setTranspose(semitones: number): void {
    this.transposeSemitones = Math.max(-12, Math.min(12, Math.round(semitones)));
  }

  public getTranspose(): number {
    return this.transposeSemitones;
  }

  public getRecordingStream(): MediaStream | null {
    return this.recordDest?.stream ?? null;
  }

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;

      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 1 - this.reverbMix;

      this.wetGain = this.ctx.createGain();
      this.wetGain.gain.value = this.reverbMix;

      this.convolver = this.ctx.createConvolver();
      this.convolver.buffer = this.createRoomImpulse(this.ctx, 1.8, 2.5);

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;

      this.recordDest = this.ctx.createMediaStreamDestination();

      this.masterGain.connect(this.dryGain);
      this.masterGain.connect(this.convolver);
      this.convolver.connect(this.wetGain);

      this.dryGain.connect(this.compressor);
      this.wetGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);
      this.compressor.connect(this.recordDest);
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  public getLoadState(instrument: InstrumentId): AudioLoadState {
    return this.loadStates[instrument];
  }

  public getEstimatedLatencyMs(): number {
    if (!this.ctx) return 0;
    const base = (this.ctx.baseLatency ?? 0) + (this.ctx.outputLatency ?? 0);
    return Math.round(base * 1000);
  }

  public async setInstrument(instrument: InstrumentId): Promise<void> {
    if (this.activeInstrument !== instrument) {
      this.stopAll();
      this.activeInstrument = instrument;
    }
    await this.loadInstrument(instrument);
  }

  public async loadInstrument(instrument: InstrumentId): Promise<void> {
    if (this.loadStates[instrument] === 'ready' || this.loadStates[instrument] === 'loading') {
      return;
    }

    const ctx = await this.ensureContext();
    this.setLoadState(instrument, 'loading');

    try {
      if (instrument === 'piano') {
        const piano = new SplendidGrandPiano(ctx, {
          destination: this.masterGain ?? ctx.destination,
          volume: 105,
        });
        await piano.load;
        this.pianoSampler = piano;
      } else {
        const profile = INSTRUMENT_PROFILES[instrument];
        const sf = new Soundfont(ctx, {
          instrument: profile.soundfontName,
          destination: this.masterGain ?? ctx.destination,
          volume: 110,
        });
        await sf.load;
        this.soundfontSamplers.set(instrument, sf);
      }
      this.setLoadState(instrument, 'ready');
    } catch {
      this.setLoadState(instrument, 'fallback');
    }
  }

  public setMasterVolume(value: number): void {
    this.masterVolume = Math.max(0, Math.min(1, value));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.015);
    }
  }

  public setReverbMix(value: number): void {
    this.reverbMix = Math.max(0, Math.min(0.75, value));
    if (this.dryGain && this.wetGain && this.ctx) {
      this.dryGain.gain.setTargetAtTime(1 - this.reverbMix, this.ctx.currentTime, 0.02);
      this.wetGain.gain.setTargetAtTime(this.reverbMix, this.ctx.currentTime, 0.02);
    }
  }

  public setSustain(active: boolean): void {
    this.sustainActive = active;
    if (!active) {
      for (const midi of Array.from(this.sustainedNotes)) {
        this.releaseNoteImmediately(midi);
      }
      this.sustainedNotes.clear();
    }
  }

  public setBreath(pressure: number): void {
    this.breathPressure = Math.max(0, Math.min(1, pressure));
    if (!INSTRUMENT_PROFILES[this.activeInstrument].polyphonic && this.ctx) {
      for (const voice of this.activeSynthVoices.values()) {
        const targetGain = Math.max(0.001, this.breathPressure * 0.32);
        voice.gain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.025);
        voice.filter.frequency.setTargetAtTime(
          600 + this.breathPressure * 3400,
          this.ctx.currentTime,
          0.025
        );
      }
    }
  }

  /**
   * Synchronous fast-path noteOn: if AudioContext is already running, fires immediately with 0 async race.
   * If AudioContext is initializing, checks `heldNotes.has(midi)` after resume so a released note never sticks.
   */
  public noteOn(midi: number, velocity = 0.8): void {
    this.heldNotes.add(midi);
    if (!this.ctx || this.ctx.state !== 'running') {
      void this.ensureContext().then(() => {
        if (this.heldNotes.has(midi)) {
          this.triggerVoiceSync(midi, velocity);
        }
      });
      return;
    }
    this.triggerVoiceSync(midi, velocity);
  }

  public noteOff(midi: number): void {
    this.heldNotes.delete(midi);
    const profile = INSTRUMENT_PROFILES[this.activeInstrument];
    if (profile.polyphonic && this.sustainActive) {
      this.sustainedNotes.add(midi);
      return;
    }
    this.releaseNoteImmediately(midi);
  }

  public stopAll(): void {
    this.heldNotes.clear();
    for (const midi of Array.from(this.activeSamplerVoices.keys())) {
      this.releaseNoteImmediately(midi);
    }
    for (const midi of Array.from(this.activeSynthVoices.keys())) {
      this.releaseNoteImmediately(midi);
    }
    this.pianoSampler?.stop();
    for (const sf of this.soundfontSamplers.values()) {
      sf.stop();
    }
    this.sustainedNotes.clear();
  }

  public dispose(): void {
    this.stopAll();
    this.pianoSampler?.stop();
    for (const sf of this.soundfontSamplers.values()) {
      sf.stop();
    }
    this.soundfontSamplers.clear();
    void this.ctx?.close();
    this.ctx = null;
  }

  private triggerVoiceSync(midi: number, velocity: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const profile = INSTRUMENT_PROFILES[this.activeInstrument];
    const transposedMidi = Math.max(21, Math.min(108, midi + this.transposeSemitones));

    // Monophonic instruments cut all other active voices immediately
    if (!profile.polyphonic) {
      for (const activeMidi of Array.from(this.activeSamplerVoices.keys())) {
        if (activeMidi !== midi) this.releaseNoteImmediately(activeMidi);
      }
      for (const activeMidi of Array.from(this.activeSynthVoices.keys())) {
        if (activeMidi !== midi) this.releaseNoteImmediately(activeMidi);
      }
    }

    this.sustainedNotes.delete(midi);
    const effectiveVelocity = profile.polyphonic
      ? Math.max(0.15, Math.min(1, velocity))
      : Math.max(0.2, Math.min(1, velocity * Math.max(0.45, this.breathPressure)));

    const midiVelocity = Math.round(effectiveVelocity * 127);

    // Always clean any existing voice on this exact MIDI key before starting a new one
    this.releaseNoteImmediately(midi);

    if (this.activeInstrument === 'piano' && this.pianoSampler) {
      const stopFn = this.pianoSampler.start({
        note: transposedMidi,
        velocity: midiVelocity,
      });
      this.activeSamplerVoices.set(midi, { stop: () => stopFn() });
      return;
    }

    const sf = this.soundfontSamplers.get(this.activeInstrument);
    if (sf) {
      const stopFn = sf.start({
        note: transposedMidi,
        velocity: midiVelocity,
      });
      this.activeSamplerVoices.set(midi, { stop: () => stopFn() });
      return;
    }

    this.startSynthFallback(ctx, transposedMidi, effectiveVelocity, midi);
  }

  private releaseNoteImmediately(midi: number): void {
    const samplerVoice = this.activeSamplerVoices.get(midi);
    if (samplerVoice) {
      samplerVoice.stop();
      this.activeSamplerVoices.delete(midi);
    }

    const synthVoice = this.activeSynthVoices.get(midi);
    if (synthVoice && this.ctx) {
      const now = this.ctx.currentTime;
      synthVoice.gain.gain.cancelScheduledValues(now);
      synthVoice.gain.gain.setTargetAtTime(0.0001, now, 0.035);
      const stopTime = now + 0.14;
      try {
        synthVoice.osc.stop(stopTime);
        synthVoice.subOsc?.stop(stopTime);
      } catch {
        // already stopped
      }
      this.activeSynthVoices.delete(midi);
    }
  }

  private startSynthFallback(
    ctx: AudioContext,
    soundingMidi: number,
    velocity: number,
    voiceKey = soundingMidi
  ): void {
    this.releaseNoteImmediately(voiceKey);
    const freq = midiToFrequency(soundingMidi);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    let subOsc: OscillatorNode | undefined;

    switch (this.activeInstrument) {
      case 'piano':
        osc.type = 'triangle';
        subOsc = ctx.createOscillator();
        subOsc.type = 'sine';
        subOsc.frequency.value = freq * 2;
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1200 + velocity * 3200, now);
        filter.frequency.exponentialRampToValueAtTime(550, now + 1.2);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(velocity * 0.35, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(velocity * 0.12, now + 0.6);
        break;
      case 'clarinet':
        osc.type = 'square';
        filter.type = 'lowpass';
        filter.frequency.value = 1350;
        filter.Q.value = 2;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(velocity * 0.22, now + 0.04);
        break;
      case 'recorder':
        osc.type = 'sine';
        subOsc = ctx.createOscillator();
        subOsc.type = 'triangle';
        subOsc.frequency.value = freq * 2;
        filter.type = 'lowpass';
        filter.frequency.value = 2600;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(velocity * 0.28, now + 0.03);
        break;
      case 'flute':
        osc.type = 'sine';
        filter.type = 'bandpass';
        filter.frequency.value = freq * 1.5;
        filter.Q.value = 1.2;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(velocity * 0.32, now + 0.05);
        break;
      case 'saxophone':
        osc.type = 'sawtooth';
        filter.type = 'lowpass';
        filter.frequency.value = 1800 + velocity * 1400;
        filter.Q.value = 2.8;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(velocity * 0.26, now + 0.035);
        break;
    }

    osc.frequency.value = freq;
    osc.connect(filter);
    if (subOsc) {
      const subGain = ctx.createGain();
      subGain.gain.value = 0.25;
      subOsc.connect(subGain);
      subGain.connect(filter);
      subOsc.start(now);
    }

    filter.connect(gain);
    gain.connect(this.masterGain ?? ctx.destination);
    osc.start(now);

    this.activeSynthVoices.set(voiceKey, { osc, subOsc, gain, filter });
  }

  private createRoomImpulse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  private setLoadState(instrument: InstrumentId, state: AudioLoadState): void {
    this.loadStates[instrument] = state;
    this.onStateChange?.(instrument, state);
  }
}
