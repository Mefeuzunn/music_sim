import type { InstrumentId } from './types';

/**
 * 8-bit woodwind fingering mask layout:
 * Bit 0 (1):   Left Thumb (Sol Başparmak / Arka Delik)
 * Bit 1 (2):   Left Index (Sol 1 - İşaret)
 * Bit 2 (4):   Left Middle (Sol 2 - Orta)
 * Bit 3 (8):   Left Ring (Sol 3 - Yüzük)
 * Bit 4 (16):  Right Index (Sağ 1 - İşaret)
 * Bit 5 (32):  Right Middle (Sağ 2 - Orta)
 * Bit 6 (64):  Right Ring (Sağ 3 - Yüzük)
 * Bit 7 (128): Register / Octave Key (Oktav / Kayıt Anahtarı)
 */
export const FINGER_BIT = {
  THUMB: 1 << 0,
  L1: 1 << 1,
  L2: 1 << 2,
  L3: 1 << 3,
  R1: 1 << 4,
  R2: 1 << 5,
  R3: 1 << 6,
  OCTAVE: 1 << 7,
} as const;

export const FINGER_LABELS_TR = [
  { bit: FINGER_BIT.THUMB, short: 'B', label: 'Sol Başparmak', keyHint: 'Q' },
  { bit: FINGER_BIT.L1, short: 'S1', label: 'Sol İşaret', keyHint: 'A' },
  { bit: FINGER_BIT.L2, short: 'S2', label: 'Sol Orta', keyHint: 'S' },
  { bit: FINGER_BIT.L3, short: 'S3', label: 'Sol Yüzük', keyHint: 'D' },
  { bit: FINGER_BIT.R1, short: 'G1', label: 'Sağ İşaret', keyHint: 'J' },
  { bit: FINGER_BIT.R2, short: 'G2', label: 'Sağ Orta', keyHint: 'K' },
  { bit: FINGER_BIT.R3, short: 'G3', label: 'Sağ Yüzük', keyHint: 'L' },
  { bit: FINGER_BIT.OCTAVE, short: 'OKT', label: 'Oktav / Register', keyHint: 'Shift' },
] as const;

const { THUMB, L1, L2, L3, R1, R2, R3, OCTAVE } = FINGER_BIT;

const ALL_SIX = L1 | L2 | L3 | R1 | R2 | R3;
const TOP_FIVE = L1 | L2 | L3 | R1 | R2;
const TOP_FOUR = L1 | L2 | L3 | R1;
const TOP_THREE = L1 | L2 | L3;
const TOP_TWO = L1 | L2;

/**
 * Fingering charts for woodwind instruments.
 * Each entry maps an 8-bit finger mask to a concert MIDI note.
 */
