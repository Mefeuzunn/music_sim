import type { InstrumentId } from '@music-sim/instrument-core';

export interface LessonStep {
  id: string;
  targetMidi: number;
  durationBeats: number;
  hintTr?: string;
}

export interface LessonDefinition {
  id: string;
  instrument: InstrumentId;
  titleTr: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  bpm: number;
  steps: LessonStep[];
}

export interface PitchAnalysisFrame {
  detectedMidi: number | null;
  centsOff: number;
  confidence: number;
  timestamp: number;
}

/**
 * Starter curriculum blueprint for Phase 6 (Interactive Lessons) & Phase 7 (Acoustic Pitch Analysis).
 */
export const STARTER_LESSONS: LessonDefinition[] = [
  {
    id: 'piano-c-major-intro',
    instrument: 'piano',
    titleTr: 'Piyano: Do Majör 5 Parmak Isınma',
    difficulty: 'beginner',
    bpm: 72,
    steps: [
      { id: '1', targetMidi: 60, durationBeats: 1, hintTr: 'Sağ başparmak (Do4)' },
      { id: '2', targetMidi: 62, durationBeats: 1, hintTr: 'İşaret parmağı (Re4)' },
      { id: '3', targetMidi: 64, durationBeats: 1, hintTr: 'Orta parmak (Mi4)' },
      { id: '4', targetMidi: 65, durationBeats: 1, hintTr: 'Yüzük parmağı (Fa4)' },
      { id: '5', targetMidi: 67, durationBeats: 2, hintTr: 'Serçe parmak (Sol4)' },
    ],
  },
  {
    id: 'clarinet-first-notes',
    instrument: 'clarinet',
    titleTr: 'Klarnet: Sol El Temel Notalar',
    difficulty: 'beginner',
    bpm: 66,
    steps: [
      { id: '1', targetMidi: 67, durationBeats: 2, hintTr: 'Başparmak + Sol 1' },
      { id: '2', targetMidi: 65, durationBeats: 2, hintTr: 'Başparmak + Sol 1-2' },
      { id: '3', targetMidi: 63, durationBeats: 2, hintTr: 'Başparmak + Sol 1-2-3' },
    ],
  },
];
