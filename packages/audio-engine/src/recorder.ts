import type { InstrumentId } from '@music-sim/instrument-core';

export interface RecordedMidiEvent {
  type: 'noteOn' | 'noteOff';
  midi: number;
  velocity: number; // 0..1
  timeMs: number;
}

export interface RecordedTrack {
  id: string;
  name: string;
  instrument: InstrumentId;
  durationMs: number;
  events: RecordedMidiEvent[];
  audioBlobUrl?: string;
  createdAt: number;
}

/**
 * Encodes a sequence of RecordedMidiEvent into a valid Standard MIDI File (SMF Type 0) binary.
 */
export function encodeMidiFile(events: RecordedMidiEvent[], bpm = 120): Uint8Array {
  const ticksPerQuarter = 480;
  const msPerTick = 60000 / (bpm * ticksPerQuarter);

  const sorted = [...events].sort((a, b) => a.timeMs - b.timeMs);
  const trackBytes: number[] = [];

  // Set Tempo Meta Event (FF 51 03 tt tt tt)
  const usPerQuarter = Math.round(60000000 / bpm);
  trackBytes.push(
    0x00,
    0xff,
    0x51,
    0x03,
    (usPerQuarter >> 16) & 0xff,
    (usPerQuarter >> 8) & 0xff,
    usPerQuarter & 0xff
  );

  let lastTick = 0;
  for (const ev of sorted) {
    const tick = Math.max(lastTick, Math.round(ev.timeMs / msPerTick));
    const delta = tick - lastTick;
    lastTick = tick;

    writeVarLen(trackBytes, delta);
    if (ev.type === 'noteOn') {
      const vel = Math.max(1, Math.min(127, Math.round(ev.velocity * 127)));
      trackBytes.push(0x90, ev.midi & 0x7f, vel);
    } else {
      trackBytes.push(0x80, ev.midi & 0x7f, 0x00);
    }
  }

  // End of Track Meta Event (FF 2F 00)
  trackBytes.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64, // "MThd"
    0x00, 0x00, 0x00, 0x06, // header length = 6
    0x00, 0x00, // format 0
    0x00, 0x01, // 1 track
    (ticksPerQuarter >> 8) & 0xff,
    ticksPerQuarter & 0xff,
  ];

  const trackLen = trackBytes.length;
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b, // "MTrk"
    (trackLen >> 24) & 0xff,
    (trackLen >> 16) & 0xff,
    (trackLen >> 8) & 0xff,
    trackLen & 0xff,
  ];

  return new Uint8Array([...header, ...trackHeader, ...trackBytes]);
}

function writeVarLen(out: number[], value: number): void {
  let buffer = value & 0x7f;
  let v = value >> 7;
  while (v > 0) {
    buffer <<= 8;
    buffer |= (v & 0x7f) | 0x80;
    v >>= 7;
  }
  while (true) {
    out.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
}

/**
 * Dual MIDI + Audio Studio Recorder with multi-track playback support.
 */
export class StudioRecorder {
  private recording = false;
  private startTime = 0;
  private events: RecordedMidiEvent[] = [];
  private instrument: InstrumentId = 'piano';

  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private playbackTimers: number[] = [];

  public isRecording(): boolean {
    return this.recording;
  }

  public start(instrument: InstrumentId, audioStream?: MediaStream | null): void {
    if (this.recording) return;
    this.recording = true;
    this.instrument = instrument;
    this.startTime = performance.now();
    this.events = [];
    this.audioChunks = [];

    if (audioStream && typeof MediaRecorder !== 'undefined') {
      try {
        this.mediaRecorder = new MediaRecorder(audioStream);
        this.mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) this.audioChunks.push(e.data);
        };
        this.mediaRecorder.start(100);
      } catch {
        this.mediaRecorder = null;
      }
    }
  }

  public recordNoteOn(midi: number, velocity: number): void {
    if (!this.recording) return;
    this.events.push({
      type: 'noteOn',
      midi,
      velocity,
      timeMs: performance.now() - this.startTime,
    });
  }

  public recordNoteOff(midi: number): void {
    if (!this.recording) return;
    this.events.push({
      type: 'noteOff',
      midi,
      velocity: 0,
      timeMs: performance.now() - this.startTime,
    });
  }

  public async stop(trackName?: string): Promise<RecordedTrack> {
    const durationMs = Math.max(0, Math.round(performance.now() - this.startTime));
    this.recording = false;

    let audioBlobUrl: string | undefined;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      audioBlobUrl = await new Promise<string | undefined>((resolve) => {
        const mr = this.mediaRecorder!;
        mr.onstop = () => {
          if (this.audioChunks.length > 0) {
            const blob = new Blob(this.audioChunks, { type: mr.mimeType || 'audio/webm' });
            resolve(URL.createObjectURL(blob));
          } else {
            resolve(undefined);
          }
        };
        mr.stop();
      });
    }
    this.mediaRecorder = null;

    return {
      id: `trk_${Date.now()}`,
      name: trackName ?? `Kayıt (${this.instrument})`,
      instrument: this.instrument,
      durationMs,
      events: [...this.events],
      audioBlobUrl,
      createdAt: Date.now(),
    };
  }

  public playTrack(
    track: RecordedTrack,
    callbacks: {
      onNoteOn: (midi: number, velocity: number) => void;
      onNoteOff: (midi: number) => void;
      onComplete?: () => void;
    }
  ): void {
    this.stopPlayback();
    for (const ev of track.events) {
      const id = window.setTimeout(() => {
        if (ev.type === 'noteOn') callbacks.onNoteOn(ev.midi, ev.velocity);
        else callbacks.onNoteOff(ev.midi);
      }, ev.timeMs);
      this.playbackTimers.push(id);
    }
    const endId = window.setTimeout(() => {
      callbacks.onComplete?.();
    }, track.durationMs + 150);
    this.playbackTimers.push(endId);
  }

  public stopPlayback(): void {
    for (const id of this.playbackTimers) {
      clearTimeout(id);
    }
    this.playbackTimers = [];
  }
}
