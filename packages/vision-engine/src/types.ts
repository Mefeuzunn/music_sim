export interface Landmark3D {
  x: number; // 0..1 normalized (mirrored horizontally for natural UX)
  y: number; // 0..1 normalized (top to bottom)
  z: number; // relative depth
}

/**
 * - 'pinch': Tactile 2D Thumb-to-Finger Pinch Engine (default, 99%+ webcam reliability,
 *   zero z-depth drift, works identically on Piano & all 4 Woodwinds, physical thumb-tip feedback!)
 * - 'fingers': 2D Finger-Fold Count Engine (fold fingers cleanly to play scale notes)
 */
export type CameraPlayMode = 'pinch' | 'fingers';

export interface TrackedHand {
  handedness: 'Left' | 'Right';
  landmarks: Landmark3D[];
  /** Normalized 2D pinch distances from thumb to [index, middle, ring, pinky] (smaller = closer) */
  pinchRatios: [number, number, number, number];
  /** Active pinch state for [index, middle, ring, pinky] */
  pinchActive: [boolean, boolean, boolean, boolean];
  /** Active folded state for [thumb, index, middle, ring, pinky] */
  fingerActive: [boolean, boolean, boolean, boolean, boolean];
  /** True when hand is raised into upper-octave zone (y < 0.36) */
  octaveShiftUp: boolean;
}

export type CalibrationState = 'uncalibrated' | 'calibrating' | 'calibrated';

export interface TargetZone {
  id: string;
  label: string;
  fingerHint: string;
  x: number;
  y: number;
  radius: number;
  covered: boolean;
  bit?: number;
  midi?: number;
}

export interface CalibrationProfile {
  state: CalibrationState;
  progress: number;
  palmScale: number;
  neutralEmbouchure: number;
  calibratedAt: number;
}

export interface VisionFrameResult {
  hands: TrackedHand[];
  detectedFingerCount: number;
  hasBothHands: boolean;
  isArmed: boolean;
  lockReasonTr: string | null;
  playMode: CameraPlayMode;
  calibration: CalibrationProfile;
  targetZones: TargetZone[];
  /** Active MIDI notes to play directly from camera (works for ALL 5 instruments!) */
  activeCameraMidis: number[];
  /** Matching woodwind fingering bitmask for 3D instrument hole animation */
  woodwindMask: number;
  embouchure: {
    strength: number;
    isBlowing: boolean;
  };
  usingWorker: boolean;
  processingMs: number;
  timestamp: number;
}

export const DEFAULT_CALIBRATION: CalibrationProfile = {
  state: 'uncalibrated',
  progress: 0,
  palmScale: 0.16,
  neutralEmbouchure: 0,
  calibratedAt: 0,
};
