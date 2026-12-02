import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { FINGER_BIT, type InstrumentId } from '@music-sim/instrument-core';
import { EmbouchureTracker } from './embouchureDetector';
import { HandLandmarkSmoother } from './smoother';
import {
  DEFAULT_CALIBRATION,
  type CalibrationProfile,
  type Landmark3D,
  type TargetZone,
  type TrackedHand,
  type VisionFrameResult,
} from './types';
import type { VisionWorkerInMessage, VisionWorkerOutMessage } from './visionWorker';

const FINGERTIP_INDICES = [4, 8, 12, 16, 20] as const;
const PIP_INDICES = [3, 6, 10, 14, 18] as const;
const MCP_INDICES = [2, 5, 9, 13, 17] as const;

// 10 white keys (C4..E5) cleanly mapped to 10 fingers across both hands
const PIANO_WHITE_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16] as const;
const PIANO_NOTE_LABELS_TR = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si', 'Do5', 'Re5', 'Mi5'] as const;

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const HAND_MODEL_CDN =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const CALIBRATION_HOLD_MS = 1600;

export type VisionStatus = 'idle' | 'initializing' | 'running' | 'error';

/**
 * Precision MediaPipe HandLandmarker + delta-calibrated FaceLandmarker tracker.
 * Enforces a strict 10-finger (2-hand) calibration gate so zero accidental notes fire
 * before both hands are recognized, calibrated, and aligned to the instrument guide.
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

  private smoother = new HandLandmarkSmoother(60, 1.5, 0.3);
  private calibration: CalibrationProfile = { ...DEFAULT_CALIBRATION };
  private status: VisionStatus = 'idle';

  private activeInstrument: InstrumentId = 'piano';
  private baseMidi = 60;

  // Calibration stability accumulation
  private calHoldStartMs: number | null = null;
  private lastCalAnchor: { lx: number; ly: number; rx: number; ry: number } | null = null;

  // Per-finger strike hysteresis state
  private activeFingerNotes = new Map<string, number>();
  private lastTipY = new Map<string, number>();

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

  public setInstrument(instrument: InstrumentId): void {
    if (this.activeInstrument !== instrument) {
      this.activeInstrument = instrument;
      // Require fresh posture calibration when switching instrument type
      this.resetCalibration();
    }
  }

  public resetCalibration(): void {
    this.calibration = {
      ...DEFAULT_CALIBRATION,
      state: 'calibrating',
      progress: 0,
      fingerRestY: {},
      woodwindZones: [],
    };
    this.calHoldStartMs = null;
    this.lastCalAnchor = null;
    this.activeFingerNotes.clear();
    this.lastTipY.clear();
  }

  public async setEmbouchureTracking(enabled: boolean): Promise<void> {
    this.embouchureEnabled = enabled;
    if (enabled) {
      try {
        await this.embouchureTracker.initialize();
        // Capture current relaxed mouth as baseline if already calibrated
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
    return {
      ...this.calibration,
      fingerRestY: { ...this.calibration.fingerRestY },
      woodwindZones: this.calibration.woodwindZones.map((z) => ({ ...z })),
    };
  }

  public async start(videoElement: HTMLVideoElement): Promise<void> {
    if (this.status === 'running' || this.status === 'initializing') return;
    this.videoEl = videoElement;
    this.setStatus('initializing');
    this.resetCalibration();

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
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
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.6,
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
    this.activeFingerNotes.clear();
    this.lastTipY.clear();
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
    const hands: TrackedHand[] = [];
    const timestampSec = timestampMs / 1000;

    for (let i = 0; i < rawLandmarksList.length; i++) {
      const mirrored: Landmark3D[] = rawLandmarksList[i].map((lm) => ({
        x: 1 - lm.x,
        y: lm.y,
        z: lm.z,
      }));
      const handedness: 'Left' | 'Right' = handednesses[i] ?? (i === 0 ? 'Left' : 'Right');
      const smoothed = this.smoother.smooth(`${handedness}-${i}`, mirrored, timestampSec);
      const curls = computeFingerCurls(smoothed);
      hands.push({ handedness, landmarks: smoothed, curls });
    }

    // Assign spatial Left/Right consistently (leftmost wrist = Left hand, rightmost = Right hand)
    const sortedHands = [...hands].sort((a, b) => a.landmarks[0].x - b.landmarks[0].x);
    const leftHand = sortedHands.length >= 2 ? sortedHands[0] : hands.find((h) => h.handedness === 'Left');
    const rightHand = sortedHands.length >= 2 ? sortedHands[1] : hands.find((h) => h.handedness === 'Right');
    if (sortedHands.length >= 2) {
      sortedHands[0].handedness = 'Left';
      sortedHands[1].handedness = 'Right';
    }

    // Count clearly visible fingertips inside camera frame [0.02..0.98]
    const detectedFingerCount = countVisibleFingers(hands);
    const hasBothHands = Boolean(leftHand && rightHand && detectedFingerCount === 10);

    // Delta-calibrated embouchure (subtract relaxed face baseline so closed lips = 0%)
    const deltaEmbouchure = Math.max(
      0,
      Math.min(1, (this.rawEmbouchureStrength - this.calibration.neutralEmbouchure - 0.1) * 2.2)
    );
    const embouchure = {
      strength: Number(deltaEmbouchure.toFixed(2)),
      isBlowing: deltaEmbouchure >= 0.25,
    };

    // STEP 1: Mandatory 10-Finger Calibration Gate
    if (this.calibration.state !== 'calibrated') {
      this.calibration.state = 'calibrating';
      if (!hasBothHands || !leftHand || !rightHand) {
        this.calHoldStartMs = null;
        this.lastCalAnchor = null;
        this.calibration.progress = 0;
        this.onFrame?.({
          hands: sortedHands,
          detectedFingerCount,
          hasBothHands: false,
          isArmed: false,
          lockReasonTr: `Kalibrasyon için 2 elinizi (10 parmak) kameraya açık gösterin (${detectedFingerCount}/10)`,
          calibration: this.getCalibration(),
          targetZones: this.buildPreviewZones(),
          pianoPressedMidis: [],
          woodwindMask: 0,
          embouchure,
          usingWorker,
          processingMs,
          timestamp: timestampMs,
        });
        return;
      }

      // Check steadiness of both hands
      const anchor = {
        lx: leftHand.landmarks[9].x,
        ly: leftHand.landmarks[9].y,
        rx: rightHand.landmarks[9].x,
        ry: rightHand.landmarks[9].y,
      };
      const moved =
        this.lastCalAnchor &&
        (Math.abs(anchor.lx - this.lastCalAnchor.lx) > 0.035 ||
          Math.abs(anchor.ly - this.lastCalAnchor.ly) > 0.035 ||
          Math.abs(anchor.rx - this.lastCalAnchor.rx) > 0.035 ||
          Math.abs(anchor.ry - this.lastCalAnchor.ry) > 0.035);

      if (moved || this.calHoldStartMs === null) {
        this.calHoldStartMs = timestampMs;
        this.lastCalAnchor = anchor;
      }

      const elapsed = timestampMs - this.calHoldStartMs;
      this.calibration.progress = Math.min(1, elapsed / CALIBRATION_HOLD_MS);

      if (elapsed >= CALIBRATION_HOLD_MS) {
        this.completeCalibration(leftHand, rightHand);
      } else {
        this.onFrame?.({
          hands: sortedHands,
          detectedFingerCount,
          hasBothHands: true,
          isArmed: false,
          lockReasonTr: `10 parmak algılandı! Kalibrasyon için ellerinizi sabit tutun (%${Math.round(this.calibration.progress * 100)})`,
          calibration: this.getCalibration(),
          targetZones: this.buildPreviewZones(),
          pianoPressedMidis: [],
          woodwindMask: 0,
          embouchure,
          usingWorker,
          processingMs,
          timestamp: timestampMs,
        });
        return;
      }
    }

    // STEP 2: Hard 10-Finger Active Safety Gate — NEVER play if hands leave frame!
    if (!hasBothHands || !leftHand || !rightHand) {
      this.activeFingerNotes.clear();
      this.onFrame?.({
        hands: sortedHands,
        detectedFingerCount,
        hasBothHands: false,
        isArmed: false,
        lockReasonTr: `Çalmaya devam etmek için 2 el / 10 parmak görünür olmalı (${detectedFingerCount}/10)`,
        calibration: this.getCalibration(),
        targetZones: this.getCurrentTargetZones(new Set(), 0),
        pianoPressedMidis: [],
        woodwindMask: 0,
        embouchure,
        usingWorker,
        processingMs,
        timestamp: timestampMs,
      });
      return;
    }

    // STEP 3: Calibrated + 10 Fingers Armed Detection
    if (this.activeInstrument === 'piano') {
      const pressed = this.detectCalibratedPiano(leftHand, rightHand);
      const pressedSet = new Set(pressed);
      this.onFrame?.({
        hands: sortedHands,
        detectedFingerCount,
        hasBothHands: true,
        isArmed: true,
        lockReasonTr: null,
        calibration: this.getCalibration(),
        targetZones: this.getCurrentTargetZones(pressedSet, 0),
        pianoPressedMidis: pressed,
        woodwindMask: 0,
        embouchure,
        usingWorker,
        processingMs,
        timestamp: timestampMs,
      });
    } else {
      const { mask, zones, aligned } = this.detectCalibratedWoodwind(leftHand, rightHand);
      this.onFrame?.({
        hands: sortedHands,
        detectedFingerCount,
        hasBothHands: true,
        isArmed: aligned,
        lockReasonTr: aligned
          ? null
          : 'Parmaklarınızı ekrandaki enstrüman delik hedeflerine yaklaştırın',
        calibration: this.getCalibration(),
        targetZones: zones,
        pianoPressedMidis: [],
        woodwindMask: aligned ? mask : 0,
        embouchure,
        usingWorker,
        processingMs,
        timestamp: timestampMs,
      });
    }
  }

  private completeCalibration(leftHand: TrackedHand, rightHand: TrackedHand): void {
    const fingerRestY: Record<string, number> = {};
    let minX = 1;
    let maxX = 0;
    let sumY = 0;

    for (const hand of [leftHand, rightHand]) {
      FINGERTIP_INDICES.forEach((tipIdx, fIdx) => {
        const pt = hand.landmarks[tipIdx];
        fingerRestY[`${hand.handedness}-${fIdx}`] = pt.y;
        minX = Math.min(minX, pt.x);
        maxX = Math.max(maxX, pt.x);
        sumY += pt.y;
      });
    }

    const palmL = dist3(leftHand.landmarks[0], leftHand.landmarks[9]);
    const palmR = dist3(rightHand.landmarks[0], rightHand.landmarks[9]);
    const palmScale = Math.max(0.08, (palmL + palmR) / 2);

    const avgRestY = sumY / 10;
    const pianoLeftX = Math.max(0.06, minX - 0.04);
    const pianoRightX = Math.min(0.94, maxX + 0.04);
    const pianoHitPlaneY = Math.min(0.88, avgRestY + palmScale * 0.3);

    // Anchor woodwind target holes directly to where the user's hands comfortably sit
    const woodwindZones = this.buildWoodwindZonesForHands(leftHand, rightHand, palmScale);

    this.calibration = {
      state: 'calibrated',
      progress: 1,
      pianoHitPlaneY,
      pianoLeftX,
      pianoRightX,
      fingerRestY,
      palmScale,
      woodwindCurlThreshold: 0.48,
      woodwindZones,
      neutralEmbouchure: this.rawEmbouchureStrength,
      calibratedAt: Date.now(),
    };
  }

  private buildWoodwindZonesForHands(
    leftHand: TrackedHand,
    rightHand: TrackedHand,
    palmScale: number
  ): TargetZone[] {
    const radius = Math.max(0.032, Math.min(0.055, palmScale * 0.28));

    if (this.activeInstrument === 'flute') {
      // Transverse flute: horizontal row of 6 tone holes + thumb
      const centerY = (leftHand.landmarks[8].y + rightHand.landmarks[8].y) / 2;
      const startX = Math.max(0.18, Math.min(leftHand.landmarks[8].x, 0.32));
      const endX = Math.min(0.84, Math.max(rightHand.landmarks[16].x, 0.72));
      const step = (endX - startX) / 6;

      return [
        { id: 'thumb', label: 'Başp', fingerHint: 'Sol Başp', x: startX - step * 0.5, y: centerY + 0.065, radius, covered: false, bit: FINGER_BIT.THUMB },
        { id: 'l1', label: 'S1', fingerHint: 'Sol İşaret', x: startX + step * 0, y: centerY, radius, covered: false, bit: FINGER_BIT.L1 },
        { id: 'l2', label: 'S2', fingerHint: 'Sol Orta', x: startX + step * 1, y: centerY, radius, covered: false, bit: FINGER_BIT.L2 },
        { id: 'l3', label: 'S3', fingerHint: 'Sol Yüzük', x: startX + step * 2, y: centerY, radius, covered: false, bit: FINGER_BIT.L3 },
        { id: 'r1', label: 'G1', fingerHint: 'Sağ İşaret', x: startX + step * 3.6, y: centerY, radius, covered: false, bit: FINGER_BIT.R1 },
        { id: 'r2', label: 'G2', fingerHint: 'Sağ Orta', x: startX + step * 4.6, y: centerY, radius, covered: false, bit: FINGER_BIT.R2 },
        { id: 'r3', label: 'G3', fingerHint: 'Sağ Yüzük', x: startX + step * 5.6, y: centerY, radius, covered: false, bit: FINGER_BIT.R3 },
      ];
    }

    // Clarinet, Recorder, Saxophone: vertical/ergonomic column aligned to screen center
    const cx = 0.5;
    const topY = 0.28;
    const stepY = 0.088;

    return [
      { id: 'thumb', label: 'Başp', fingerHint: 'Sol Başp', x: cx - 0.095, y: topY, radius, covered: false, bit: FINGER_BIT.THUMB },
      { id: 'l1', label: 'S1', fingerHint: 'Sol İşaret', x: cx, y: topY, radius, covered: false, bit: FINGER_BIT.L1 },
      { id: 'l2', label: 'S2', fingerHint: 'Sol Orta', x: cx, y: topY + stepY, radius, covered: false, bit: FINGER_BIT.L2 },
      { id: 'l3', label: 'S3', fingerHint: 'Sol Yüzük', x: cx, y: topY + stepY * 2, radius, covered: false, bit: FINGER_BIT.L3 },
      { id: 'r1', label: 'G1', fingerHint: 'Sağ İşaret', x: cx, y: topY + stepY * 3.4, radius, covered: false, bit: FINGER_BIT.R1 },
      { id: 'r2', label: 'G2', fingerHint: 'Sağ Orta', x: cx, y: topY + stepY * 4.4, radius, covered: false, bit: FINGER_BIT.R2 },
      { id: 'r3', label: 'G3', fingerHint: 'Sağ Yüzük', x: cx, y: topY + stepY * 5.4, radius, covered: false, bit: FINGER_BIT.R3 },
    ];
  }

  private buildPreviewZones(): TargetZone[] {
    if (this.activeInstrument === 'piano') {
      return PIANO_WHITE_SEMITONES.map((semi, idx) => ({
        id: `key-${idx}`,
        label: PIANO_NOTE_LABELS_TR[idx],
        fingerHint: idx < 5 ? `Sol ${5 - idx}` : `Sağ ${idx - 4}`,
        x: 0.14 + (idx + 0.5) * (0.72 / PIANO_WHITE_SEMITONES.length),
        y: 0.64,
        radius: 0.032,
        covered: false,
        midi: this.baseMidi + semi,
      }));
    }
    const radius = 0.038;
    if (this.activeInstrument === 'flute') {
      return [
        { id: 'l1', label: 'S1', fingerHint: 'Sol 1', x: 0.24, y: 0.48, radius, covered: false, bit: FINGER_BIT.L1 },
        { id: 'l2', label: 'S2', fingerHint: 'Sol 2', x: 0.33, y: 0.48, radius, covered: false, bit: FINGER_BIT.L2 },
        { id: 'l3', label: 'S3', fingerHint: 'Sol 3', x: 0.42, y: 0.48, radius, covered: false, bit: FINGER_BIT.L3 },
        { id: 'r1', label: 'G1', fingerHint: 'Sağ 1', x: 0.56, y: 0.48, radius, covered: false, bit: FINGER_BIT.R1 },
        { id: 'r2', label: 'G2', fingerHint: 'Sağ 2', x: 0.65, y: 0.48, radius, covered: false, bit: FINGER_BIT.R2 },
        { id: 'r3', label: 'G3', fingerHint: 'Sağ 3', x: 0.74, y: 0.48, radius, covered: false, bit: FINGER_BIT.R3 },
      ];
    }
    return [
      { id: 'thumb', label: 'Başp', fingerHint: 'Sol Başp', x: 0.405, y: 0.28, radius, covered: false, bit: FINGER_BIT.THUMB },
      { id: 'l1', label: 'S1', fingerHint: 'Sol 1', x: 0.5, y: 0.28, radius, covered: false, bit: FINGER_BIT.L1 },
      { id: 'l2', label: 'S2', fingerHint: 'Sol 2', x: 0.5, y: 0.368, radius, covered: false, bit: FINGER_BIT.L2 },
      { id: 'l3', label: 'S3', fingerHint: 'Sol 3', x: 0.5, y: 0.456, radius, covered: false, bit: FINGER_BIT.L3 },
      { id: 'r1', label: 'G1', fingerHint: 'Sağ 1', x: 0.5, y: 0.58, radius, covered: false, bit: FINGER_BIT.R1 },
      { id: 'r2', label: 'G2', fingerHint: 'Sağ 2', x: 0.5, y: 0.668, radius, covered: false, bit: FINGER_BIT.R2 },
      { id: 'r3', label: 'G3', fingerHint: 'Sağ 3', x: 0.5, y: 0.756, radius, covered: false, bit: FINGER_BIT.R3 },
    ];
  }

  private getCurrentTargetZones(pressedMidis: Set<number>, mask: number): TargetZone[] {
    if (this.activeInstrument === 'piano') {
      const span = Math.max(0.25, this.calibration.pianoRightX - this.calibration.pianoLeftX);
      const keyW = span / PIANO_WHITE_SEMITONES.length;
      return PIANO_WHITE_SEMITONES.map((semi, idx) => {
        const midi = this.baseMidi + semi;
        return {
          id: `key-${idx}`,
          label: PIANO_NOTE_LABELS_TR[idx],
          fingerHint: idx < 5 ? `Sol` : `Sağ`,
          x: this.calibration.pianoLeftX + (idx + 0.5) * keyW,
          y: this.calibration.pianoHitPlaneY,
          radius: keyW * 0.42,
          covered: pressedMidis.has(midi),
          midi,
        };
      });
    }

    return this.calibration.woodwindZones.map((z) => ({
      ...z,
      covered: z.bit ? (mask & z.bit) !== 0 : false,
    }));
  }

  /**
   * Calibrated Piano detector: each of the 10 fingertips must dip cleanly below its own
   * calibrated resting baseline with deliberate downward movement (zero accidental notes).
   */
  private detectCalibratedPiano(leftHand: TrackedHand, rightHand: TrackedHand): number[] {
    const pressed = new Set<number>();
    const dipThreshold = Math.max(0.038, this.calibration.palmScale * 0.28);
    const releaseMargin = dipThreshold * 0.55;
    const span = Math.max(0.25, this.calibration.pianoRightX - this.calibration.pianoLeftX);

    for (const hand of [leftHand, rightHand]) {
      FINGERTIP_INDICES.forEach((tipIdx, fIdx) => {
        const fingerKey = `${hand.handedness}-${fIdx}`;
        const tip = hand.landmarks[tipIdx];
        const restY = this.calibration.fingerRestY[fingerKey] ?? this.calibration.pianoHitPlaneY - dipThreshold;
        const prevY = this.lastTipY.get(fingerKey) ?? tip.y;
        const vy = tip.y - prevY;
        this.lastTipY.set(fingerKey, tip.y);

        const dip = tip.y - restY;
        const currentMidi = this.activeFingerNotes.get(fingerKey);

        if (currentMidi === undefined) {
          // Require clear intentional dip below this finger's own calibrated rest height
          if (dip >= dipThreshold && vy > 0.004) {
            const normX = Math.max(0, Math.min(0.999, (tip.x - this.calibration.pianoLeftX) / span));
            const keyIdx = Math.floor(normX * PIANO_WHITE_SEMITONES.length);
            const midi = this.baseMidi + PIANO_WHITE_SEMITONES[keyIdx];
            this.activeFingerNotes.set(fingerKey, midi);
            pressed.add(midi);
          }
        } else {
          if (dip < releaseMargin) {
            this.activeFingerNotes.delete(fingerKey);
          } else {
            pressed.add(currentMidi);
          }
        }
      });
    }

    return Array.from(pressed).sort((a, b) => a - b);
  }

  /**
   * Spatial target-hole woodwind detector:
   * A hole ONLY closes when the user's corresponding fingertip physically aligns over
   * that target circle on screen!
   */
  private detectCalibratedWoodwind(
    leftHand: TrackedHand,
    rightHand: TrackedHand
  ): { mask: number; zones: TargetZone[]; aligned: boolean } {
    const tipMap: Record<string, Landmark3D> = {
      thumb: leftHand.landmarks[4],
      l1: leftHand.landmarks[8],
      l2: leftHand.landmarks[12],
      l3: leftHand.landmarks[16],
      r1: rightHand.landmarks[8],
      r2: rightHand.landmarks[12],
      r3: rightHand.landmarks[16],
    };

    let mask = 0;
    let nearCount = 0;

    const zones = this.calibration.woodwindZones.map((zone) => {
      const tip = tipMap[zone.id];
      if (!tip) return { ...zone, covered: false };

      const dx = tip.x - zone.x;
      const dy = tip.y - zone.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Hand is "near" the instrument zone if within 3.2x hole radius
      if (dist <= zone.radius * 3.4) {
        nearCount++;
      }

      // Hole is covered when fingertip physically enters the target circle
      const covered = dist <= zone.radius * 1.25;
      if (covered && zone.bit) {
        mask |= zone.bit;
      }

      return { ...zone, covered };
    });

    // Octave/Register key triggers via left pinky curl ONLY when hands are aligned on instrument
    const aligned = nearCount >= 3;
    if (aligned && leftHand.curls[4] >= 0.65) {
      mask |= FINGER_BIT.OCTAVE;
    }

    return { mask, zones, aligned };
  }

  private setStatus(status: VisionStatus, errorMessage?: string): void {
    this.status = status;
    this.onStatus?.(status, errorMessage);
  }
}

