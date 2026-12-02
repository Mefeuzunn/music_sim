import { describe, expect, it } from 'vitest';
import {
  FINGER_BIT,
  FingeringDebouncer,
  INSTRUMENT_LIST,
  INSTRUMENT_PROFILES,
  midiToFrequency,
  midiToNoteInfo,
  parseMidiMessage,
  resolveWoodwindFingering,
} from '../index';

describe('instrument-core', () => {
  it('defines all 5 core target instruments', () => {
    expect(INSTRUMENT_LIST.map((i) => i.id)).toEqual([
      'piano',
      'clarinet',
      'recorder',
      'flute',
      'saxophone',
    ]);
    expect(INSTRUMENT_PROFILES.piano.polyphonic).toBe(true);
    expect(INSTRUMENT_PROFILES.clarinet.polyphonic).toBe(false);
  });

  it('converts MIDI notes to accurate frequencies and Turkish/English names', () => {
    expect(midiToFrequency(69)).toBeCloseTo(440, 2);
    const c4 = midiToNoteInfo(60);
    expect(c4.name).toBe('C4');
    expect(c4.nameTr).toBe('Do4');
    expect(c4.isSharp).toBe(false);
  });

  it('resolves clarinet register key jump (twelfth = +19 semitones)', () => {
    const { THUMB, L1, L2, L3, R1, R2, R3, OCTAVE } = FINGER_BIT;
    const lowMask = THUMB | L1 | L2 | L3 | R1 | R2 | R3;
    const highMask = OCTAVE | lowMask;
    const lowMidi = resolveWoodwindFingering('clarinet', lowMask);
    const highMidi = resolveWoodwindFingering('clarinet', highMask);
    expect(lowMidi).toBe(58);
    expect(highMidi).toBe(77);
    expect((highMidi ?? 0) - (lowMidi ?? 0)).toBe(19);
  });

  it('resolves flute, recorder, and saxophone fingering masks', () => {
    const { THUMB, L1, L2, L3, OCTAVE } = FINGER_BIT;
    expect(resolveWoodwindFingering('recorder', THUMB | L1 | L2 | L3)).toBe(79); // G5
    expect(resolveWoodwindFingering('flute', THUMB | L1 | L2 | L3)).toBe(67); // G4
    expect(resolveWoodwindFingering('saxophone', L1 | L2 | L3)).toBe(58); // Bb3
    expect(resolveWoodwindFingering('saxophone', OCTAVE | L1 | L2 | L3)).toBe(70); // Bb4
  });

  it('debounces rapid finger mask transitions cleanly', () => {
    const debouncer = new FingeringDebouncer(20);
    expect(debouncer.update(3, 0)).toEqual({ changed: false, mask: 0 });
    expect(debouncer.update(3, 10)).toEqual({ changed: false, mask: 0 });
    expect(debouncer.update(3, 21)).toEqual({ changed: true, mask: 3 });
    expect(debouncer.update(3, 30)).toEqual({ changed: false, mask: 3 });
  });

  it('parses Web MIDI Note On/Off, CC64 Sustain, CC2 Breath, and Pitch Bend', () => {
    expect(parseMidiMessage(new Uint8Array([0x90, 60, 100]))).toEqual({
      kind: 'noteOn',
      midi: 60,
      velocity: 100 / 127,
    });
    expect(parseMidiMessage(new Uint8Array([0x90, 60, 0]))).toEqual({
      kind: 'noteOff',
      midi: 60,
    });
    expect(parseMidiMessage(new Uint8Array([0xb0, 64, 127]))).toEqual({
      kind: 'sustain',
      active: true,
    });
    expect(parseMidiMessage(new Uint8Array([0xb0, 2, 64]))).toEqual({
      kind: 'breath',
      pressure: 64 / 127,
    });
    expect(parseMidiMessage(new Uint8Array([0xe0, 0, 127]))).toEqual({
      kind: 'pitchBend',
      cents: 197,
    });
  });
});
