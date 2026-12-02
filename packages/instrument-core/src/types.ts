export type InstrumentId =
  | 'piano'
  | 'clarinet'
  | 'recorder'
  | 'flute'
  | 'saxophone';

export type InstrumentCategory = 'keyboard' | 'woodwind';

export type InputSource = 'keyboard' | 'camera' | 'midi' | 'ui';

export type BreathMode = 'auto' | 'spacebar' | 'microphone' | 'embouchure';

export type ViewMode = 'studio' | 'camera-ar';

export interface InstrumentProfile {
  id: InstrumentId;
  nameTr: string;
  nameEn: string;
  category: InstrumentCategory;
  polyphonic: boolean;
  /** General MIDI / smplr Soundfont instrument key */
  soundfontName: string;
  /** Lowest playable MIDI note */
  minMidi: number;
  /** Highest playable MIDI note */
  maxMidi: number;
  /** Default starting octave MIDI note for keyboard/camera view */
  defaultBaseMidi: number;
  /** Transposition offset in semitones (0 = concert pitch, -2 = Bb, -9 = Eb) */
  transpositionSemitones: number;
  /** Short Turkish description */
  descriptionTr: string;
  /** Accent hex color for UI and 3D highlights */
  accentColor: string;
}

export type InstrumentEvent =
  | {
      type: 'noteOn';
      instrument: InstrumentId;
      midi: number;
      velocity: number; // 0..1
      source: InputSource;
      timestamp: number;
    }
  | {
      type: 'noteOff';
      instrument: InstrumentId;
      midi: number;
      source: InputSource;
      timestamp: number;
    }
  | {
      type: 'breath';
      instrument: InstrumentId;
      pressure: number; // 0..1
      source: InputSource;
      timestamp: number;
    }
  | {
      type: 'sustain';
      instrument: InstrumentId;
      active: boolean;
      source: InputSource;
      timestamp: number;
    }
  | {
      type: 'fingeringMask';
      instrument: InstrumentId;
      /** 8-bit bitmask: bit 0=Thumb, 1=L1, 2=L2, 3=L3, 4=R1, 5=R2, 6=R3, 7=Register/Octave */
      mask: number;
      resolvedMidi: number | null;
      source: InputSource;
      timestamp: number;
    }
  | {
      type: 'pitchBend';
      instrument: InstrumentId;
      cents: number; // e.g., -200..+200
      source: InputSource;
      timestamp: number;
    };

export interface NoteInfo {
  midi: number;
  name: string; // e.g., "C4"
  nameTr: string; // e.g., "Do4"
  frequencyHz: number;
  isSharp: boolean;
}
