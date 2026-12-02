import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';

export interface EmbouchureState {
  /** Normalized blowing/embouchure intensity (0..1) */
  strength: number;
  /** True when user forms a clear wind-instrument embouchure (puckered/funneled lips) */
  isBlowing: boolean;
}

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const FACE_MODEL_CDN =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/**
 * Detects wind-instrument embouchure (lip pucker / funnel / blowing posture) from webcam
 * using MediaPipe FaceLandmarker blendshapes. Enables silent hands-free woodwind playing
 * without requiring a microphone.
 */
export class EmbouchureTracker {
  private landmarker: FaceLandmarker | null = null;
  private ready = false;
  private smoothedStrength = 0;

  public async initialize(): Promise<void> {
    if (this.ready) return;
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
    this.landmarker = await FaceLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: FACE_MODEL_CDN,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
    this.ready = true;
  }

  public detect(video: HTMLVideoElement, timestampMs: number, threshold = 0.28): EmbouchureState {
    if (!this.ready || !this.landmarker) {
      return { strength: 0, isBlowing: false };
    }
    const result = this.landmarker.detectForVideo(video, timestampMs);
    const categories = result.faceBlendshapes?.[0]?.categories;
    if (!categories || categories.length === 0) {
      this.smoothedStrength *= 0.7;
      return { strength: this.smoothedStrength, isBlowing: this.smoothedStrength >= threshold };
    }

    let pucker = 0;
    let funnel = 0;
    let cheekPuff = 0;

    for (const c of categories) {
      if (c.categoryName === 'mouthPucker') pucker = c.score;
      else if (c.categoryName === 'mouthFunnel') funnel = c.score;
      else if (c.categoryName === 'cheekPuff') cheekPuff = c.score;
    }

    const rawStrength = Math.min(1, pucker * 0.75 + funnel * 0.55 + cheekPuff * 0.35);
    this.smoothedStrength = this.smoothedStrength * 0.65 + rawStrength * 0.35;

    return {
      strength: Number(this.smoothedStrength.toFixed(3)),
      isBlowing: this.smoothedStrength >= threshold,
    };
  }

  public dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
    this.ready = false;
  }
}
