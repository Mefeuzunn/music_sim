import type { InstrumentId, InstrumentProfile, NoteInfo } from './types';

export const INSTRUMENT_PROFILES: Record<InstrumentId, InstrumentProfile> = {
  piano: {
    id: 'piano',
    nameTr: 'Piyano',
    nameEn: 'Grand Piano',
    category: 'keyboard',
    polyphonic: true,
    soundfontName: 'acoustic_grand_piano',
    minMidi: 21, // A0
    maxMidi: 108, // C8
    defaultBaseMidi: 60, // C4
    transpositionSemitones: 0,
    descriptionTr: 'Polifonik, tuş hızına (velocity) ve sustain pedalına duyarlı konser piyanosu.',
    accentColor: '#38bdf8',
  },
  clarinet: {
    id: 'clarinet',
    nameTr: 'Klarnet',
    nameEn: 'Bb Clarinet',
    category: 'woodwind',
    polyphonic: false,
    soundfontName: 'clarinet',
    minMidi: 50, // D3 (concert)
    maxMidi: 91, // G6
    defaultBaseMidi: 60, // C4
    transpositionSemitones: -2,
    descriptionTr: 'Monofonik, register (12’li atlama) anahtarlı, sıcak ahşap tınılı Si bemol klarnet.',
    accentColor: '#a78bfa',
  },
  recorder: {
    id: 'recorder',
    nameTr: 'Blok Flüt',
    nameEn: 'Soprano Recorder',
    category: 'woodwind',
    polyphonic: false,
    soundfontName: 'recorder',
    minMidi: 72, // C5
    maxMidi: 96, // C7
    defaultBaseMidi: 72, // C5
    transpositionSemitones: 0,
    descriptionTr: 'Barok parmak düzenine sahip, yumuşak üflemeli ahşap blok flüt.',
    accentColor: '#fbbf24',
  },
  flute: {
    id: 'flute',
    nameTr: 'Yan Flüt',
    nameEn: 'Concert Flute',
    category: 'woodwind',
    polyphonic: false,
    soundfontName: 'flute',
    minMidi: 60, // C4
    maxMidi: 96, // C7
    defaultBaseMidi: 60, // C4
    transpositionSemitones: 0,
    descriptionTr: 'Yatay tutuşlu, parlak ve nefesli tınılı gümüş konser yan flütü.',
    accentColor: '#e2e8f0',
  },
  saxophone: {
    id: 'saxophone',
    nameTr: 'Saksafon',
    nameEn: 'Alto Saxophone',
    category: 'woodwind',
    polyphonic: false,
    soundfontName: 'alto_sax',
    minMidi: 49, // Db3
    maxMidi: 81, // A5
    defaultBaseMidi: 57, // A3
    transpositionSemitones: -9,
    descriptionTr: 'Zengin harmonikli, oktav anahtarlı ve güçlü dinamik aralıklı alto saksafon.',
    accentColor: '#f59e0b',
  },
};

export const INSTRUMENT_LIST: InstrumentProfile[] = Object.values(INSTRUMENT_PROFILES);

const NOTE_NAMES_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const NOTE_NAMES_TR = [
  'Do',
  'Do#',
  'Re',
  'Re#',
  'Mi',
  'Fa',
  'Fa#',
  'Sol',
  'Sol#',
  'La',
  'La#',
  'Si',
] as const;

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteInfo(midi: number): NoteInfo {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const pitchClass = clamped % 12;
  const octave = Math.floor(clamped / 12) - 1;
  const nameEn = NOTE_NAMES_EN[pitchClass];
  const nameTr = NOTE_NAMES_TR[pitchClass];
  return {
    midi: clamped,
    name: `${nameEn}${octave}`,
    nameTr: `${nameTr}${octave}`,
    frequencyHz: Number(midiToFrequency(clamped).toFixed(2)),
    isSharp: nameEn.includes('#'),
  };
}
