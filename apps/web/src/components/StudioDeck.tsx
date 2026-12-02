import {
  FINGER_LABELS_TR,
  getDisplayKeyForOffset,
  midiToNoteInfo,
  type InstrumentId,
} from '@music-sim/instrument-core';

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

const KEY_OFFSETS = Array.from({ length: 18 }, (_, i) => i);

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
  const isWoodwind = instrument !== 'piano';

  return (
    <div className="border-t border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            {isWoodwind ? (
              <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
                <button
                  type="button"
                  onClick={() => onToggleWoodwindKeyMode('easy')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    woodwindKeyMode === 'easy'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Kolay Klavye Modu
                </button>
                <button
                  type="button"
                  onClick={() => onToggleWoodwindKeyMode('realistic')}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    woodwindKeyMode === 'realistic'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Gerçekçi Parmak Modu
                </button>
              </div>
            ) : (
              <span className="text-slate-300">
                Klavye: <strong className="text-sky-400">A-K</strong> (beyaz),{' '}
                <strong className="text-sky-400">W-U</strong> (siyah),{' '}
                <strong className="text-sky-400">Space</strong> (Sustain)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span>Oktav (Z / X):</span>
            <button
              type="button"
              onClick={() => onShiftOctave(-12)}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700"
            >
              -1
            </button>
            <span className="min-w-10 text-center font-mono text-sky-400">
              {midiToNoteInfo(baseMidi).name}
            </span>
            <button
              type="button"
              onClick={() => onShiftOctave(12)}
              className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-slate-200 hover:bg-slate-700"
            >
              +1
            </button>
          </div>
        </div>

        {isWoodwind && woodwindKeyMode === 'realistic' ? (
          <div className="flex flex-wrap items-center justify-center gap-2 py-1">
            {FINGER_LABELS_TR.map((finger) => {
              const closed = (fingeringMask & finger.bit) !== 0;
              return (
                <button
                  key={finger.bit}
                  type="button"
                  onClick={() => onToggleFingerBit(finger.bit)}
                  className={`flex min-w-24 flex-col items-center rounded-xl border px-3 py-2 transition ${
                    closed
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200 shadow-sm shadow-sky-500/20'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <span className="text-xs font-bold">{finger.short}</span>
                  <span className="text-[11px]">{finger.label}</span>
                  <span className="mt-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {finger.keyHint}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex h-24 w-full select-none items-stretch justify-center gap-1 overflow-x-auto">
            {KEY_OFFSETS.map((offset) => {
              const midi = baseMidi + offset;
              const info = midiToNoteInfo(midi);
              const active = activeMidis.has(midi);
              const keyLabel = getDisplayKeyForOffset(offset);
              return (
                <button
                  key={midi}
                  type="button"
                  onPointerDown={() => onPressMidi(midi)}
                  onPointerUp={() => onReleaseMidi(midi)}
                  onPointerLeave={() => {
                    if (active) onReleaseMidi(midi);
                  }}
                  className={`flex flex-col items-center justify-between rounded-b-lg border px-1 py-1.5 transition ${
                    info.isSharp
                      ? active
                        ? 'h-16 w-8 border-sky-400 bg-sky-500 text-slate-950'
                        : 'h-16 w-8 border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                      : active
                        ? 'h-full w-11 border-sky-400 bg-sky-400 text-slate-950'
                        : 'h-full w-11 border-slate-300 bg-slate-100 text-slate-900 hover:bg-white'
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-70">{keyLabel ?? ''}</span>
                  <span className="text-[11px] font-semibold">{info.nameTr}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
