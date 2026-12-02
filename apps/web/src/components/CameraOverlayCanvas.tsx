import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { InstrumentId } from '@music-sim/instrument-core';
import type { VisionFrameResult } from '@music-sim/vision-engine';

export interface CameraOverlayHandle {
  drawFrame: (frame: VisionFrameResult | null, instrument: InstrumentId) => void;
}

const FINGERTIP_INDICES = [4, 8, 12, 16, 20];
const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

/**
 * High-FPS 2D AR Calibration & Finger Alignment Guide Canvas overlaid 1:1 on the mirrored webcam.
 * Draws:
 * - 10-finger calibration zones & live progress arc before armed
 * - Piano calibrated 10-key virtual keyboard & strike plane
 * - Woodwind labeled finger target rings (Başp, S1-S3, G1-G3) with alignment guide lines
 */
export const CameraOverlayCanvas = forwardRef<CameraOverlayHandle>(function CameraOverlayCanvas(
  _props,
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(parent.clientWidth * dpr));
      canvas.height = Math.max(1, Math.floor(parent.clientHeight * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    return () => ro.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    drawFrame(frame: VisionFrameResult | null, instrument: InstrumentId) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (!frame) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { calibration, hands, targetZones, isArmed } = frame;

      // 1. Draw subtle 2D hand skeletons & fingertips aligned 1:1 with mirrored video
      for (const hand of hands) {
        const isLeft = hand.handedness === 'Left';
        ctx.strokeStyle = isLeft ? 'rgba(56, 189, 248, 0.55)' : 'rgba(167, 139, 250, 0.55)';
        ctx.lineWidth = 2 * dpr;

        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = hand.landmarks[a];
          const pb = hand.landmarks[b];
          if (!pa || !pb) continue;
          ctx.beginPath();
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
          ctx.stroke();
        }

        FINGERTIP_INDICES.forEach((tipIdx) => {
          const pt = hand.landmarks[tipIdx];
          if (!pt) return;
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, 6 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = isArmed ? '#34d399' : '#38bdf8';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5 * dpr;
          ctx.stroke();
        });
      }

      // 2. If not calibrated yet: Draw clear 2-hand placement guide boxes + countdown ring
      if (calibration.state !== 'calibrated') {
        drawCalibrationGuides(ctx, w, h, dpr, frame, instrument);
        return;
      }

      // 3. Calibrated Instrument Target Guides
      if (instrument === 'piano') {
        drawPianoGuide(ctx, w, h, dpr, frame);
      } else {
        drawWoodwindGuide(ctx, w, h, dpr, frame, targetZones);
      }
    },
  }));

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-15 h-full w-full"
    />
  );
});

function drawCalibrationGuides(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  frame: VisionFrameResult,
  instrument: InstrumentId
): void {
  const boxW = w * 0.28;
  const boxH = h * 0.42;
  const topY = h * 0.28;
  const leftBoxX = w * 0.14;
  const rightBoxX = w * 0.58;

  const hasBoth = frame.hasBothHands;
  const strokeColor = hasBoth ? '#34d399' : '#38bdf8';

  ctx.save();
  ctx.setLineDash([10 * dpr, 6 * dpr]);
  ctx.lineWidth = 2.5 * dpr;
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = hasBoth ? 'rgba(16, 185, 129, 0.12)' : 'rgba(14, 165, 233, 0.08)';

  // Left & Right hand guide boxes
  for (const [bx, label] of [
    [leftBoxX, 'SOL EL (5 Parmak)'],
    [rightBoxX, 'SAĞ EL (5 Parmak)'],
  ] as const) {
    ctx.beginPath();
    ctx.roundRect(bx, topY, boxW, boxH, 18 * dpr);
    ctx.fill();
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.font = `600 ${13 * dpr}px system-ui, sans-serif`;
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.fillText(label, bx + boxW / 2, topY - 12 * dpr);
    ctx.setLineDash([10 * dpr, 6 * dpr]);
  }

  // Center progress ring
  const cx = w / 2;
  const cy = h * 0.5;
  const r = 42 * dpr;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fill();
  ctx.lineWidth = 4 * dpr;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.stroke();

  if (frame.calibration.progress > 0) {
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      r,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * frame.calibration.progress
    );
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 5 * dpr;
    ctx.stroke();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${16 * dpr}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    hasBoth ? `%${Math.round(frame.calibration.progress * 100)}` : `${frame.detectedFingerCount}/10`,
    cx,
    cy
  );

  ctx.font = `500 ${12 * dpr}px system-ui, sans-serif`;
  ctx.fillStyle = '#cbd5e1';
  const hint =
    instrument === 'piano'
      ? 'İki elinizi piyano çalar gibi açık tutup 1.5 sn sabit bekleyin'
      : 'İki elinizi kameraya açık gösterip 1.5 sn sabit bekleyin';
  ctx.fillText(hint, cx, topY + boxH + 28 * dpr);
  ctx.restore();
}

