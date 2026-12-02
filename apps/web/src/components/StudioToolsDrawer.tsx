import { useState } from 'react';
import {
  BookOpen,
  Circle,
  Download,
  Gauge,
  Piano,
  Play,
  Sliders,
  Square,
  Upload,
  Waves,
  X,
} from 'lucide-react';
import {
  encodeMidiFile,
  type RecordedTrack,
  type TunerReading,
} from '@music-sim/audio-engine';
import {
  FINGER_BIT,
  getWoodwindFingeringChart,
  type InstrumentId,
  type MidiDeviceInfo,
} from '@music-sim/instrument-core';
import { StatusLed, StudioButton, StudioCard } from './ui/primitives';

interface StudioToolsDrawerProps {
  instrument: InstrumentId;
  midiSupported: boolean;
  midiDevices: MidiDeviceInfo[];
  onConnectMidi: () => void;

  metronomeRunning: boolean;
  bpm: number;
  beatIndex: number;
  onToggleMetronome: () => void;
  onChangeBpm: (bpm: number) => void;

  tunerRunning: boolean;
  tunerReading: TunerReading | null;
  onToggleTuner: () => void;

  recording: boolean;
  tracks: RecordedTrack[];
  onToggleRecord: () => void;
  onPlayTrack: (track: RecordedTrack) => void;

  onPreviewFingering: (mask: number, concertMidi: number) => void;
  onUploadGlb: (file: File) => void;
  onClose: () => void;
}

const CHART_BITS = [
  FINGER_BIT.THUMB,
  FINGER_BIT.L1,
  FINGER_BIT.L2,
  FINGER_BIT.L3,
  FINGER_BIT.R1,
  FINGER_BIT.R2,
  FINGER_BIT.R3,
] as const;

