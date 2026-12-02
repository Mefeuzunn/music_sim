import { midiToNoteInfo } from './instruments';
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
  { bit: FINGER_BIT.THUMB, short: 'Başp', label: 'Sol Başparmak', keyHint: 'Q' },
  { bit: FINGER_BIT.L1, short: 'S1', label: 'Sol İşaret', keyHint: 'A' },
  { bit: FINGER_BIT.L2, short: 'S2', label: 'Sol Orta', keyHint: 'S' },
  { bit: FINGER_BIT.L3, short: 'S3', label: 'Sol Yüzük', keyHint: 'D' },
  { bit: FINGER_BIT.R1, short: 'G1', label: 'Sağ İşaret', keyHint: 'J' },
  { bit: FINGER_BIT.R2, short: 'G2', label: 'Sağ Orta', keyHint: 'K' },
  { bit: FINGER_BIT.R3, short: 'G3', label: 'Sağ Yüzük', keyHint: 'L' },
  { bit: FINGER_BIT.OCTAVE, short: 'OKT', label: 'Oktav / Register', keyHint: 'Shift' },
] as const;

export interface FingeringEntry {
  mask: number;
  /** Concert sounding MIDI note */
  concertMidi: number;
  /** Written MIDI note (differs from concertMidi on Bb Clarinet & Eb Alto Saxophone) */
  writtenMidi: number;
  /** Optional ergonomic note in Turkish */
  noteHintTr?: string;
}

const { THUMB, L1, L2, L3, R1, R2, R3, OCTAVE } = FINGER_BIT;

const ALL_SIX = L1 | L2 | L3 | R1 | R2 | R3;
const TOP_FIVE = L1 | L2 | L3 | R1 | R2;
const TOP_FOUR = L1 | L2 | L3 | R1;
const TOP_THREE = L1 | L2 | L3;
const TOP_TWO = L1 | L2;

/**
 * Acoustically authentic Boehm / Baroque fingering charts for all 4 woodwinds.
 * Includes full diatonic + core chromatic forked fingerings + octave/register jumps.
 */
