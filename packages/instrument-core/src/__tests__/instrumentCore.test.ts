import { describe, expect, it } from 'vitest';
import {
  FINGER_BIT,
  FingeringDebouncer,
  INSTRUMENT_LIST,
  INSTRUMENT_PROFILES,
  midiToFrequency,
  midiToNoteInfo,
  parseMidiMessage,
  resolveWoodwindEntry,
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

  it('resolves authentic Bb clarinet Chalumeau + Clarion twelfth (+19 semitones) jump', () => {
    const { THUMB, L1, L2, L3, R1, R2, R3, OCTAVE } = FINGER_BIT;
    const lowMask = THUMB | L1 | L2 | L3 | R1 | R2 | R3;
    const highMask = OCTAVE | lowMask;
    const lowEntry = resolveWoodwindEntry('clarinet', lowMask);
    const highEntry = resolveWoodwindEntry('clarinet', highMask);
    expect(lowEntry?.concertMidi).toBe(53); // Concert F3 (Written G3)
    expect(lowEntry?.writtenMidi).toBe(55);
    expect(highEntry?.concertMidi).toBe(72); // Concert C5 (Written D5)
    expect((highEntry?.concertMidi ?? 0) - (lowEntry?.concertMidi ?? 0)).toBe(19);
  });

  it('resolves authentic Baroque recorder, Boehm flute, and Eb alto saxophone fingerings', () => {
    const { THUMB, L1, L2, L3, R1, R2, R3, OCTAVE } = FINGER_BIT;
    // Recorder all 6 + thumb = C5 (72)
    expect(resolveWoodwindFingering('recorder', THUMB | L1 | L2 | L3 | R1 | R2 | R3)).toBe(72);
    expect(resolveWoodwindFingering('recorder', THUMB | L1 | L2 | L3)).toBe(79); // G5
    // Flute top 3 + thumb = G4 (67)
    expect(resolveWoodwindFingering('flute', THUMB | L1 | L2 | L3)).toBe(67);
    // Alto Saxophone top 3 = Written G4 (67), Concert Bb3 (58)
    const saxG = resolveWoodwindEntry('saxophone', L1 | L2 | L3);
    expect(saxG?.concertMidi).toBe(58);
    expect(saxG?.writtenMidi).toBe(67);
    expect(resolveWoodwindFingering('saxophone', OCTAVE | L1 | L2 | L3)).toBe(70); // Concert Bb4
    // Idle mask 0 must never produce a ghost note
    expect(resolveWoodwindFingering('clarinet', 0)).toBeNull();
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
