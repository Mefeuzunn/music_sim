import { useEffect, useRef, useState } from 'react';
import {
  FINGER_LABELS_TR,
  getDisplayKeyForOffset,
  midiToNoteInfo,
  resolveWoodwindEntry,
  type InstrumentId,
} from '@music-sim/instrument-core';
import { StudioButton } from './ui/primitives';

interface StudioDeckProps {
  instrument: InstrumentId;
  baseMidi: number;
  activeMidis: Set<number>;
  fingeringMask: number;
  woodwindKeyMode: 'easy' | 'realistic';
  onToggleWoodwindKeyMode: (mode: 'easy' | 'realistic') => void;
  onShiftOctave: (delta: number) => void;
  onPressMidi: (midi: number) => void;
  onReleaseMidi: (midi: number) => void;
  onToggleFingerBit: (bit: number) => void;
}

const ALL_WHITE_OFFSETS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24, 26, 28, 29, 31];
const ALL_BLACK_KEYS: Array<{ offset: number; afterWhiteIdx: number }> = [
  { offset: 1, afterWhiteIdx: 0 },
  { offset: 3, afterWhiteIdx: 1 },
  { offset: 6, afterWhiteIdx: 3 },
  { offset: 8, afterWhiteIdx: 4 },
  { offset: 10, afterWhiteIdx: 5 },
  { offset: 13, afterWhiteIdx: 7 },
  { offset: 15, afterWhiteIdx: 8 },
  { offset: 18, afterWhiteIdx: 10 },
  { offset: 20, afterWhiteIdx: 11 },
  { offset: 22, afterWhiteIdx: 12 },
  { offset: 25, afterWhiteIdx: 14 },
  { offset: 27, afterWhiteIdx: 15 },
  { offset: 30, afterWhiteIdx: 17 },
];

type ViewportTier = 'mobile' | 'tablet' | 'desktop';

function getViewportTier(): ViewportTier {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth < 640) return 'mobile';
  if (window.innerWidth < 1024) return 'tablet';
  return 'desktop';
}