function countVisibleFingers(hands: TrackedHand[]): number {
  let count = 0;
  for (const hand of hands.slice(0, 2)) {
    for (const tipIdx of FINGERTIP_INDICES) {
      const pt = hand.landmarks[tipIdx];
      if (pt && pt.x > 0.01 && pt.x < 0.99 && pt.y > 0.01 && pt.y < 0.99) {
        count++;
      }
    }
  }
  return Math.min(10, count);
}

function computeFingerCurls(lm: Landmark3D[]): [number, number, number, number, number] {
  const wrist = lm[0];
  const curls: number[] = [];

  for (let i = 0; i < 5; i++) {
    const mcp = lm[MCP_INDICES[i]];
    const pip = lm[PIP_INDICES[i]];
    const tip = lm[FINGERTIP_INDICES[i]];

    const distMcp = dist3(wrist, mcp);
    const distPip = dist3(wrist, pip);
    const distTip = dist3(wrist, tip);

    if (i === 0) {
      const indexMcp = lm[5];
      const palmScale = Math.max(0.05, dist3(wrist, lm[9]));
      const thumbSpread = dist3(tip, indexMcp) / palmScale;
      const curl = 1 - Math.max(0, Math.min(1, (thumbSpread - 0.22) / 0.52));
      curls.push(curl);
    } else {
      const denom = Math.max(0.02, distPip - distMcp * 0.45);
      const ratio = (distTip - distMcp * 0.85) / (denom * 1.65);
      const curl = 1 - Math.max(0, Math.min(1, ratio));
      curls.push(curl);
    }
  }

  return curls as [number, number, number, number, number];
}

function dist3(a: Landmark3D, b: Landmark3D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z - b.z) * 0.5;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
