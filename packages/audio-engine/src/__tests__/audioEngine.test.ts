import { describe, expect, it } from 'vitest';
import { detectPitchFromBuffer, encodeMidiFile, frequencyToTunerReading } from '../index';

describe('audio-engine DSP & MIDI export', () => {
  it('detects a pure 440 Hz (A4) sine wave accurately with YIN pitch detector', () => {
    const sampleRate = 44100;
    const buffer = new Float32Array(2048);
    for (let i = 0; i < buffer.length; i++) {
      buffer[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5;
    }

    const result = detectPitchFromBuffer(buffer, sampleRate);
    expect(result).not.toBeNull();
    expect(result!.frequencyHz).toBeCloseTo(440, 0);

    const reading = frequencyToTunerReading(result!.frequencyHz, result!.confidence);
    expect(reading.midi).toBe(69);
    expect(reading.noteName).toBe('A4');
    expect(reading.noteNameTr).toBe('La4');
    expect(Math.abs(reading.cents)).toBeLessThanOrEqual(3);
  });

  it('encodes valid Standard MIDI File (SMF Type 0) binary headers and track data', () => {
    const bytes = encodeMidiFile(
      [
        { type: 'noteOn', midi: 60, velocity: 0.8, timeMs: 0 },
        { type: 'noteOff', midi: 60, velocity: 0, timeMs: 500 },
      ],
      120
    );
    // "MThd" magic bytes
    expect(String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3])).toBe('MThd');
    // "MTrk" starts at offset 14
    expect(String.fromCharCode(bytes[14], bytes[15], bytes[16], bytes[17])).toBe('MTrk');
    expect(bytes.length).toBeGreaterThan(28);
  });
});
