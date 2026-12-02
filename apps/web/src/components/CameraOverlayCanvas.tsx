import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { InstrumentId } from '@music-sim/instrument-core';
import type { VisionFrameResult } from '@music-sim/vision-engine';

export interface CameraOverlayHandle {
  drawFrame: (frame: VisionFrameResult | null, instrument: InstrumentId) => void;
}

const FINGERTIP_INDICES = [4, 8, 12, 16, 20];
const PINCH_TIP_INDICES = [8, 12, 16, 20];
const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

/**
 * 60 FPS 2D AR Canvas overlaid 1:1 on the mirrored webcam.
 * Draws tactile thumb-to-finger pinch connectors, live octave elevation line,
 * and the 8-note responsive finger-to-note bar.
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
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(parent.clientWidth * dpr));
      canvas.height = Math.max(1, Math.floor(parent.clientHeight * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);
    return () => ro.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    drawFrame(frame: VisionFrameResult | null, _instrument: InstrumentId) {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      if (!frame) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const { calibration, hands, targetZones, playMode } = frame;

      // Subtle upper-octave threshold line (y = 0.36) when armed
      if (calibration.state === 'calibrated') {
        const octY = h * 0.36;
        ctx.save();
        ctx.setLineDash([5 * dpr, 6 * dpr]);
        ctx.beginPath();
        ctx.moveTo(w * 0.08, octY);
        ctx.lineTo(w * 0.92, octY);
        ctx.strokeStyle = 'rgba(161, 161, 170, 0.25)';
        ctx.lineWidth = 1 * dpr;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `500 ${9.5 * dpr}px JetBrains Mono, monospace`;
        ctx.fillStyle = 'rgba(161, 161, 170, 0.65)';
        ctx.textAlign = 'right';
        ctx.fillText('+1 OKTAV BÖLGESİ ▲', w * 0.91, octY - 6 * dpr);
        ctx.restore();
      }

      // 1. Hand skeletons + Tactile Pinch connectors
      for (const hand of hands) {
        ctx.strokeStyle = hand.octaveShiftUp
          ? 'rgba(249, 115, 22, 0.55)'
          : 'rgba(244, 244, 245, 0.4)';
        ctx.lineWidth = 1.75 * dpr;

        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = hand.landmarks[a];
          const pb = hand.landmarks[b];
          if (!pa || !pb) continue;
          ctx.beginPath();
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
          ctx.stroke();
        }

        const thumb = hand.landmarks[4];

        // Draw active pinch line & burst ring between thumb and pinched fingertip
        if (playMode === 'pinch' && thumb) {
          PINCH_TIP_INDICES.forEach((tipIdx, pIdx) => {
            const tip = hand.landmarks[tipIdx];
            if (!tip) return;
            const pinched = hand.pinchActive[pIdx];
            if (pinched) {
              const mx = ((thumb.x + tip.x) / 2) * w;
              const my = ((thumb.y + tip.y) / 2) * h;

              ctx.beginPath();
              ctx.moveTo(thumb.x * w, thumb.y * h);
              ctx.lineTo(tip.x * w, tip.y * h);
              ctx.strokeStyle = '#f97316';
              ctx.lineWidth = 3 * dpr;
              ctx.stroke();

              ctx.beginPath();
              ctx.arc(mx, my, 12 * dpr, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
              ctx.fill();
              ctx.strokeStyle = '#fed7aa';
              ctx.lineWidth = 2 * dpr;
              ctx.stroke();
            }
          });
        }

        // Draw fingertip dots
        FINGERTIP_INDICES.forEach((tipIdx, fIdx) => {
          const pt = hand.landmarks[tipIdx];
          if (!pt) return;
          const active =
            playMode === 'pinch'
              ? fIdx === 0
                ? hand.pinchActive.some(Boolean)
                : hand.pinchActive[fIdx - 1]
              : hand.fingerActive[fIdx];

          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, (active ? 7.5 : 5) * dpr, 0, Math.PI * 2);
          ctx.fillStyle = active ? '#f97316' : 'rgba(24, 24, 27, 0.85)';
          ctx.fill();
          ctx.strokeStyle = active ? '#fed7aa' : '#e4e4e7';
          ctx.lineWidth = 1.6 * dpr;
          ctx.stroke();
        });
      }

      // 2. Fast Calibration Progress Ring
      if (calibration.state !== 'calibrated') {
        drawCalibrationRing(ctx, w, h, dpr, frame);
        return;
      }

      // 3. Responsive 8-Note Tactile Pinch Bar
      drawPinchNoteBar(ctx, w, h, dpr, targetZones);
    },
  }));

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-15 h-full w-full"
    />
  );
});

function drawCalibrationRing(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  frame: VisionFrameResult
): void {
  const cx = w / 2;
  const cy = h * 0.48;
  const r = 38 * dpr;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 9, 11, 0.88)';
  ctx.fill();
  ctx.lineWidth = 3 * dpr;
  ctx.strokeStyle = 'rgba(63, 63, 70, 0.85)';
  ctx.stroke();

  if (frame.calibration.progress > 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frame.calibration.progress);
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 4 * dpr;
    ctx.stroke();
  }

  ctx.fillStyle = '#fafafa';
  ctx.font = `700 ${15 * dpr}px JetBrains Mono, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    frame.hasBothHands
      ? `%${Math.round(frame.calibration.progress * 100)}`
      : `${frame.detectedFingerCount}/10`,
    cx,
    cy
  );

  ctx.font = `500 ${11.5 * dpr}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#e4e4e7';
  ctx.fillText(
    'İki elinizi kameraya gösterin — hazır olunca başparmakla parmaklarınıza dokunun',
    cx,
    cy + r + 22 * dpr
  );
  ctx.restore();
}

function drawPinchNoteBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  zones: VisionFrameResult['targetZones']
): void {
  if (zones.length === 0) return;

  const maxW = Math.min(w - 24 * dpr, 660 * dpr);
  const gap = 6 * dpr;
  const pillW = (maxW - gap * (zones.length - 1)) / zones.length;
  const pillH = 48 * dpr;
  const startX = (w - maxW) / 2;
  const topY = h - pillH - 16 * dpr;

  ctx.save();
  zones.forEach((zone, idx) => {
    const x = startX + idx * (pillW + gap);
    ctx.beginPath();
    ctx.roundRect(x, topY, pillW, pillH, 6 * dpr);
    ctx.fillStyle = zone.covered ? 'rgba(249, 115, 22, 0.88)' : 'rgba(9, 9, 11, 0.78)';
    ctx.fill();
    ctx.lineWidth = (zone.covered ? 2 : 1) * dpr;
    ctx.strokeStyle = zone.covered ? '#fed7aa' : 'rgba(63, 63, 70, 0.9)';
    ctx.stroke();

    ctx.fillStyle = zone.covered ? '#09090b' : '#fafafa';
    ctx.font = `700 ${12 * dpr}px JetBrains Mono, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(zone.label, x + pillW / 2, topY + pillH * 0.38);

    ctx.fillStyle = zone.covered ? '#431407' : '#a1a1aa';
    ctx.font = `500 ${8.5 * dpr}px Inter, system-ui, sans-serif`;
    ctx.fillText(zone.fingerHint, x + pillW / 2, topY + pillH * 0.72);
  });
  ctx.restore();
}