const WOODWIND_CHARTS: Record<Exclude<InstrumentId, 'piano'>, Map<number, number>> = {
  // Bb Clarinet (Chalumeau + Clarion register via register key = +19 semitones / twelfth)
  clarinet: new Map<number, number>([
    [THUMB | ALL_SIX, 58], // Bb3 (written C4)
    [THUMB | TOP_FIVE, 60], // C4 (written D4)
    [THUMB | TOP_FOUR, 62], // D4 (written E4)
    [THUMB | TOP_THREE, 63], // Eb4 (written F4)
    [THUMB | TOP_TWO, 65], // F4 (written G4)
    [THUMB | L1, 67], // G4 (written A4)
    [THUMB, 68], // Ab4 (written Bb4)
    [0, 69], // A4 (open G written)
    // Register key (Clarion register: +19 semitones on clarinet!)
    [OCTAVE | THUMB | ALL_SIX, 77], // F5
    [OCTAVE | THUMB | TOP_FIVE, 79], // G5
    [OCTAVE | THUMB | TOP_FOUR, 81], // A5
    [OCTAVE | THUMB | TOP_THREE, 82], // Bb5
    [OCTAVE | THUMB | TOP_TWO, 84], // C6
    [OCTAVE | THUMB | L1, 86], // D6
    [OCTAVE | THUMB, 87], // Eb6
  ]),

  // Soprano Recorder (Baroque C major scale + upper octave)
  recorder: new Map<number, number>([
    [THUMB | ALL_SIX, 74], // D5
    [THUMB | TOP_FIVE, 76], // E5
    [THUMB | TOP_FOUR | R3, 77], // F5 (Baroque forked F)
    [THUMB | TOP_FOUR, 77], // F5 (German/simplified)
    [THUMB | TOP_THREE, 79], // G5
    [THUMB | TOP_TWO, 81], // A5
    [THUMB | L1, 83], // B5
    [THUMB | L2, 84], // C6
    [L2, 86], // D6
    [OCTAVE | THUMB | ALL_SIX, 86], // D6 (octave helper)
    [OCTAVE | THUMB | TOP_FIVE, 88], // E6
    [OCTAVE | THUMB | TOP_FOUR, 89], // F6
    [OCTAVE | THUMB | TOP_THREE, 91], // G6
    [OCTAVE | THUMB | TOP_TWO, 93], // A6
  ]),

  // Concert Transverse Flute (Boehm system core scale)
  flute: new Map<number, number>([
    [THUMB | ALL_SIX, 62], // D4
    [THUMB | TOP_FIVE, 64], // E4
    [THUMB | TOP_FOUR, 65], // F4
    [THUMB | TOP_THREE, 67], // G4
    [THUMB | TOP_TWO, 69], // A4
    [THUMB | L1, 71], // B4
    [L1, 72], // C5
    [0, 73], // C#5
    // Second octave (overblowing / octave key)
    [OCTAVE | THUMB | ALL_SIX, 74], // D5
    [OCTAVE | THUMB | TOP_FIVE, 76], // E5
    [OCTAVE | THUMB | TOP_FOUR, 77], // F5
    [OCTAVE | THUMB | TOP_THREE, 79], // G5
    [OCTAVE | THUMB | TOP_TWO, 81], // A5
    [OCTAVE | THUMB | L1, 83], // B5
    [OCTAVE | L1, 84], // C6
  ]),

  // Alto Saxophone (Eb instrument, concert pitches)
  saxophone: new Map<number, number>([
    [ALL_SIX, 53], // Concert F3 (written D4)
    [TOP_FIVE, 55], // Concert G3 (written E4)
    [TOP_FOUR, 56], // Concert Ab3 (written F4)
    [TOP_THREE, 58], // Concert Bb3 (written G4)
    [TOP_TWO, 60], // Concert C4 (written A4)
    [L1, 62], // Concert D4 (written B4)
    [L2, 63], // Concert Eb4 (written C5)
    [0, 64], // Concert E4 (written C#5)
    // With Octave key (+12 semitones)
    [OCTAVE | ALL_SIX, 65], // Concert F4
    [OCTAVE | TOP_FIVE, 67], // Concert G4
    [OCTAVE | TOP_FOUR, 68], // Concert Ab4
    [OCTAVE | TOP_THREE, 70], // Concert Bb4
    [OCTAVE | TOP_TWO, 72], // Concert C5
    [OCTAVE | L1, 74], // Concert D5
    [OCTAVE | L2, 75], // Concert Eb5
  ]),
};

/**
 * Resolves a finger bitmask to a MIDI note for a woodwind instrument.
 * Falls back to closest hamming-distance match within 1 bit if user is mid-transition,
 * or returns null if ambiguous.
 */
export function resolveWoodwindFingering(
  instrument: Exclude<InstrumentId, 'piano'>,
  mask: number
): number | null {
  const chart = WOODWIND_CHARTS[instrument];
  const exact = chart.get(mask);
  if (exact !== undefined) return exact;

  // For saxophone, thumb does not cover a tone hole (it rests on thumb rest), so ignore THUMB bit
  if (instrument === 'saxophone') {
    const withoutThumb = mask & ~THUMB;
    const match = chart.get(withoutThumb);
    if (match !== undefined) return match;
  }

  // Fallback: find closest exact match if within 1 finger difference
  let bestMidi: number | null = null;
  let bestDist = Infinity;
  for (const [entryMask, midi] of chart.entries()) {
    const dist = countBits(entryMask ^ mask);
    if (dist < bestDist) {
      bestDist = dist;
      bestMidi = midi;
    }
  }
  return bestDist <= 1 ? bestMidi : null;
}

export function getWoodwindFingeringChart(
  instrument: Exclude<InstrumentId, 'piano'>
): Array<{ mask: number; midi: number }> {
  return Array.from(WOODWIND_CHARTS[instrument].entries()).map(([mask, midi]) => ({
    mask,
    midi,
  }));
}

function countBits(n: number): number {
  let count = 0;
  let v = n;
  while (v > 0) {
    v &= v - 1;
    count++;
  }
  return count;
}

/**
 * Debouncer for rapid finger mask transitions (prevents micro-glitch notes during multi-finger changes).
 */
export class FingeringDebouncer {
  private pendingMask: number | null = null;
  private pendingSince = 0;
  private stableMask = 0;
  private readonly windowMs: number;

  constructor(windowMs = 18) {
    this.windowMs = windowMs;
  }

  update(rawMask: number, nowMs: number): { changed: boolean; mask: number } {
    if (rawMask === this.stableMask) {
      this.pendingMask = null;
      return { changed: false, mask: this.stableMask };
    }
    if (this.pendingMask !== rawMask) {
      this.pendingMask = rawMask;
      this.pendingSince = nowMs;
      return { changed: false, mask: this.stableMask };
    }
    if (nowMs - this.pendingSince >= this.windowMs) {
      this.stableMask = rawMask;
      this.pendingMask = null;
      return { changed: true, mask: this.stableMask };
    }
    return { changed: false, mask: this.stableMask };
  }

  reset(): void {
    this.pendingMask = null;
    this.stableMask = 0;
  }
}