const WOODWIND_ENTRIES: Record<Exclude<InstrumentId, 'piano'>, FingeringEntry[]> = {
  // Bb Clarinet (Transposes down 2 semitones: Written C4 = Concert Bb3 [58])
  // Register key jumps a twelfth (+19 semitones!) from Chalumeau to Clarion register
  clarinet: [
    // Chalumeau Register
    { mask: THUMB | ALL_SIX, concertMidi: 53, writtenMidi: 55, noteHintTr: 'Chalumeau Sol3' },
    { mask: THUMB | TOP_FIVE, concertMidi: 55, writtenMidi: 57, noteHintTr: 'Chalumeau La3' },
    { mask: THUMB | TOP_FOUR | R3, concertMidi: 56, writtenMidi: 58, noteHintTr: 'Si♭3 (Çatal)' },
    { mask: THUMB | TOP_FOUR, concertMidi: 57, writtenMidi: 59, noteHintTr: 'Chalumeau Si3' },
    { mask: THUMB | TOP_THREE, concertMidi: 58, writtenMidi: 60, noteHintTr: 'Orta Do4 (Yazılı)' },
    { mask: THUMB | TOP_TWO | R1, concertMidi: 59, writtenMidi: 61, noteHintTr: 'Do#4' },
    { mask: THUMB | TOP_TWO, concertMidi: 60, writtenMidi: 62, noteHintTr: 'Yazılı Re4' },
    { mask: THUMB | L1 | L3, concertMidi: 61, writtenMidi: 63, noteHintTr: 'Mi♭4' },
    { mask: THUMB | L1, concertMidi: 62, writtenMidi: 64, noteHintTr: 'Yazılı Mi4' },
    { mask: THUMB, concertMidi: 63, writtenMidi: 65, noteHintTr: 'Yazılı Fa4' },
    { mask: L1, concertMidi: 64, writtenMidi: 66, noteHintTr: 'Yazılı Fa#4' },
    // Clarion Register (+19 semitones via Register Key)
    { mask: OCTAVE | THUMB | ALL_SIX, concertMidi: 72, writtenMidi: 74, noteHintTr: 'Clarion Re5' },
    { mask: OCTAVE | THUMB | TOP_FIVE, concertMidi: 74, writtenMidi: 76, noteHintTr: 'Clarion Mi5' },
    { mask: OCTAVE | THUMB | TOP_FOUR, concertMidi: 75, writtenMidi: 77, noteHintTr: 'Clarion Fa5' },
    { mask: OCTAVE | THUMB | TOP_FOUR | R3, concertMidi: 76, writtenMidi: 78, noteHintTr: 'Clarion Fa#5' },
    { mask: OCTAVE | THUMB | TOP_THREE, concertMidi: 77, writtenMidi: 79, noteHintTr: 'Clarion Sol5' },
    { mask: OCTAVE | THUMB | TOP_TWO, concertMidi: 79, writtenMidi: 81, noteHintTr: 'Clarion La5' },
    { mask: OCTAVE | THUMB | L1, concertMidi: 81, writtenMidi: 83, noteHintTr: 'Clarion Si5' },
    { mask: OCTAVE | THUMB, concertMidi: 82, writtenMidi: 84, noteHintTr: 'Clarion Do6' },
  ],

  // Soprano Recorder (C instrument — Baroque Fingering System)
  recorder: [
    { mask: THUMB | ALL_SIX, concertMidi: 72, writtenMidi: 72, noteHintTr: 'Alt Do5 (Tüm delikler)' },
    { mask: THUMB | TOP_FIVE, concertMidi: 74, writtenMidi: 74, noteHintTr: 'Re5' },
    { mask: THUMB | TOP_FOUR, concertMidi: 76, writtenMidi: 76, noteHintTr: 'Mi5' },
    { mask: THUMB | TOP_THREE | R1 | R3, concertMidi: 77, writtenMidi: 77, noteHintTr: 'Fa5 (Barok)' },
    { mask: THUMB | TOP_THREE | R2 | R3, concertMidi: 78, writtenMidi: 78, noteHintTr: 'Fa#5' },
    { mask: THUMB | TOP_THREE, concertMidi: 79, writtenMidi: 79, noteHintTr: 'Sol5' },
    { mask: THUMB | TOP_TWO | R1, concertMidi: 80, writtenMidi: 80, noteHintTr: 'Sol#5' },
    { mask: THUMB | TOP_TWO, concertMidi: 81, writtenMidi: 81, noteHintTr: 'La5' },
    { mask: THUMB | L1 | L3 | R1, concertMidi: 82, writtenMidi: 82, noteHintTr: 'Si♭5' },
    { mask: THUMB | L1, concertMidi: 83, writtenMidi: 83, noteHintTr: 'Si5' },
    { mask: THUMB | L2, concertMidi: 84, writtenMidi: 84, noteHintTr: 'Üst Do6' },
    { mask: L2, concertMidi: 86, writtenMidi: 86, noteHintTr: 'Üst Re6' },
    // Upper octave via pinched thumb / octave bit
    { mask: OCTAVE | THUMB | TOP_FOUR, concertMidi: 88, writtenMidi: 88, noteHintTr: 'Üst Mi6' },
    { mask: OCTAVE | THUMB | TOP_THREE | R1 | R3, concertMidi: 89, writtenMidi: 89, noteHintTr: 'Üst Fa6' },
    { mask: OCTAVE | THUMB | TOP_THREE, concertMidi: 91, writtenMidi: 91, noteHintTr: 'Üst Sol6' },
    { mask: OCTAVE | THUMB | TOP_TWO, concertMidi: 93, writtenMidi: 93, noteHintTr: 'Üst La6' },
  ],

  // Concert Transverse Flute (C instrument — Boehm System)
  flute: [
    // Low Register (1st Octave)
    { mask: THUMB | ALL_SIX, concertMidi: 62, writtenMidi: 62, noteHintTr: 'Alt Re4' },
    { mask: THUMB | TOP_FIVE, concertMidi: 64, writtenMidi: 64, noteHintTr: 'Alt Mi4' },
    { mask: THUMB | TOP_FOUR, concertMidi: 65, writtenMidi: 65, noteHintTr: 'Alt Fa4' },
    { mask: THUMB | TOP_THREE | R3, concertMidi: 66, writtenMidi: 66, noteHintTr: 'Fa#4' },
    { mask: THUMB | TOP_THREE, concertMidi: 67, writtenMidi: 67, noteHintTr: 'Sol4' },
    { mask: THUMB | TOP_TWO | R1, concertMidi: 68, writtenMidi: 68, noteHintTr: 'Sol#4' },
    { mask: THUMB | TOP_TWO, concertMidi: 69, writtenMidi: 69, noteHintTr: 'La4' },
    { mask: THUMB | L1 | R1, concertMidi: 70, writtenMidi: 70, noteHintTr: 'Si♭4' },
    { mask: THUMB | L1, concertMidi: 71, writtenMidi: 71, noteHintTr: 'Si4' },
    { mask: L1, concertMidi: 72, writtenMidi: 72, noteHintTr: 'Orta Do5' },
    // Middle Register (2nd Octave via Overblowing / Octave Key)
    { mask: OCTAVE | THUMB | ALL_SIX, concertMidi: 74, writtenMidi: 74, noteHintTr: 'Re5' },
    { mask: OCTAVE | THUMB | TOP_FIVE, concertMidi: 76, writtenMidi: 76, noteHintTr: 'Mi5' },
    { mask: OCTAVE | THUMB | TOP_FOUR, concertMidi: 77, writtenMidi: 77, noteHintTr: 'Fa5' },
    { mask: OCTAVE | THUMB | TOP_THREE | R3, concertMidi: 78, writtenMidi: 78, noteHintTr: 'Fa#5' },
    { mask: OCTAVE | THUMB | TOP_THREE, concertMidi: 79, writtenMidi: 79, noteHintTr: 'Sol5' },
    { mask: OCTAVE | THUMB | TOP_TWO, concertMidi: 81, writtenMidi: 81, noteHintTr: 'La5' },
    { mask: OCTAVE | THUMB | L1 | R1, concertMidi: 82, writtenMidi: 82, noteHintTr: 'Si♭5' },
    { mask: OCTAVE | THUMB | L1, concertMidi: 83, writtenMidi: 83, noteHintTr: 'Si5' },
    { mask: OCTAVE | L1, concertMidi: 84, writtenMidi: 84, noteHintTr: 'Do6' },
  ],

  // Eb Alto Saxophone (Transposes down 9 semitones: Written D4 [62] = Concert F3 [53])
  saxophone: [
    // Lower Octave
    { mask: ALL_SIX, concertMidi: 53, writtenMidi: 62, noteHintTr: 'Yazılı Re4 (Konser Fa3)' },
    { mask: TOP_FIVE, concertMidi: 55, writtenMidi: 64, noteHintTr: 'Yazılı Mi4 (Konser Sol3)' },
    { mask: TOP_FOUR, concertMidi: 56, writtenMidi: 65, noteHintTr: 'Yazılı Fa4 (Konser La♭3)' },
    { mask: TOP_THREE | R2, concertMidi: 57, writtenMidi: 66, noteHintTr: 'Yazılı Fa#4 (Konser La3)' },
    { mask: TOP_THREE, concertMidi: 58, writtenMidi: 67, noteHintTr: 'Yazılı Sol4 (Konser Si♭3)' },
    { mask: TOP_TWO, concertMidi: 60, writtenMidi: 69, noteHintTr: 'Yazılı La4 (Konser Do4)' },
    { mask: L1 | R1, concertMidi: 61, writtenMidi: 70, noteHintTr: 'Yazılı Si♭4 (Konser Re♭4)' },
    { mask: L1, concertMidi: 62, writtenMidi: 71, noteHintTr: 'Yazılı Si4 (Konser Re4)' },
    { mask: L2, concertMidi: 63, writtenMidi: 72, noteHintTr: 'Yazılı Do5 (Konser Mi♭4)' },
    // Upper Octave (+12 semitones via Octave Key)
    { mask: OCTAVE | ALL_SIX, concertMidi: 65, writtenMidi: 74, noteHintTr: 'Yazılı Re5 (Konser Fa4)' },
    { mask: OCTAVE | TOP_FIVE, concertMidi: 67, writtenMidi: 76, noteHintTr: 'Yazılı Mi5 (Konser Sol4)' },
    { mask: OCTAVE | TOP_FOUR, concertMidi: 68, writtenMidi: 77, noteHintTr: 'Yazılı Fa5 (Konser La♭4)' },
    { mask: OCTAVE | TOP_THREE | R2, concertMidi: 69, writtenMidi: 78, noteHintTr: 'Yazılı Fa#5 (Konser La4)' },
    { mask: OCTAVE | TOP_THREE, concertMidi: 70, writtenMidi: 79, noteHintTr: 'Yazılı Sol5 (Konser Si♭4)' },
    { mask: OCTAVE | TOP_TWO, concertMidi: 72, writtenMidi: 81, noteHintTr: 'Yazılı La5 (Konser Do5)' },
    { mask: OCTAVE | L1 | R1, concertMidi: 73, writtenMidi: 82, noteHintTr: 'Yazılı Si♭5 (Konser Re♭5)' },
    { mask: OCTAVE | L1, concertMidi: 74, writtenMidi: 83, noteHintTr: 'Yazılı Si5 (Konser Re5)' },
    { mask: OCTAVE | L2, concertMidi: 75, writtenMidi: 84, noteHintTr: 'Yazılı Do6 (Konser Mi♭5)' },
  ],
};

