import { FINGER_BIT } from './fingeringEngine';

/**
 * Full 4-row chromatic computer keyboard layout (Low to High / Pesten Tize Doğru).
 * Covers 2.5+ continuous chromatic octaves (offset 0 = baseMidi [default C3 = 48] up to offset 31 [G5 = 79]).
 *
 * Lower Octave (baseMidi .. baseMidi+16):
 *   White keys: Z X C V B N M , . /
 *   Black keys: S D   G H J   L ;
 *
 * Upper Octave (baseMidi+12 .. baseMidi+31):
 *   White keys: Q W E R T Y U I O P [ ]
 *   Black keys: 2 3   5 6 7   9 0   =
 *
 * Shift entire piano range with ArrowLeft / ArrowRight.
 */
export const KEYBOARD_NOTE_OFFSETS: Record<string, number> = {
  // Lower Octave (Pesten Tize: C3..E4)
  KeyZ: 0,      // C
  KeyS: 1,      // C#
  KeyX: 2,      // D
  KeyD: 3,      // D#
  KeyC: 4,      // E
  KeyV: 5,      // F
  KeyG: 6,      // F#
  KeyB: 7,      // G
  KeyH: 8,      // G#
  KeyN: 9,      // A
  KeyJ: 10,     // A#
  KeyM: 11,     // B
  Comma: 12,    // C+1
  KeyL: 13,     // C#+1
  Period: 14,   // D+1
  Semicolon: 15,// D#+1
  Slash: 16,    // E+1

  // Upper Octave (Orta -> Tiz: C4..G5)
  KeyQ: 12,     // C+1
  Digit2: 13,   // C#+1
  KeyW: 14,     // D+1
  Digit3: 15,   // D#+1
  KeyE: 16,     // E+1
  KeyR: 17,     // F+1
  Digit5: 18,   // F#+1
  KeyT: 19,     // G+1
  Digit6: 20,   // G#+1
  KeyY: 21,     // A+1
  Digit7: 22,   // A#+1
  KeyU: 23,     // B+1
  KeyI: 24,     // C+2
  Digit9: 25,   // C#+2
  KeyO: 26,     // D+2
  Digit0: 27,   // D#+2
  KeyP: 28,     // E+2
  BracketLeft: 29,  // F+2
  Equal: 30,        // F#+2
  BracketRight: 31, // G+2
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
    0: 'Z',
    1: 'S',
    2: 'X',
    3: 'D',
    4: 'C',
    5: 'V',
    6: 'G',
    7: 'B',
    8: 'H',
    9: 'N',
    10: 'J',
    11: 'M',
    12: 'Q',
    13: '2',
    14: 'W',
    15: '3',
    16: 'E',
    17: 'R',
    18: '5',
    19: 'T',
    20: '6',
    21: 'Y',
    22: '7',
    23: 'U',
    24: 'I',
    25: '9',
    26: 'O',
    27: '0',
    28: 'P',
    29: '[',
    30: '=',
    31: ']',
  };
  return labels[offset] ?? null;
}
