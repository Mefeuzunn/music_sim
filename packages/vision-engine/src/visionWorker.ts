import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

export interface WorkerInitMessage {
  type: 'init';
  wasmUrl: string;
  modelUrl: string;
}

export interface WorkerFrameMessage {
  type: 'frame';
  bitmap: ImageBitmap;
  timestampMs: number;
}

export interface WorkerDisposeMessage {
  type: 'dispose';
}

export type VisionWorkerInMessage =
  | WorkerInitMessage
  | WorkerFrameMessage
  | WorkerDisposeMessage;

export interface VisionWorkerOutMessage {
  type: 'ready' | 'result' | 'error';
  landmarks?: Array<Array<{ x: number; y: number; z: number }>>;
  handednesses?: Array<'Left' | 'Right'>;
  processingMs?: number;
  timestampMs?: number;
  error?: string;
}

let landmarker: HandLandmarker | null = null;

self.onmessage = async (event: MessageEvent<VisionWorkerInMessage>) => {
  const msg = event.data;

  if (msg.type === 'init') {
    try {
      const vision = await FilesetResolver.forVisionTasks(msg.wasmUrl);
      landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: msg.modelUrl,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
      const out: VisionWorkerOutMessage = { type: 'ready' };
      self.postMessage(out);
    } catch (err) {
      const out: VisionWorkerOutMessage = {
        type: 'error',
        error: err instanceof Error ? err.message : 'Worker MediaPipe init failed',
      };
      self.postMessage(out);
    }
    return;
  }

  if (msg.type === 'frame') {
    if (!landmarker) {
      msg.bitmap.close();
      return;
    }
    const t0 = performance.now();
    try {
      const detection = landmarker.detectForVideo(msg.bitmap, msg.timestampMs);
      const processingMs = performance.now() - t0;
      const handednesses: Array<'Left' | 'Right'> = (detection.handednesses ?? []).map((h) =>
        h[0]?.categoryName === 'Left' ? 'Right' : 'Left'
      );
      const out: VisionWorkerOutMessage = {
        type: 'result',
        landmarks: detection.landmarks ?? [],
        handednesses,
        processingMs: Number(processingMs.toFixed(1)),
        timestampMs: msg.timestampMs,
      };
      self.postMessage(out);
    } catch (err) {
      const out: VisionWorkerOutMessage = {
        type: 'error',
        error: err instanceof Error ? err.message : 'Worker detection error',
      };
      self.postMessage(out);
    } finally {
      msg.bitmap.close();
    }
    return;
  }

  if (msg.type === 'dispose') {
    landmarker?.close();
    landmarker = null;
  }
};
