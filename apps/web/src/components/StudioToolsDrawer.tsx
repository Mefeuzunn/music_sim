import {
  Circle,
  Download,
  Gauge,
  Piano,
  Play,
  Square,
  Upload,
  Waves,
} from 'lucide-react';
import {
  encodeMidiFile,
  type RecordedTrack,
  type TunerReading,
} from '@music-sim/audio-engine';
import type { MidiDeviceInfo } from '@music-sim/instrument-core';

interface StudioToolsDrawerProps {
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

  onUploadGlb: (file: File) => void;
}

export function StudioToolsDrawer({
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
  onUploadGlb,
}: StudioToolsDrawerProps) {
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

  return (
    <aside className="flex w-72 flex-col gap-3 overflow-y-auto border-l border-slate-800 bg-slate-900/90 p-3 text-xs backdrop-blur-md">
      {/* 1. Web MIDI */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-slate-200">
            <Piano className="h-3.5 w-3.5 text-sky-400" /> Web MIDI
          </span>
          <button
            type="button"
            disabled={!midiSupported}
            onClick={onConnectMidi}
            className="rounded-md bg-sky-500/20 px-2 py-0.5 text-[11px] font-medium text-sky-300 hover:bg-sky-500/30 disabled:opacity-40"
          >
            Tara / Bağlan
          </button>
        </div>
        {!midiSupported ? (
          <p className="text-[11px] text-slate-500">Bu tarayıcı Web MIDI desteklemiyor.</p>
        ) : midiDevices.length === 0 ? (
          <p className="text-[11px] text-slate-500">Bağlı MIDI klavye/EWI yok.</p>
        ) : (
          <ul className="space-y-1">
            {midiDevices.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between rounded bg-slate-900 px-2 py-1 text-[11px] text-emerald-300"
              >
                <span className="truncate">{d.name}</span>
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 2. Metronom */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-slate-200">
            <Gauge className="h-3.5 w-3.5 text-sky-400" /> Metronom
          </span>
          <button
            type="button"
            onClick={onToggleMetronome}
            className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
              metronomeRunning
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {metronomeRunning ? 'Durdur' : 'Başlat'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={40}
            max={220}
            value={bpm}
            onChange={(e) => onChangeBpm(Number(e.target.value))}
            className="flex-1 accent-sky-500"
          />
          <span className="w-14 text-right font-mono text-sky-300">{bpm} BPM</span>
        </div>
        <div className="mt-2 flex items-center justify-center gap-2">
          {[0, 1, 2, 3].map((idx) => (
            <span
              key={idx}
              className={`h-2.5 w-2.5 rounded-full transition ${
                metronomeRunning && beatIndex === idx
                  ? idx === 0
                    ? 'scale-125 bg-amber-400'
                    : 'scale-110 bg-sky-400'
                  : 'bg-slate-800'
              }`}
            />
          ))}
        </div>
      </section>

      {/* 3. Kromatik Akort Cihazı (Tuner) */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-slate-200">
            <Waves className="h-3.5 w-3.5 text-sky-400" /> Akort Cihazı (YIN)
          </span>
          <button
            type="button"
            onClick={onToggleTuner}
            className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
              tunerRunning
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {tunerRunning ? 'Kapat' : 'Aç'}
          </button>
        </div>
        {tunerRunning ? (
          <div className="flex flex-col items-center rounded-lg bg-slate-900 p-2">
            <span className="font-mono text-xl font-bold text-white">
              {tunerReading ? tunerReading.noteNameTr : '—'}
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {tunerReading
                ? `${tunerReading.frequencyHz} Hz · ${tunerReading.cents >= 0 ? '+' : ''}${tunerReading.cents} cent`
                : 'Ses bekleniyor...'}
            </span>
            <div className="relative mt-2 h-1.5 w-full rounded-full bg-slate-800">
              <div className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-emerald-400" />
              {tunerReading && (
                <div
                  className="absolute top-1/2 h-3 w-1.5 -translate-y-1/2 rounded bg-sky-400 transition-all"
                  style={{
                    left: `${Math.max(4, Math.min(96, 50 + tunerReading.cents))}%`,
                  }}
                />
              )}
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            Gerçek enstrüman akort ve perde kontrolü için açın.
          </p>
        )}
      </section>

      {/* 4. Kayıt Stüdyosu (MIDI + Ses) */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold text-slate-200">Kayıt Stüdyosu</span>
          <button
            type="button"
            onClick={onToggleRecord}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
              recording
                ? 'bg-rose-500 text-white'
                : 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
            }`}
          >
            {recording ? (
              <>
                <Square className="h-3 w-3 fill-current" /> Durdur
              </>
            ) : (
              <>
                <Circle className="h-3 w-3 fill-current" /> Kayıt
              </>
            )}
          </button>
        </div>
        {tracks.length === 0 ? (
          <p className="text-[11px] text-slate-500">Henüz kayıt yok. Çalarken MIDI + ses kaydedin.</p>
        ) : (
          <ul className="space-y-1.5">
            {tracks.map((trk) => (
              <li
                key={trk.id}
                className="flex items-center justify-between gap-1 rounded-lg bg-slate-900 px-2 py-1.5"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-200">{trk.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {(trk.durationMs / 1000).toFixed(1)}s · {trk.events.length} olay
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Oynat"
                    onClick={() => onPlayTrack(trk)}
                    className="rounded bg-slate-800 p-1 text-sky-400 hover:bg-slate-700"
                  >
                    <Play className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="MIDI (.mid) İndir"
                    onClick={() => downloadMidi(trk)}
                    className="rounded bg-slate-800 p-1 text-emerald-400 hover:bg-slate-700"
                  >
                    <Download className="h-3 w-3" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 5. Özel 3D .glb Model Yükleyici */}
      <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-200">
          <Upload className="h-3.5 w-3.5 text-sky-400" /> Özel 3D Model (.glb)
        </div>
        <p className="mb-2 text-[11px] text-slate-400">
          Blender&apos;dan dışa aktardığınız rigged <code>.glb</code> enstrümanı canlı sahneye yükleyin.
        </p>
        <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-900 px-2 py-2 text-[11px] text-slate-300 hover:border-sky-500 hover:text-sky-300">
          <span>.glb Dosyası Seç</span>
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
      </section>
    </aside>
  );
}
