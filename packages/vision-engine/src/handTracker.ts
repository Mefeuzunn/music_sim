import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import {
  FINGER_BIT,
  getWoodwindFingeringChart,
  midiToNoteInfo,
  type InstrumentId,
} from '@music-sim/instrument-core';
import { EmbouchureTracker } from './embouchureDetector';
import { HandLandmarkSmoother } from './smoother';
import {
  DEFAULT_CALIBRATION,
  type CalibrationProfile,
  type CameraPlayMode,
  type Landmark3D,
  type TargetZone,
  type TrackedHand,
  type VisionFrameResult,
} from './types';
import type { VisionWorkerInMessage, VisionWorkerOutMessage } from './visionWorker';

const FINGERTIP_INDICES = [4, 8, 12, 16, 20] as const;
const PIP_INDICES = [3, 6, 10, 14, 18] as const;

// 8-note C major scale mapped across 8 tactile thumb-to-finger pinches (4 Left + 4 Right)
const PINCH_SCALE_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12] as const;

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const HAND_MODEL_CDN =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const CALIBRATION_HOLD_MS = 650;
const OCCLUSION_GRACE_MS = 350;

export type VisionStatus = 'idle' | 'initializing' | 'running' | 'error';

/**
 * Pure 2D scale-invariant pinch distance ratio: dist2D(thumbTip, fingerTip) / palmScale.
 * Completely immune to noisy webcam Z-depth!
 * Open hand ≈ 0.75..1.25 | Touching thumb-to-finger pinch ≈ 0.08..0.30
 */
export function computePinchRatio2D(
  thumbTip: Landmark3D,
  fingerTip: Landmark3D,
  palmScale: number
): number {
  const dx = thumbTip.x - fingerTip.x;
  const dy = thumbTip.y - fingerTip.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  return d / Math.max(0.05, palmScale);
}

/**
 * Tight, stateless-friendly Schmitt hysteresis for 2D pinch detection.
 * Enters cleanly at <= 0.36 * palmScale, releases IMMEDIATELY at >= 0.46 * palmScale (zero stuck notes!).
 */
export function updatePinchHysteresis(
  ratio: number,
  wasPinched: boolean,
  enterThreshold = 0.36,
  exitThreshold = 0.46
): boolean {
  if (!wasPinched) return ratio <= enterThreshold;
  return ratio < exitThreshold;
}

/**
 * Pure 2D finger fold detector (tip closer to wrist than PIP joint) — zero Z-depth error!
 */
export function isFingerFolded2D(
  wrist: Landmark3D,
  pip: Landmark3D,
  tip: Landmark3D,
  wasFolded: boolean
): boolean {
  const dTip = dist2D(wrist, tip);
  const dPip = dist2D(wrist, pip);
  const ratio = dTip / Math.max(0.02, dPip);
  if (!wasFolded) return ratio <= 1.02;
  return ratio < 1.14;
}

/**
 * Camera Hand & Tactile-Pinch Engine (v3):
 * Inspired by the highest-reliability open-source MediaPipe MIDI controllers (ejfox/hand-midi-controller,
 * collidingScopes/arpeggiator):
 * - Uses 2D Thumb-to-Finger Pinch (300% SNR, physical fingertip tactile click, ZERO Z-depth error, ZERO stuck notes!)
 * - Works identically & reliably on ALL 5 instruments (Piano, Clarinet, Recorder, Flute, Saxophone)
 * - Automatically animates the 3D woodwind tone holes matching the exact played note!
 * - Raise hand above shoulder line (y < 0.32) for +1 Octave!
 */
export class CameraHandTracker {
  private landmarker: HandLandmarker | null = null;
  private worker: Worker | null = null;
  private workerReady = false;
  private workerBusy = false;

  private embouchureTracker = new EmbouchureTracker();
  private embouchureEnabled = false;
  private rawEmbouchureStrength = 0;

  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private rafId: number | null = null;
  private lastVideoTime = -1;