function drawPianoGuide(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  frame: VisionFrameResult
): void {
  const { calibration, targetZones } = frame;
  const leftX = calibration.pianoLeftX * w;
  const rightX = calibration.pianoRightX * w;
  const totalW = Math.max(100, rightX - leftX);
  const hitY = calibration.pianoHitPlaneY * h;
  const keyH = Math.max(70 * dpr, h * 0.19);
  const keyW = totalW / Math.max(1, targetZones.length);

  ctx.save();

  // Horizontal calibrated strike threshold line
  ctx.beginPath();
  ctx.setLineDash([6 * dpr, 5 * dpr]);
  ctx.moveTo(leftX, hitY);
  ctx.lineTo(rightX, hitY);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
  ctx.lineWidth = 2 * dpr;
  ctx.stroke();
  ctx.setLineDash([]);

  // 10 calibrated virtual piano keys right below the strike line
  targetZones.forEach((zone, idx) => {
    const kx = leftX + idx * keyW;
    ctx.beginPath();
    ctx.roundRect(kx + 2 * dpr, hitY, keyW - 4 * dpr, keyH, 8 * dpr);
    ctx.fillStyle = zone.covered
      ? 'rgba(52, 211, 153, 0.58)'
      : 'rgba(15, 23, 42, 0.45)';
    ctx.fill();
    ctx.lineWidth = zone.covered ? 2.5 * dpr : 1.5 * dpr;
    ctx.strokeStyle = zone.covered ? '#34d399' : 'rgba(226, 232, 240, 0.55)';
    ctx.stroke();

    ctx.fillStyle = zone.covered ? '#ffffff' : '#e2e8f0';
    ctx.font = `700 ${13 * dpr}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(zone.label, kx + keyW / 2, hitY + keyH * 0.65);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = `500 ${10 * dpr}px system-ui, sans-serif`;
    ctx.fillText(zone.fingerHint, kx + keyW / 2, hitY + keyH * 0.3);
  });

  ctx.restore();
}

function drawWoodwindGuide(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  frame: VisionFrameResult,
  zones: VisionFrameResult['targetZones']
): void {
  if (zones.length === 0) return;

  ctx.save();

  // Map fingertips to draw live alignment helper lines
  const leftHand = frame.hands.find((hh) => hh.handedness === 'Left');
  const rightHand = frame.hands.find((hh) => hh.handedness === 'Right');
  const tipLookup: Record<string, { x: number; y: number } | undefined> = {
    thumb: leftHand?.landmarks[4],
    l1: leftHand?.landmarks[8],
    l2: leftHand?.landmarks[12],
    l3: leftHand?.landmarks[16],
    r1: rightHand?.landmarks[8],
    r2: rightHand?.landmarks[12],
    r3: rightHand?.landmarks[16],
  };

  for (const zone of zones) {
    const zx = zone.x * w;
    const zy = zone.y * h;
    const zr = zone.radius * w;

    // Guide line from assigned fingertip to target hole if not yet covered
    const tip = tipLookup[zone.id];
    if (tip && !zone.covered) {
      ctx.beginPath();
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.moveTo(tip.x * w, tip.y * h);
      ctx.lineTo(zx, zy);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 1.5 * dpr;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Target hole ring
    ctx.beginPath();
    ctx.arc(zx, zy, zr, 0, Math.PI * 2);
    ctx.fillStyle = zone.covered
      ? 'rgba(16, 185, 129, 0.65)'
      : 'rgba(15, 23, 42, 0.62)';
    ctx.fill();
    ctx.lineWidth = zone.covered ? 3 * dpr : 2 * dpr;
    ctx.strokeStyle = zone.covered ? '#34d399' : '#fbbf24';
    ctx.stroke();

    // Hole short label (S1, S2, S3, G1, G2, G3, Başp)
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${12 * dpr}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(zone.label, zx, zy - 4 * dpr);

    // Finger hint below short label
    ctx.fillStyle = zone.covered ? '#d1fae5' : '#fde68a';
    ctx.font = `500 ${9.5 * dpr}px system-ui, sans-serif`;
    ctx.fillText(zone.fingerHint, zx, zy + 10 * dpr);
  }

  ctx.restore();
}