// Build fast exact lookup maps
const WOODWIND_MAPS: Record<Exclude<InstrumentId, 'piano'>, Map<number, FingeringEntry>> = {
  clarinet: new Map(WOODWIND_ENTRIES.clarinet.map((e) => [e.mask, e])),
  recorder: new Map(WOODWIND_ENTRIES.recorder.map((e) => [e.mask, e])),
  flute: new Map(WOODWIND_ENTRIES.flute.map((e) => [e.mask, e])),
  saxophone: new Map(WOODWIND_ENTRIES.saxophone.map((e) => [e.mask, e])),
};

/**
 * Resolves a finger bitmask to full FingeringEntry (both concert & written MIDI).
 * Returns null for mask=0 (open air) unless explicitly handled so idle hands never play notes.
 */
export function resolveWoodwindEntry(
  instrument: Exclude<InstrumentId, 'piano'>,
  rawMask: number,
  autoThumbAssist = true
): FingeringEntry | null {
  if (rawMask === 0) return null;

  const map = WOODWIND_MAPS[instrument];
  // Saxophone thumb rests on thumb hook (not a tone hole), so ignore THUMB bit
  const normalizedMask = instrument === 'saxophone' ? rawMask & ~THUMB : rawMask;
  if (normalizedMask === 0) return null;

  const exact = map.get(normalizedMask);
  if (exact) return exact;

  // Beginner-friendly thumb assist: if user covers L1..R3 without back thumb on clarinet/recorder/flute,
  // check the corresponding thumb-closed entry cleanly
  if (autoThumbAssist && instrument !== 'saxophone' && (normalizedMask & THUMB) === 0) {
    const withThumb = map.get(normalizedMask | THUMB);
    if (withThumb) return withThumb;
  }

  return null;
}

export function resolveWoodwindFingering(
  instrument: Exclude<InstrumentId, 'piano'>,
  mask: number,
  autoThumbAssist = true
): number | null {
  return resolveWoodwindEntry(instrument, mask, autoThumbAssist)?.concertMidi ?? null;
}

export function getWoodwindFingeringChart(
  instrument: Exclude<InstrumentId, 'piano'>
): Array<FingeringEntry & { concertLabelTr: string; writtenLabelTr: string }> {
  return WOODWIND_ENTRIES[instrument].map((entry) => ({
    ...entry,
    concertLabelTr: midiToNoteInfo(entry.concertMidi).nameTr,
    writtenLabelTr: midiToNoteInfo(entry.writtenMidi).nameTr,
  }));
}

/**
 * Debouncer for rapid finger mask transitions (prevents micro-glitch notes during multi-finger changes).
 */
export class FingeringDebouncer {
  private pendingMask: number | null = null;
  private pendingSince = 0;
  private stableMask = 0;
  private readonly windowMs: number;

  constructor(windowMs = 20) {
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