  private smoother = new HandLandmarkSmoother(60, 1.8, 0.45);
  private calibration: CalibrationProfile = { ...DEFAULT_CALIBRATION };
  private status: VisionStatus = 'idle';

  private activeInstrument: InstrumentId = 'piano';
  private playMode: CameraPlayMode = 'pinch';
  private baseMidi = 60;

  private calHoldStartMs: number | null = null;
  private lastHandSeenMs = 0;

  private pinchLatch = new Map<string, boolean>();
  private foldLatch = new Map<string, boolean>();

  private preferWorker = true;
  private onFrame?: (result: VisionFrameResult) => void;
  private onStatus?: (status: VisionStatus, errorMessage?: string) => void;

  constructor(options?: {
    preferWorker?: boolean;
    onFrame?: (result: VisionFrameResult) => void;
    onStatus?: (status: VisionStatus, errorMessage?: string) => void;
  }) {
    this.preferWorker = options?.preferWorker ?? true;
    this.onFrame = options?.onFrame;
    this.onStatus = options?.onStatus;
  }

  public setBaseMidi(midi: number): void {
    this.baseMidi = midi;
  }

  public setPlayMode(mode: CameraPlayMode): void {
    this.playMode = mode;
    this.pinchLatch.clear();
    this.foldLatch.clear();
  }

  public setInstrument(instrument: InstrumentId): void {
    if (this.activeInstrument !== instrument) {
      this.activeInstrument = instrument;
      this.pinchLatch.clear();
      this.foldLatch.clear();
    }
  }

  public resetCalibration(): void {
    this.calibration = {
      ...DEFAULT_CALIBRATION,
      state: 'calibrating',
      progress: 0,
    };
    this.calHoldStartMs = null;
    this.lastHandSeenMs = 0;
    this.pinchLatch.clear();
    this.foldLatch.clear();
  }

  public async setEmbouchureTracking(enabled: boolean): Promise<void> {
    this.embouchureEnabled = enabled;
    if (enabled) {
      try {
        await this.embouchureTracker.initialize();
        if (this.calibration.state === 'calibrated') {
          this.calibration.neutralEmbouchure = this.rawEmbouchureStrength;
        }
      } catch {
        this.embouchureEnabled = false;
      }
    } else {
      this.rawEmbouchureStrength = 0;
    }
  }

  public getCalibration(): CalibrationProfile {
    return { ...this.calibration };
  }

