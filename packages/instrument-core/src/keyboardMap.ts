import { FINGER_BIT } from './fingeringEngine';

/**
 * Standard 2-octave computer keyboard layout for Piano and Woodwind Easy Mode.
 * Maps KeyboardEvent.code to semitone offset from baseMidi.
 */
export const KEYBOARD_NOTE_OFFSETS: Record<string, number> = {
  // Lower octave (C to B)
  KeyA: 0, // C
  KeyW: 1, // C#
  KeyS: 2, // D
  KeyE: 3, // D#
  KeyD: 4, // E
  KeyF: 5, // F
  KeyT: 6, // F#
  KeyG: 7, // G
  KeyY: 8, // G#
  KeyH: 9, // A
  KeyU: 10, // A#
  KeyJ: 11, // B
  // Upper octave (C+1 to E+1)
  KeyK: 12, // C5
  KeyO: 13, // C#5
  KeyL: 14, // D5
  KeyP: 15, // D#5
  Semicolon: 16, // E5
  Quote: 17, // F5
};

/**
 * Realistic woodwind finger key mapping on computer keyboard.
 * Hold finger keys to close holes; hold Space (or blow into mic) to sound the note.
 */
export const WOODWIND_FINGER_KEYS: Record<string, number> = {
  KeyQ: FINGER_BIT.THUMB,
  KeyA: FINGER_BIT.L1,
  KeyS: FINGER_BIT.L2,
  KeyD: FINGER_BIT.L3,
  KeyJ: FINGER_BIT.R1,
  KeyK: FINGER_BIT.R2,
  KeyL: FINGER_BIT.R3,
  ShiftLeft: FINGER_BIT.OCTAVE,
  ShiftRight: FINGER_BIT.OCTAVE,
};

export function getDisplayKeyForOffset(offset: number): string | null {
  const labels: Record<number, string> = {
    0: 'A',
    1: 'W',
    2: 'S',
    3: 'E',
    4: 'D',
    5: 'F',
    6: 'T',
    7: 'G',
    8: 'Y',
    9: 'H',
    10: 'U',
    11: 'J',
    12: 'K',
    13: 'O',
    14: 'L',
    15: 'P',
    16: ';',
    17: "'",
  };
  return labels[offset] ?? null;
}