export function StudioToolsDrawer({
  instrument,
  midiSupported,
  midiDevices,
  onConnectMidi,
  metronomeRunning,
  bpm,
  beatIndex,
  onToggleMetronome,
  onChangeBpm,
  tunerRunning,
  tunerReading,
  onToggleTuner,
  recording,
  tracks,
  onToggleRecord,
  onPlayTrack,
  onPreviewFingering,
  onUploadGlb,
  onClose,
}: StudioToolsDrawerProps) {
  const [tab, setTab] = useState<'studio' | 'fingering'>('studio');

  const downloadMidi = (track: RecordedTrack) => {
    const bytes = encodeMidiFile(track.events, bpm);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${track.name.replace(/\s+/g, '_')}.mid`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const chart = instrument !== 'piano' ? getWoodwindFingeringChart(instrument) : [];

  return (
    <>
      {/* Mobile / Tablet Backdrop Overlay */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
      />

      {/* Responsive Slide-over on Mobile/Tablet, Docked Sidebar on Desktop */}
      <aside className="fixed inset-y-0 right-0 z-50 flex w-[86vw] max-w-80 flex-col border-l border-zinc-800/90 bg-[#111113] text-xs shadow-2xl lg:static lg:z-auto lg:w-80 lg:shadow-none">
        {/* Drawer Tabs + Mobile Close Button */}
        <div className="flex items-center gap-1 border-b border-zinc-800/90 p-2">
          <button
            type="button"
            onClick={() => setTab('studio')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
              tab === 'studio'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-200'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" /> Stüdyo
          </button>
          <button
            type="button"
            onClick={() => setTab('fingering')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition ${
              tab === 'fingering'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-200'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Rehber
          </button>
          <button
            type="button"
            aria-label="Paneli Kapat"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
          {tab === 'fingering' ? (
            instrument === 'piano' ? (
              <StudioCard title="Piyano 10 Parmak Düzeni">
                <p className="text-[11px] leading-relaxed text-zinc-400">
                  Kamera modunda iki elinizi açık gösterip 1 sn sabit tutun. Aynı anda 2+ parmak
                  bükerek akor çalabilirsiniz.
                </p>
                <p className="mt-2 text-[11px] text-zinc-400">
                  Tablet/telefonda alt klavyede çoklu dokunmatik (multi-touch) ile aynı anda
                  birden fazla tuşa basabilirsiniz.
                </p>
              </StudioCard>
            ) : (
              <div className="space-y-2">
                <div className="rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-[11px] text-zinc-300">
                  Herhangi bir notaya dokunarak 3D perde dizilimini ve sesini dinleyin.
                  <div className="mt-1 font-mono text-[10px] text-zinc-500">
                    Başp · S1 S2 S3 · G1 G2 G3
                  </div>
                </div>
                <div className="space-y-1">
                  {chart.map((entry, idx) => {
                    const hasOctave = (entry.mask & FINGER_BIT.OCTAVE) !== 0;
                    return (
                      <button
                        key={`${entry.mask}-${idx}`}
                        type="button"
                        onClick={() => onPreviewFingering(entry.mask, entry.concertMidi)}
                        className="flex w-full items-center justify-between rounded-md border border-zinc-800/80 bg-[#09090b] px-2.5 py-2 text-left transition hover:border-zinc-600 hover:bg-zinc-900"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-zinc-100">
                              {entry.writtenLabelTr}
                            </span>
                            {entry.writtenMidi !== entry.concertMidi && (
                              <span className="font-mono text-[10px] text-zinc-500">
                                ({entry.concertLabelTr})
                              </span>
                            )}
                            {hasOctave && (
                              <span className="rounded bg-[#f97316]/15 px-1 font-mono text-[9px] font-semibold text-[#fb923c]">
                                OKT
                              </span>
                            )}
                          </div>
                          {entry.noteHintTr && (
                            <div className="truncate text-[10px] text-zinc-500">
                              {entry.noteHintTr}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          {CHART_BITS.map((bit, bIdx) => {
                            const closed = (entry.mask & bit) !== 0;
                            return (
                              <span
                                key={bit}
                                className={`h-2.5 w-2.5 rounded-full border ${
                                  bIdx === 1 || bIdx === 4 ? 'ml-1' : ''
                                } ${
                                  closed
                                    ? 'border-[#fb923c] bg-[#f97316]'
                                    : 'border-zinc-700 bg-transparent'
                                }`}
                              />
                            );
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )
          ) : (
            <>
              <StudioCard
                title={
                  <>
                    <Piano className="h-3.5 w-3.5 text-zinc-400" /> Web MIDI
                  </>
                }
                action={
                  <StudioButton size="xs" disabled={!midiSupported} onClick={onConnectMidi}>
                    Tara
                  </StudioButton>
                }
              >
                {!midiSupported ? (
                  <p className="text-[11px] text-zinc-500">
                    Chrome / Edge tarayıcısında tak-çalıştır MIDI desteklenir.
                  </p>
                ) : midiDevices.length === 0 ? (
                  <p className="text-[11px] text-zinc-500">Bağlı MIDI cihazı yok.</p>
                ) : (
                  <ul className="space-y-1">
                    {midiDevices.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200"
                      >
                        <span className="truncate">{d.name}</span>
                        <StatusLed color="emerald" />
                      </li>
                    ))}
                  </ul>
                )}
              </StudioCard>

              <StudioCard
                title={
                  <>
                    <Gauge className="h-3.5 w-3.5 text-zinc-400" /> Metronom
                  </>
                }
                action={
                  <StudioButton
                    size="xs"
                    variant={metronomeRunning ? 'active' : 'default'}
                    onClick={onToggleMetronome}
                  >
                    {metronomeRunning ? 'Durdur' : 'Başlat'}
                  </StudioButton>
                }
              >
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={40}
                    max={220}
                    value={bpm}
                    onChange={(e) => onChangeBpm(Number(e.target.value))}
                    className="flex-1"
                  />
                  <span className="w-14 text-right font-mono text-zinc-200">{bpm} BPM</span>
                </div>
                <div className="mt-2.5 flex items-center justify-center gap-2.5">
                  {[0, 1, 2, 3].map((idx) => (
                    <span
                      key={idx}
                      className={`h-2 w-2 rounded-full transition ${
                        metronomeRunning && beatIndex === idx
                          ? idx === 0
                            ? 'scale-125 bg-[#f97316]'
                            : 'scale-110 bg-zinc-100'
                          : 'bg-zinc-800'
                      }`}
                    />
                  ))}
                </div>
              </StudioCard>

              <StudioCard
                title={
                  <>
                    <Waves className="h-3.5 w-3.5 text-zinc-400" /> Akort (YIN)
                  </>
                }
                action={
                  <StudioButton
                    size="xs"
                    variant={tunerRunning ? 'active' : 'default'}
                    onClick={onToggleTuner}
                  >
                    {tunerRunning ? 'Kapat' : 'Aç'}
                  </StudioButton>
                }
              >
                {tunerRunning ? (
                  <div className="flex flex-col items-center rounded-md border border-zinc-800 bg-zinc-950 p-2.5">
                    <span className="font-mono text-xl font-bold text-zinc-100">
                      {tunerReading ? tunerReading.noteNameTr : '—'}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {tunerReading
                        ? `${tunerReading.frequencyHz} Hz · ${tunerReading.cents >= 0 ? '+' : ''}${tunerReading.cents}c`
                        : 'Ses bekleniyor...'}
                    </span>
                    <div className="relative mt-2 h-1.5 w-full rounded-full bg-zinc-800">
                      <div className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-emerald-400" />
                      {tunerReading && (
                        <div
                          className="absolute top-1/2 h-3 w-1.5 -translate-y-1/2 rounded bg-[#f97316] transition-all"
                          style={{
                            left: `${Math.max(4, Math.min(96, 50 + tunerReading.cents))}%`,
                          }}
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500">
                    Gerçek enstrüman akort ve entonasyon analizi.
                  </p>
                )}
              </StudioCard>

              <StudioCard
                title="Kayıt Stüdyosu"
                action={
                  <StudioButton
                    size="xs"
                    variant={recording ? 'danger' : 'default'}
                    onClick={onToggleRecord}
                  >
                    {recording ? (
                      <>
                        <Square className="h-2.5 w-2.5 fill-current" /> Durdur
                      </>
                    ) : (
                      <>
                        <Circle className="h-2.5 w-2.5 fill-red-500 text-red-500" /> Kayıt
                      </>
                    )}
                  </StudioButton>
                }
              >
                {tracks.length === 0 ? (
                  <p className="text-[11px] text-zinc-500">MIDI + Ses kaydı için başlatın.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {tracks.map((trk) => (
                      <li
                        key={trk.id}
                        className="flex items-center justify-between gap-1 rounded-md border border-zinc-800 bg-zinc-900/80 px-2 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-zinc-200">{trk.name}</div>
                          <div className="font-mono text-[10px] text-zinc-500">
                            {(trk.durationMs / 1000).toFixed(1)}s · {trk.events.length} olay
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <StudioButton
                            size="xs"
                            variant="ghost"
                            title="Oynat"
                            onClick={() => onPlayTrack(trk)}
                          >
                            <Play className="h-3 w-3" />
                          </StudioButton>
                          <StudioButton
                            size="xs"
                            variant="ghost"
                            title="MIDI (.mid) İndir"
                            onClick={() => downloadMidi(trk)}
                          >
                            <Download className="h-3 w-3" />
                          </StudioButton>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </StudioCard>

              <StudioCard
                title={
                  <>
                    <Upload className="h-3.5 w-3.5 text-zinc-400" /> Özel 3D (.glb)
                  </>
                }
              >
                <label className="flex cursor-pointer items-center justify-center rounded-md border border-dashed border-zinc-700 bg-zinc-900/50 px-2 py-2 text-[11px] text-zinc-400 transition hover:border-zinc-500 hover:text-zinc-200">
                  <span>Blender .glb Modeli Yükle</span>
                  <input
                    type="file"
                    accept=".glb,.gltf"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onUploadGlb(file);
                    }}
                  />
                </label>
              </StudioCard>
            </>
          )}
        </div>
      </aside>
    </>
  );
}