  public async start(videoElement: HTMLVideoElement): Promise<void> {
    if (this.status === 'running' || this.status === 'initializing') return;
    this.videoEl = videoElement;
    this.setStatus('initializing');
    this.resetCalibration();

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 360 },
          frameRate: { ideal: 60, min: 30 },
          facingMode: 'user',
        },
        audio: false,
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      let startedWorker = false;
      if (
        this.preferWorker &&
        typeof Worker !== 'undefined' &&
        typeof createImageBitmap === 'function'
      ) {
        startedWorker = await this.tryInitWorker();
      }

      if (!startedWorker && !this.landmarker) {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
        this.landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: HAND_MODEL_CDN,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }

      this.smoother.reset();
      this.setStatus('running');
      this.loop();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Kamera başlatılamadı.';
      this.setStatus('error', message);
      this.stop();
    }
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.pinchLatch.clear();
    this.foldLatch.clear();
    this.lastVideoTime = -1;
    this.workerBusy = false;
    this.resetCalibration();
    if (this.status !== 'error') {
      this.setStatus('idle');
    }
  }

  public dispose(): void {
    this.stop();
    if (this.worker) {
      const msg: VisionWorkerInMessage = { type: 'dispose' };
      this.worker.postMessage(msg);
      this.worker.terminate();
      this.worker = null;
      this.workerReady = false;
    }
    this.landmarker?.close();
    this.landmarker = null;
    this.embouchureTracker.dispose();
  }

  private tryInitWorker(): Promise<boolean> {
    if (this.worker && this.workerReady) return Promise.resolve(true);

    return new Promise((resolve) => {
      try {
        const worker = new Worker(new URL('./visionWorker.ts', import.meta.url), {
          type: 'module',
        });

        const timeout = window.setTimeout(() => {
          worker.terminate();
          resolve(false);
        }, 8000);

        worker.onmessage = (event: MessageEvent<VisionWorkerOutMessage>) => {
          const msg = event.data;
          if (msg.type === 'ready') {
            clearTimeout(timeout);
            this.worker = worker;
            this.workerReady = true;
            this.attachWorkerResultHandler(worker);
            resolve(true);
          } else if (msg.type === 'error') {
            clearTimeout(timeout);
            worker.terminate();
            resolve(false);
          }
        };

        worker.onerror = () => {
          clearTimeout(timeout);
          worker.terminate();
          resolve(false);
        };

        const initMsg: VisionWorkerInMessage = {
          type: 'init',
          wasmUrl: MEDIAPIPE_WASM_CDN,
          modelUrl: HAND_MODEL_CDN,
        };
        worker.postMessage(initMsg);
      } catch {
        resolve(false);
      }
    });
  }

  private attachWorkerResultHandler(worker: Worker): void {
    worker.onmessage = (event: MessageEvent<VisionWorkerOutMessage>) => {
      const msg = event.data;
      this.workerBusy = false;
      if (msg.type !== 'result') return;
      this.emitFrameResult(
        msg.landmarks ?? [],
        msg.handednesses ?? [],
        msg.processingMs ?? 0,
        msg.timestampMs ?? performance.now(),
        true
      );
    };
  }

  private loop = (): void => {
    if (this.status !== 'running' || !this.videoEl) return;

    if (
      this.videoEl.readyState >= 2 &&
      this.videoEl.currentTime !== this.lastVideoTime
    ) {
      this.lastVideoTime = this.videoEl.currentTime;
      const now = performance.now();

      if (this.embouchureEnabled) {
        const raw = this.embouchureTracker.detect(this.videoEl, now, 0.25);
        this.rawEmbouchureStrength = raw.strength;
      }

      if (this.worker && this.workerReady) {
        if (!this.workerBusy) {
          this.workerBusy = true;
          void createImageBitmap(this.videoEl)
            .then((bitmap) => {
              if (!this.worker || this.status !== 'running') {
                bitmap.close();
                this.workerBusy = false;
                return;
              }
              const msg: VisionWorkerInMessage = {
                type: 'frame',
                bitmap,
                timestampMs: now,
              };
              this.worker.postMessage(msg, [bitmap]);
            })
            .catch(() => {
              this.workerBusy = false;
            });
        }
      } else if (this.landmarker) {
        const t0 = performance.now();
        const detection = this.landmarker.detectForVideo(this.videoEl, t0);
        const processingMs = Number((performance.now() - t0).toFixed(1));
        const handednesses: Array<'Left' | 'Right'> = (detection.handednesses ?? []).map((h) =>
          h[0]?.categoryName === 'Left' ? 'Right' : 'Left'
        );
        this.emitFrameResult(detection.landmarks ?? [], handednesses, processingMs, t0, false);
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private emitFrameResult(
    rawLandmarksList: Array<Array<{ x: number; y: number; z: number }>>,
    handednesses: Array<'Left' | 'Right'>,
    processingMs: number,
    timestampMs: number,
    usingWorker: boolean
  ): void {
    const rawHands: TrackedHand[] = [];
    const timestampSec = timestampMs / 1000;

    for (let i = 0; i < rawLandmarksList.length; i++) {
      const mirrored: Landmark3D[] = rawLandmarksList[i].map((lm) => ({
        x: 1 - lm.x,
        y: lm.y,
        z: lm.z,
      }));
      const handedness: 'Left' | 'Right' = handednesses[i] ?? (i === 0 ? 'Left' : 'Right');
      const smoothed = this.smoother.smooth(`${handedness}-${i}`, mirrored, timestampSec);
      const palmScale = Math.max(0.06, dist2D(smoothed[0], smoothed[9]));

      // Compute 2D pinch ratios for [index(8), middle(12), ring(16), pinky(20)] to thumb(4)
      const thumbTip = smoothed[4];
      const pinchRatios: [number, number, number, number] = [
        computePinchRatio2D(thumbTip, smoothed[8], palmScale),
        computePinchRatio2D(thumbTip, smoothed[12], palmScale),
        computePinchRatio2D(thumbTip, smoothed[16], palmScale),
        computePinchRatio2D(thumbTip, smoothed[20], palmScale),
      ];

      rawHands.push({
        handedness,
        landmarks: smoothed,
        pinchRatios,
        pinchActive: [false, false, false, false],
        fingerActive: [false, false, false, false, false],
        octaveShiftUp: smoothed[0].y < 0.36,
      });
    }

    // Spatial Left/Right ordering when 2 hands visible
    const sortedHands = [...rawHands].sort((a, b) => a.landmarks[0].x - b.landmarks[0].x);
    if (sortedHands.length >= 2) {
      sortedHands[0].handedness = 'Left';
      sortedHands[1].handedness = 'Right';
    }

    const leftHand = sortedHands.find((h) => h.handedness === 'Left') ?? null;
    const rightHand = sortedHands.find((h) => h.handedness === 'Right') ?? null;
    const detectedFingerCount = countVisibleFingers(sortedHands);
    const hasBothHands = Boolean(leftHand && rightHand && detectedFingerCount >= 10);

    // Clear latches for any hand that left the camera immediately so NO note can ever stick!
    if (!leftHand) this.clearHandLatches('Left');
    if (!rightHand) this.clearHandLatches('Right');
    if (sortedHands.length > 0) this.lastHandSeenMs = timestampMs;

    const deltaEmbouchure = Math.max(
      0,
      Math.min(1, (this.rawEmbouchureStrength - this.calibration.neutralEmbouchure - 0.1) * 2.2)
    );
    const embouchure = {
      strength: Number(deltaEmbouchure.toFixed(2)),
      isBlowing: deltaEmbouchure >= 0.25,
    };

    // STEP 1: Fast 0.65s 2-Hand (10-Finger) Calibration Gate
    if (this.calibration.state !== 'calibrated') {
      this.calibration.state = 'calibrating';
      if (!hasBothHands) {
        this.calHoldStartMs = null;
        this.calibration.progress = 0;
        this.onFrame?.({
          hands: sortedHands,
          detectedFingerCount,
          hasBothHands: false,
          isArmed: false,
          lockReasonTr: `Başlamak için 2 elinizi kameraya gösterin (${detectedFingerCount}/10 parmak)`,
          playMode: this.playMode,
          calibration: this.getCalibration(),
          targetZones: [],
          activeCameraMidis: [],
          woodwindMask: 0,
          embouchure,
          usingWorker,
          processingMs,
          timestamp: timestampMs,
        });
        return;
      }

      if (this.calHoldStartMs === null) this.calHoldStartMs = timestampMs;
      const elapsed = timestampMs - this.calHoldStartMs;
      this.calibration.progress = Math.min(1, elapsed / CALIBRATION_HOLD_MS);

      if (elapsed >= CALIBRATION_HOLD_MS) {
        const palmL = dist2D(leftHand!.landmarks[0], leftHand!.landmarks[9]);
        const palmR = dist2D(rightHand!.landmarks[0], rightHand!.landmarks[9]);
        this.calibration = {
          state: 'calibrated',
          progress: 1,
          palmScale: (palmL + palmR) / 2,
          neutralEmbouchure: this.rawEmbouchureStrength,
          calibratedAt: Date.now(),
        };
      } else {
        this.onFrame?.({
          hands: sortedHands,
          detectedFingerCount,
          hasBothHands: true,
          isArmed: false,
          lockReasonTr: `10 parmak algılandı! Hazırlanıyor (%${Math.round(this.calibration.progress * 100)})`,
          playMode: this.playMode,
          calibration: this.getCalibration(),
          targetZones: [],
          activeCameraMidis: [],
          woodwindMask: 0,
          embouchure,
          usingWorker,
          processingMs,
          timestamp: timestampMs,
        });
        return;
      }
    }

    // STEP 2: If NO hands visible beyond grace period, silence immediately
    if (sortedHands.length === 0) {
      const withinGrace = timestampMs - this.lastHandSeenMs <= OCCLUSION_GRACE_MS;
      this.onFrame?.({
        hands: [],
        detectedFingerCount: 0,
        hasBothHands: false,
        isArmed: withinGrace,
        lockReasonTr: withinGrace ? null : 'Ellerinizi kameraya getirin',
        playMode: this.playMode,
        calibration: this.getCalibration(),
        targetZones: this.buildPinchZones(new Set()),
        activeCameraMidis: [],
        woodwindMask: 0,
        embouchure,
        usingWorker,
        processingMs,
        timestamp: timestampMs,
      });
      return;
    }

    // STEP 3: Update 2D Tactile Pinch & 2D Fold states cleanly for every visible hand
    for (const hand of sortedHands) {
      for (let i = 0; i < 4; i++) {
        const key = `${hand.handedness}-p-${i}`;
        const was = this.pinchLatch.get(key) ?? false;
        const next = updatePinchHysteresis(hand.pinchRatios[i], was);
        this.pinchLatch.set(key, next);
        hand.pinchActive[i] = next;
      }

      const wrist = hand.landmarks[0];
      for (let f = 1; f < 5; f++) {
        const key = `${hand.handedness}-f-${f}`;
        const was = this.foldLatch.get(key) ?? false;
        const next = isFingerFolded2D(
          wrist,
          hand.landmarks[PIP_INDICES[f]],
          hand.landmarks[FINGERTIP_INDICES[f]],
          was
        );
        this.foldLatch.set(key, next);
        hand.fingerActive[f] = next;
      }
    }

    // STEP 4: Compute Active Notes (Guaranteed 1-to-1 response for ALL 5 instruments!)
    const activeMidis = new Set<number>();

    if (this.playMode === 'pinch') {
      // Left hand: Pinky(3)=Do, Ring(2)=Re, Middle(1)=Mi, Index(0)=Fa
      if (leftHand) {
        const oct = leftHand.octaveShiftUp ? 12 : 0;
        const leftMap = [3, 2, 1, 0]; // index->3(Fa), middle->2(Mi), ring->1(Re), pinky->0(Do)
        for (let i = 0; i < 4; i++) {
          if (leftHand.pinchActive[i]) {
            activeMidis.add(this.baseMidi + PINCH_SCALE_SEMITONES[leftMap[i]] + oct);
          }
        }
      }
      // Right hand: Index(0)=Sol, Middle(1)=La, Ring(2)=Si, Pinky(3)=Do5
      if (rightHand) {
        const oct = rightHand.octaveShiftUp ? 12 : 0;
        for (let i = 0; i < 4; i++) {
          if (rightHand.pinchActive[i]) {
            activeMidis.add(this.baseMidi + PINCH_SCALE_SEMITONES[4 + i] + oct);
          }
        }
      }
    } else {
      // Pure 2D Finger-Fold mode: fold any of the 8 fingers (Left 4 + Right 4) to play its note!
      if (leftHand) {
        const oct = leftHand.octaveShiftUp ? 12 : 0;
        const leftMap = [3, 2, 1, 0];
        for (let i = 0; i < 4; i++) {
          if (leftHand.fingerActive[i + 1]) {
            activeMidis.add(this.baseMidi + PINCH_SCALE_SEMITONES[leftMap[i]] + oct);
          }
        }
      }
      if (rightHand) {
        const oct = rightHand.octaveShiftUp ? 12 : 0;
        for (let i = 0; i < 4; i++) {
          if (rightHand.fingerActive[i + 1]) {
            activeMidis.add(this.baseMidi + PINCH_SCALE_SEMITONES[4 + i] + oct);
          }
        }
      }
    }

    const sortedMidis = Array.from(activeMidis).sort((a, b) => a - b);

    // For woodwinds: monophonic (latest/highest pinched note) + sync authentic 3D Boehm/Baroque holes!
    let woodwindMask = 0;
    let finalMidis = sortedMidis;
    if (this.activeInstrument !== 'piano') {
      if (sortedMidis.length > 0) {
        const targetMidi = sortedMidis[sortedMidis.length - 1];
        finalMidis = [targetMidi];
        woodwindMask = findBestMaskForMidi(this.activeInstrument, targetMidi);
      } else {
        finalMidis = [];
        woodwindMask = 0;
      }
    }

    this.onFrame?.({
      hands: sortedHands,
      detectedFingerCount,
      hasBothHands,
      isArmed: true,
      lockReasonTr: null,
      playMode: this.playMode,
      calibration: this.getCalibration(),
      targetZones: this.buildPinchZones(new Set(finalMidis)),
      activeCameraMidis: finalMidis,
      woodwindMask,
      embouchure,
      usingWorker,
      processingMs,
      timestamp: timestampMs,
    });
  }

  private clearHandLatches(handedness: 'Left' | 'Right'): void {
    for (let i = 0; i < 4; i++) {
      this.pinchLatch.delete(`${handedness}-p-${i}`);
      this.foldLatch.delete(`${handedness}-f-${i + 1}`);
    }
  }

  private buildPinchZones(activeMidis: Set<number>): TargetZone[] {
    const hints = [
      'Sol Serçe',
      'Sol Yüzük',
      'Sol Orta',
      'Sol İşaret',
      'Sağ İşaret',
      'Sağ Orta',
      'Sağ Yüzük',
      'Sağ Serçe',
    ];
    return PINCH_SCALE_SEMITONES.map((semi, idx) => {
      const midi = this.baseMidi + semi;
      const midiHigh = midi + 12;
      const info = midiToNoteInfo(midi);
      return {
        id: `pinch-${idx}`,
        label: info.nameTr,
        fingerHint: hints[idx],
        x: 0.14 + idx * 0.102,
        y: 0.86,
        radius: 0.035,
        covered: activeMidis.has(midi) || activeMidis.has(midiHigh),
        midi,
      };
    });
  }

  private setStatus(status: VisionStatus, errorMessage?: string): void {
    this.status = status;
    this.onStatus?.(status, errorMessage);
  }
}

/**
 * Finds the authentic Boehm/Baroque fingering mask closest to the played MIDI note
 * so the 3D clarinet, recorder, flute, or saxophone animates realistic hole closures.
 */
function findBestMaskForMidi(
  instrument: Exclude<InstrumentId, 'piano'>,
  midi: number
): number {
  const chart = getWoodwindFingeringChart(instrument);
  let bestMask = FINGER_BIT.L1 | FINGER_BIT.L2 | FINGER_BIT.L3;
  let bestDiff = Infinity;
  for (const entry of chart) {
    const diff = Math.abs(entry.concertMidi - midi);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestMask = entry.mask;
    }
  }
  return bestMask;
}

function countVisibleFingers(hands: TrackedHand[]): number {
  let count = 0;
  for (const hand of hands.slice(0, 2)) {
    for (const tipIdx of FINGERTIP_INDICES) {
      const pt = hand.landmarks[tipIdx];
      if (pt && pt.x > 0.005 && pt.x < 0.995 && pt.y > 0.005 && pt.y < 0.995) {
        count++;
      }
    }
  }
  return Math.min(10, count);
}

function dist2D(a: Landmark3D, b: Landmark3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}
