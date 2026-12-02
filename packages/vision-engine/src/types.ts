export interface Landmark3D {
  x: number; // 0..1 normalized (mirrored horizontally for natural UX)
  y: number; // 0..1 normalized (top to bottom)
  z: number; // relative depth
}

export interface TrackedHand {
  handedness: 'Left' | 'Right';
  landmarks: Landmark3D[];
  /** Finger curl ratios (0 = straight/open, 1 = curled/closed) for [thumb, index, middle, ring, pinky] */
  curls: [number, number, number, number, number];
}

export type CalibrationState = 'uncalibrated' | 'calibrating' | 'calibrated';

export interface TargetZone {
  id: string;
  label: string;
  fingerHint: string;
  /** Normalized screen coords (0..1) */
  x: number;
  y: number;
  /** Normalized radius (0..1 of width) */
  radius: number;
  covered: boolean;
  /** Woodwind bitmask flag if applicable */
  bit?: number;
  /** Piano MIDI note if applicable */
  midi?: number;
}

export interface CalibrationProfile {
  state: CalibrationState;
  /** 0..1 progress while user holds both hands steady */
  progress: number;
  /** Normalized Y coordinate (0..1) of the virtual piano strike plane */
  pianoHitPlaneY: number;
  /** Horizontal span of calibrated virtual piano */
  pianoLeftX: number;
  pianoRightX: number;
  /** Individual resting Y baseline per fingertip key ("Left-0" .. "Right-4") */
  fingerRestY: Record<string, number>;
  /** Average hand palm scale for distance-invariant thresholds */
  palmScale: number;
  /** Curl threshold (0..1) for woodwind hole covering */
  woodwindCurlThreshold: number;
  /** Calibrated woodwind hole positions anchored to user's hands */
  woodwindZones: TargetZone[];
  /** Neutral resting mouth blendshape value subtracted from embouchure readings */
  neutralEmbouchure: number;
  calibratedAt: number;
}

export interface VisionFrameResult {
  hands: TrackedHand[];
  /** Total clearly tracked fingers across both hands (0..10) */
  detectedFingerCount: number;
  /** True only when both Left and Right hands (10 fingers) are visible */
  hasBothHands: boolean;
  /** Hard safety gate: true ONLY when calibrated + 10 fingers visible + aligned */
  isArmed: boolean;
  /** Turkish explanation when locked (null when armed and ready to play) */
  lockReasonTr: string | null;
  /** Current calibration state and progress */
  calibration: CalibrationProfile;
  /** Live target zones for 2D AR guide canvas */
  targetZones: TargetZone[];
  /** Currently pressed MIDI notes detected in Piano camera mode (empty when !isArmed) */
  pianoPressedMidis: number[];
  /** Detected 8-bit woodwind fingering mask (0 when !isArmed) */
  woodwindMask: number;
  /** Delta-calibrated lip/mouth embouchure state */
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
  pianoHitPlaneY: 0.64,
  pianoLeftX: 0.14,
  pianoRightX: 0.86,
  fingerRestY: {},
  palmScale: 0.16,
  woodwindCurlThreshold: 0.48,
  woodwindZones: [],
  neutralEmbouchure: 0,
  calibratedAt: 0,
};