export function StudioDeck({
  instrument,
  baseMidi,
  activeMidis,
  fingeringMask,
  woodwindKeyMode,
  onToggleWoodwindKeyMode,
  onShiftOctave,
  onPressMidi,
  onReleaseMidi,
  onToggleFingerBit,
}: StudioDeckProps) {
  const [tier, setTier] = useState<ViewportTier>(getViewportTier);
  // Multi-touch pointer map: pointerId -> currently held MIDI note
  const activePointersRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const onResize = () => setTier(getViewportTier());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isWoodwind = instrument !== 'piano';
  const resolvedEntry = isWoodwind ? resolveWoodwindEntry(instrument, fingeringMask) : null;

  // Responsive white key count so keys stay generously touch-sized on phone & tablet
  const visibleWhiteCount = tier === 'mobile' ? 10 : tier === 'tablet' ? 14 : 19;
  const whiteOffsets = ALL_WHITE_OFFSETS.slice(0, visibleWhiteCount);
  const blackKeys = ALL_BLACK_KEYS.filter((k) => k.afterWhiteIdx < visibleWhiteCount - 1);
  const blackWidthPct = tier === 'mobile' ? 6.2 : tier === 'tablet' ? 4.6 : 3.5;

  const handleKeyDown = (pointerId: number, midi: number) => {
    const prev = activePointersRef.current.get(pointerId);
    if (prev !== undefined && prev !== midi) {
      onReleaseMidi(prev);
    }
    activePointersRef.current.set(pointerId, midi);
    onPressMidi(midi);
  };

  const handleKeyUp = (pointerId: number) => {
    const midi = activePointersRef.current.get(pointerId);
    if (midi !== undefined) {
      activePointersRef.current.delete(pointerId);
      onReleaseMidi(midi);
    }
  };

  return (
    <div className="pb-safe border-t border-zinc-800/90 bg-[#111113] px-2.5 pt-2.5 sm:px-5 sm:pt-3">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 sm:gap-2.5">
        {/* Control Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            {isWoodwind ? (
              <div className="inline-flex rounded-md border border-zinc-800 bg-[#09090b] p-0.5">
                <button
                  type="button"
                  onClick={() => onToggleWoodwindKeyMode('easy')}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${
                    woodwindKeyMode === 'easy'
                      ? 'bg-[#fafafa] text-[#09090b]'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {tier === 'mobile' ? 'Klavye' : 'Tam Klavye (Bastan Tize)'}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleWoodwindKeyMode('realistic')}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${
                    woodwindKeyMode === 'realistic'
                      ? 'bg-[#fafafa] text-[#09090b]'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {tier === 'mobile' ? 'Parmak' : 'Gerçekçi Parmak'}
                </button>
              </div>
            ) : (
              <span className="hidden text-[11px] text-zinc-400 md:inline">
                <span className="font-mono text-zinc-200">Z–M</span> Bas ·{' '}
                <span className="font-mono text-zinc-200">Q–]</span> Tiz ·{' '}
                <span className="font-mono text-zinc-200">Space</span> Sustain ·{' '}
                <span className="text-[#fb923c]">3D Tuşlara Dokun / Sürükle</span>
              </span>
            )}

            {isWoodwind && resolvedEntry && (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-[#09090b] px-2 py-0.5 font-mono text-[11px] text-zinc-200">
                <strong className="text-[#f97316]">
                  {midiToNoteInfo(resolvedEntry.writtenMidi).nameTr}
                </strong>
                {resolvedEntry.writtenMidi !== resolvedEntry.concertMidi && (
                  <span className="text-[10px] text-zinc-500">
                    ({midiToNoteInfo(resolvedEntry.concertMidi).nameTr})
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <span className="hidden sm:inline">Oktav (← / →)</span>
            <StudioButton size="xs" onClick={() => onShiftOctave(-12)}>
              -1
            </StudioButton>
            <span className="min-w-10 text-center font-mono text-xs font-semibold text-zinc-100">
              {midiToNoteInfo(baseMidi).nameTr}
            </span>
            <StudioButton size="xs" onClick={() => onShiftOctave(12)}>
              +1
            </StudioButton>
          </div>
        </div>

        {/* Interactive Keys or Woodwind Tone Holes */}
        {isWoodwind && woodwindKeyMode === 'realistic' ? (
          <div className="grid grid-cols-4 gap-1.5 py-0.5 sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-2">
            {FINGER_LABELS_TR.map((finger) => {
              const closed = (fingeringMask & finger.bit) !== 0;
              return (
                <button
                  key={finger.bit}
                  type="button"
                  onClick={() => onToggleFingerBit(finger.bit)}
                  className={`flex touch-none flex-col items-center rounded-lg border px-2 py-2 transition sm:min-w-24 sm:px-3 ${
                    closed
                      ? 'border-[#f97316]/70 bg-[#f97316]/15 text-zinc-100'
                      : 'border-zinc-800 bg-[#09090b] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <div
                    className={`mb-1 h-4 w-4 rounded-full border-2 transition ${
                      closed
                        ? 'border-[#fb923c] bg-[#f97316] shadow-[0_0_8px_rgba(249,115,22,0.65)]'
                        : 'border-zinc-700 bg-zinc-950'
                    }`}
                  />
                  <span className="text-[11px] font-semibold sm:text-xs">{finger.short}</span>
                  <span className="hidden text-[10px] text-zinc-500 sm:inline">{finger.label}</span>
                  <span className="mt-0.5 hidden rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 md:inline">
                    {finger.keyHint}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-5xl touch-none select-none justify-center">
            <div className="relative flex h-28 w-full rounded-lg border border-zinc-800 bg-[#09090b] p-1 sm:h-32 md:h-28">
              {/* White Keys (Multi-touch capable) */}
              {whiteOffsets.map((offset) => {
                const midi = baseMidi + offset;
                const info = midiToNoteInfo(midi);
                const active = activeMidis.has(midi);
                const keyLabel = tier === 'desktop' ? getDisplayKeyForOffset(offset) : null;
                return (
                  <button
                    key={midi}
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      handleKeyDown(e.pointerId, midi);
                    }}
                    onPointerEnter={(e) => {
                      if (e.buttons === 1 || activePointersRef.current.has(e.pointerId)) {
                        handleKeyDown(e.pointerId, midi);
                      }
                    }}
                    onPointerUp={(e) => handleKeyUp(e.pointerId)}
                    onPointerCancel={(e) => handleKeyUp(e.pointerId)}
                    onPointerLeave={(e) => {
                      if (activePointersRef.current.get(e.pointerId) === midi) {
                        handleKeyUp(e.pointerId);
                      }
                    }}
                    className={`relative mx-[1px] flex flex-1 touch-none flex-col items-center justify-end rounded-b border pb-1.5 transition-all duration-75 ${
                      active
                        ? 'translate-y-0.5 border-[#f97316] bg-[#fed7aa] text-[#09090b]'
                        : 'border-zinc-300 bg-[#f4f4f5] text-zinc-800 hover:bg-white'
                    }`}
                  >
                    {keyLabel && (
                      <span className="font-mono text-[9.5px] font-semibold text-zinc-500">
                        {keyLabel}
                      </span>
                    )}
                    <span className="text-[10px] font-semibold sm:text-[11px]">{info.nameTr}</span>
                  </button>
                );
              })}

              {/* Overlapping Ebony Black Keys */}
              {blackKeys.map(({ offset, afterWhiteIdx }) => {
                const midi = baseMidi + offset;
                const info = midiToNoteInfo(midi);
                const active = activeMidis.has(midi);
                const keyLabel = tier === 'desktop' ? getDisplayKeyForOffset(offset) : null;
                const leftPct = ((afterWhiteIdx + 1) / whiteOffsets.length) * 100;
                return (
                  <button
                    key={midi}
                    type="button"
                    style={{
                      left: `calc(${leftPct}% - ${blackWidthPct / 2}%)`,
                      width: `${blackWidthPct}%`,
                    }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      handleKeyDown(e.pointerId, midi);
                    }}
                    onPointerEnter={(e) => {
                      e.stopPropagation();
                      if (e.buttons === 1 || activePointersRef.current.has(e.pointerId)) {
                        handleKeyDown(e.pointerId, midi);
                      }
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      handleKeyUp(e.pointerId);
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      handleKeyUp(e.pointerId);
                    }}
                    onPointerLeave={(e) => {
                      if (activePointersRef.current.get(e.pointerId) === midi) {
                        handleKeyUp(e.pointerId);
                      }
                    }}
                    className={`absolute top-1 z-20 flex h-16 touch-none flex-col items-center justify-end rounded-b border pb-1 shadow-md transition-all duration-75 sm:h-18 md:h-16 ${
                      active
                        ? 'translate-y-0.5 border-[#f97316] bg-[#f97316] text-[#09090b]'
                        : 'border-zinc-700 bg-[#18181b] text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {keyLabel && (
                      <span className="font-mono text-[9px] text-zinc-400">{keyLabel}</span>
                    )}
                    <span className="hidden text-[8px] font-semibold opacity-80 sm:inline">
                      {info.nameTr.replace(/\d+$/, '')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
