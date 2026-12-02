import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Crosshair,
  Lock,
  Mic,
  MicOff,
  Music2,
  PanelRight,
  ShieldCheck,
  Sliders,
  Smile,
  Volume2,
} from 'lucide-react';
import {
  FingeringDebouncer,
  INSTRUMENT_LIST,
  INSTRUMENT_PROFILES,
  KEYBOARD_NOTE_OFFSETS,
  WOODWIND_FINGER_KEYS,
  WebMidiController,
  midiToNoteInfo,
  resolveWoodwindFingering,
  type BreathMode,
  type InstrumentId,
  type MidiDeviceInfo,
  type ViewMode,
} from '@music-sim/instrument-core';
import {
  ChromaticTuner,
  MicrophoneBreathDetector,
  MusicSimAudioEngine,
  StudioMetronome,
  StudioRecorder,
  type AudioLoadState,
  type RecordedTrack,
  type TunerReading,
} from '@music-sim/audio-engine';
import {
  CameraHandTracker,
  type VisionStatus,
} from '@music-sim/vision-engine';
import { InstrumentScene3D } from '@music-sim/scene-3d';
import {
  CameraOverlayCanvas,
  type CameraOverlayHandle,
} from './components/CameraOverlayCanvas';
import { StudioDeck } from './components/StudioDeck';
import { StudioToolsDrawer } from './components/StudioToolsDrawer';

export function App() {
  const [instrument, setInstrument] = useState<InstrumentId>('piano');
  const [viewMode, setViewMode] = useState<ViewMode>('studio');
  const [breathMode, setBreathMode] = useState<BreathMode>('auto');
  const [woodwindKeyMode, setWoodwindKeyMode] = useState<'easy' | 'realistic'>('easy');
  const [baseMidi, setBaseMidi] = useState<number>(60);
  const [toolsOpen, setToolsOpen] = useState<boolean>(true);

  const [audioState, setAudioState] = useState<AudioLoadState>('idle');
  const [visionStatus, setVisionStatus] = useState<VisionStatus>('idle');
  const [visionError, setVisionError] = useState<string | null>(null);
  const [usingWorker, setUsingWorker] = useState<boolean>(false);
  const [detectedFingers, setDetectedFingers] = useState<number>(0);
  const [isCameraArmed, setIsCameraArmed] = useState<boolean>(false);
  const [cameraLockReason, setCameraLockReason] = useState<string | null>(null);
  const [embouchureEnabled, setEmbouchureEnabled] = useState<boolean>(false);
  const [embouchureStrength, setEmbouchureStrength] = useState<number>(0);

  const [micActive, setMicActive] = useState(false);
  const [breathPressure, setBreathPressure] = useState(0);

  const [midiDevices, setMidiDevices] = useState<MidiDeviceInfo[]>([]);
  const [metronomeRunning, setMetronomeRunning] = useState(false);
  const [bpm, setBpm] = useState(100);
  const [beatIndex, setBeatIndex] = useState(0);

  const [tunerRunning, setTunerRunning] = useState(false);
  const [tunerReading, setTunerReading] = useState<TunerReading | null>(null);

  const [recording, setRecording] = useState(false);
  const [tracks, setTracks] = useState<RecordedTrack[]>([]);

  const [activeMidis, setActiveMidis] = useState<Set<number>>(new Set());
  const [fingeringMask, setFingeringMask] = useState(0);
  const [fps, setFps] = useState(60);
  const [visionLatencyMs, setVisionLatencyMs] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [reverb, setReverb] = useState(0.22);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<CameraOverlayHandle | null>(null);
  const audioRef = useRef<MusicSimAudioEngine | null>(null);
  const breathDetectorRef = useRef<MicrophoneBreathDetector | null>(null);
  const metronomeRef = useRef<StudioMetronome | null>(null);
  const tunerRef = useRef<ChromaticTuner | null>(null);
  const recorderRef = useRef<StudioRecorder | null>(null);
  const midiRef = useRef<WebMidiController | null>(null);
  const sceneRef = useRef<InstrumentScene3D | null>(null);
  const trackerRef = useRef<CameraHandTracker | null>(null);
  const debouncerRef = useRef(new FingeringDebouncer(20));

  const activeMidisRef = useRef<Set<number>>(new Set());
  const cameraPianoMidisRef = useRef<Set<number>>(new Set());
  const woodwindNoteRef = useRef<number | null>(null);
  const spaceHeldRef = useRef(false);
  const micBlowingRef = useRef(false);
  const embouchureBlowingRef = useRef(false);
  const keyMaskRef = useRef(0);

  const instrumentRef = useRef(instrument);
  const breathModeRef = useRef(breathMode);
  const woodwindKeyModeRef = useRef(woodwindKeyMode);
  const baseMidiRef = useRef(baseMidi);

  useEffect(() => {
    instrumentRef.current = instrument;
    midiRef.current?.setInstrument(instrument);
    trackerRef.current?.setInstrument(instrument);
  }, [instrument]);
  useEffect(() => {
    breathModeRef.current = breathMode;
  }, [breathMode]);
  useEffect(() => {
    woodwindKeyModeRef.current = woodwindKeyMode;
  }, [woodwindKeyMode]);
  useEffect(() => {
    baseMidiRef.current = baseMidi;
    trackerRef.current?.setBaseMidi(baseMidi);
  }, [baseMidi]);

  const syncActiveNotes = useCallback((next: Set<number>) => {
    activeMidisRef.current = next;
    setActiveMidis(new Set(next));
    sceneRef.current?.setActiveNotes(next);
  }, []);

  const triggerNoteOn = useCallback(
    (midi: number, velocity = 0.85) => {
      void audioRef.current?.noteOn(midi, velocity);
      recorderRef.current?.recordNoteOn(midi, velocity);
      const next = new Set(activeMidisRef.current);
      if (!INSTRUMENT_PROFILES[instrumentRef.current].polyphonic) {
        next.clear();
      }
      next.add(midi);
      syncActiveNotes(next);
    },
    [syncActiveNotes]
  );

  const triggerNoteOff = useCallback(
    (midi: number) => {
      audioRef.current?.noteOff(midi);
      recorderRef.current?.recordNoteOff(midi);
      const next = new Set(activeMidisRef.current);
      next.delete(midi);
      syncActiveNotes(next);
    },
    [syncActiveNotes]
  );

  const releaseAllCameraNotes = useCallback(() => {
    if (cameraPianoMidisRef.current.size > 0) {
      for (const midi of cameraPianoMidisRef.current) {
        triggerNoteOff(midi);
      }
      cameraPianoMidisRef.current = new Set();
    }
    if (woodwindNoteRef.current !== null && keyMaskRef.current === 0) {
      triggerNoteOff(woodwindNoteRef.current);
      woodwindNoteRef.current = null;
    }
  }, [triggerNoteOff]);

  const applyWoodwindMask = useCallback(
    (mask: number) => {
      setFingeringMask(mask);
      sceneRef.current?.setFingeringMask(mask);

      const inst = instrumentRef.current;
      if (inst === 'piano') return;

      const resolved = resolveWoodwindFingering(inst, mask);
      const mode = breathModeRef.current;
      const shouldSound =
        mode === 'auto'
          ? mask > 0
          : mode === 'spacebar'
            ? spaceHeldRef.current
            : mode === 'microphone'
              ? micBlowingRef.current
              : embouchureBlowingRef.current;

      if (shouldSound && resolved !== null) {
        if (woodwindNoteRef.current !== resolved) {
          woodwindNoteRef.current = resolved;
          triggerNoteOn(resolved, 0.85);
        }
      } else if (woodwindNoteRef.current !== null) {
        triggerNoteOff(woodwindNoteRef.current);
        woodwindNoteRef.current = null;
      }
    },
    [triggerNoteOff, triggerNoteOn]
  );

  useEffect(() => {
    const audio = new MusicSimAudioEngine((inst, state) => {
      if (inst === instrumentRef.current) setAudioState(state);
    });
    audioRef.current = audio;

    metronomeRef.current = new StudioMetronome((beat) => setBeatIndex(beat));
    recorderRef.current = new StudioRecorder();
    midiRef.current = new WebMidiController({
      onDevicesChange: (devices) => setMidiDevices(devices),
      onEvent: (ev) => {
        if (ev.type === 'noteOn') triggerNoteOn(ev.midi, ev.velocity);
        else if (ev.type === 'noteOff') triggerNoteOff(ev.midi);
        else if (ev.type === 'sustain') audio.setSustain(ev.active);
        else if (ev.type === 'breath') audio.setBreath(ev.pressure);
      },
    });

    if (stageRef.current) {
      sceneRef.current = new InstrumentScene3D(stageRef.current, (currentFps) => setFps(currentFps));
    }

    return () => {
      metronomeRef.current?.stop();
      tunerRef.current?.stop();
      breathDetectorRef.current?.stop();
      midiRef.current?.disconnect();
      trackerRef.current?.dispose();
      sceneRef.current?.dispose();
      audio.dispose();
    };
  }, [triggerNoteOff, triggerNoteOn]);

  useEffect(() => {
    const profile = INSTRUMENT_PROFILES[instrument];
    setBaseMidi(profile.defaultBaseMidi);
    setFingeringMask(0);
    keyMaskRef.current = 0;
    woodwindNoteRef.current = null;
    cameraPianoMidisRef.current = new Set();
    syncActiveNotes(new Set());
    sceneRef.current?.setInstrument(instrument);
    setAudioState(audioRef.current?.getLoadState(instrument) ?? 'idle');
    void audioRef.current?.setInstrument(instrument);
  }, [instrument, syncActiveNotes]);

  useEffect(() => {
    sceneRef.current?.setViewMode(viewMode);
  }, [viewMode]);
  useEffect(() => {
    audioRef.current?.setMasterVolume(volume);
  }, [volume]);
  useEffect(() => {
    audioRef.current?.setReverbMix(reverb);
  }, [reverb]);
  useEffect(() => {
    metronomeRef.current?.setBpm(bpm);
  }, [bpm]);

  // Computer Keyboard Handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyZ') {
        setBaseMidi((m) => Math.max(24, m - 12));
        return;
      }
      if (e.code === 'KeyX') {
        setBaseMidi((m) => Math.min(84, m + 12));
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        spaceHeldRef.current = true;
        if (instrumentRef.current === 'piano') {
          audioRef.current?.setSustain(true);
        } else {
          applyWoodwindMask(keyMaskRef.current);
        }
        return;
      }

      if (instrumentRef.current !== 'piano' && woodwindKeyModeRef.current === 'realistic') {
        const bit = WOODWIND_FINGER_KEYS[e.code];
        if (bit) {
          keyMaskRef.current |= bit;
          applyWoodwindMask(keyMaskRef.current);
        }
        return;
      }

      const offset = KEYBOARD_NOTE_OFFSETS[e.code];
      if (offset !== undefined) {
        triggerNoteOn(baseMidiRef.current + offset, 0.85);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
        if (instrumentRef.current === 'piano') {
          audioRef.current?.setSustain(false);
        } else {
          applyWoodwindMask(keyMaskRef.current);
        }
        return;
      }

      if (instrumentRef.current !== 'piano' && woodwindKeyModeRef.current === 'realistic') {
        const bit = WOODWIND_FINGER_KEYS[e.code];
        if (bit) {
          keyMaskRef.current &= ~bit;
          applyWoodwindMask(keyMaskRef.current);
        }
        return;
      }

      const offset = KEYBOARD_NOTE_OFFSETS[e.code];
      if (offset !== undefined) {
        triggerNoteOff(baseMidiRef.current + offset);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [applyWoodwindMask, triggerNoteOff, triggerNoteOn]);

  const toggleCamera = async () => {
    if (visionStatus === 'running' || visionStatus === 'initializing') {
      trackerRef.current?.stop();
      releaseAllCameraNotes();
      sceneRef.current?.updateVirtualHands([]);
      overlayRef.current?.drawFrame(null, instrumentRef.current);
      setIsCameraArmed(false);
      setCameraLockReason(null);
      setDetectedFingers(0);
      setViewMode('studio');
      return;
    }

    if (!videoRef.current) return;
    setVisionError(null);
    setViewMode('camera-ar');

    if (!trackerRef.current) {
      trackerRef.current = new CameraHandTracker({
        preferWorker: true,
        onStatus: (status, err) => {
          setVisionStatus(status);
          if (err) setVisionError(err);
        },
        onFrame: (frame) => {
          setVisionLatencyMs(frame.processingMs);
          setUsingWorker(frame.usingWorker);
          setDetectedFingers(frame.detectedFingerCount);
          setIsCameraArmed(frame.isArmed);
          setCameraLockReason(frame.lockReasonTr);

          // 1. Draw crystal-clear 2D AR calibration & finger target rings 1:1 over video
          overlayRef.current?.drawFrame(frame, instrumentRef.current);

          // 2. Update 3D virtual hands
          sceneRef.current?.updateVirtualHands(frame.hands.map((h) => h.landmarks));

          // 3. Delta-calibrated embouchure reading
          setEmbouchureStrength(frame.embouchure.strength);
          embouchureBlowingRef.current = frame.embouchure.isBlowing;
          if (breathModeRef.current === 'embouchure' && frame.embouchure.isBlowing) {
            audioRef.current?.setBreath(Math.max(0.4, frame.embouchure.strength));
          }

          // 4. HARD SAFETY GATE: NEVER play any camera note unless 10-finger calibrated & aligned!
          if (!frame.isArmed) {
            releaseAllCameraNotes();
            if (instrumentRef.current !== 'piano' && keyMaskRef.current === 0) {
              setFingeringMask(0);
              sceneRef.current?.setFingeringMask(0);
            }
            return;
          }

          if (instrumentRef.current === 'piano') {
            const nextSet = new Set(frame.pianoPressedMidis);
            const prevSet = cameraPianoMidisRef.current;
            for (const midi of nextSet) {
              if (!prevSet.has(midi)) triggerNoteOn(midi, 0.85);
            }
            for (const midi of prevSet) {
              if (!nextSet.has(midi)) triggerNoteOff(midi);
            }
            cameraPianoMidisRef.current = nextSet;
          } else {
            const debounced = debouncerRef.current.update(frame.woodwindMask, frame.timestamp);
            if (debounced.changed || frame.woodwindMask === 0 || breathModeRef.current === 'embouchure') {
              applyWoodwindMask(debounced.mask);
            }
          }
        },
      });
      trackerRef.current.setInstrument(instrumentRef.current);
      trackerRef.current.setBaseMidi(baseMidiRef.current);
    }

    await trackerRef.current.start(videoRef.current);
  };

  const toggleEmbouchure = async () => {
    const next = !embouchureEnabled;
    setEmbouchureEnabled(next);
    await trackerRef.current?.setEmbouchureTracking(next);
    if (next) setBreathMode('embouchure');
    else setBreathMode('auto');
  };

  const toggleMicrophone = async () => {
    if (micActive) {
      breathDetectorRef.current?.stop();
      micBlowingRef.current = false;
      setMicActive(false);
      setBreathPressure(0);
      setBreathMode('auto');
      return;
    }

    try {
      if (!breathDetectorRef.current) breathDetectorRef.current = new MicrophoneBreathDetector();
      await breathDetectorRef.current.start((pressure, isBlowing) => {
        setBreathPressure(pressure);
        micBlowingRef.current = isBlowing;
        audioRef.current?.setBreath(pressure);
        if (instrumentRef.current !== 'piano' && breathModeRef.current === 'microphone') {
          applyWoodwindMask(keyMaskRef.current || fingeringMask);
        }
      });
      setMicActive(true);
      setBreathMode('microphone');
    } catch {
      setVisionError('Mikrofon izni alınamadı.');
    }
  };

  const toggleMetronome = async () => {
    if (!metronomeRef.current || !audioRef.current) return;
    if (metronomeRunning) {
      metronomeRef.current.stop();
      setMetronomeRunning(false);
    } else {
      const ctx = await audioRef.current.ensureContext();
      metronomeRef.current.start(ctx);
      setMetronomeRunning(true);
    }
  };

  const toggleTuner = async () => {
    if (tunerRunning) {
      tunerRef.current?.stop();
      setTunerRunning(false);
      setTunerReading(null);
      return;
    }
    try {
      if (!tunerRef.current) tunerRef.current = new ChromaticTuner();
      await tunerRef.current.start((reading) => setTunerReading(reading));
      setTunerRunning(true);
    } catch {
      setVisionError('Akort cihazı için mikrofon izni alınamadı.');
    }
  };

  const toggleRecord = async () => {
    if (!recorderRef.current || !audioRef.current) return;
    if (recording) {
      const track = await recorderRef.current.stop(
        `${INSTRUMENT_PROFILES[instrument].nameTr} #${tracks.length + 1}`
      );
      setTracks((prev) => [track, ...prev]);
      setRecording(false);
    } else {
      await audioRef.current.ensureContext();
      recorderRef.current.start(instrument, audioRef.current.getRecordingStream());
      setRecording(true);
    }
  };

  const handleUploadGlb = async (file: File) => {
    const url = URL.createObjectURL(file);
    try {
      await sceneRef.current?.loadCustomGlb(url);
    } catch {
      setVisionError('Özel .glb modeli yüklenemedi.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const activeNoteLabels = Array.from(activeMidis)
    .sort((a, b) => a - b)
    .map((m) => midiToNoteInfo(m).nameTr);

  const profile = INSTRUMENT_PROFILES[instrument];

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      {/* Top Studio Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/90 px-4 py-2.5 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
            <Music2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white">MusicSim 3D Studio</h1>
            <p className="text-[11px] text-slate-400">10 Parmak Kalibrasyon · 3D AR · Web MIDI</p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
          {INSTRUMENT_LIST.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setInstrument(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                instrument === item.id
                  ? 'bg-sky-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {item.nameTr}
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void toggleCamera()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              visionStatus === 'running'
                ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            {visionStatus === 'running' ? (
              <>
                <CameraOff className="h-3.5 w-3.5" /> Kamerayı Kapat
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" /> Kamera El Takibi
              </>
            )}
          </button>

          {visionStatus === 'running' && (
            <button
              type="button"
              onClick={() => {
                releaseAllCameraNotes();
                trackerRef.current?.resetCalibration();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/25"
            >
              <Crosshair className="h-3.5 w-3.5" /> Yeniden Kalibre Et
            </button>
          )}

          {instrument !== 'piano' && visionStatus === 'running' && (
            <button
              type="button"
              onClick={() => void toggleEmbouchure()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                embouchureEnabled
                  ? 'border-violet-500/50 bg-violet-500/20 text-violet-300'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Smile className="h-3.5 w-3.5" /> Dudak Üfleme{' '}
              {embouchureEnabled ? `(${Math.round(embouchureStrength * 100)}%)` : ''}
            </button>
          )}

          {instrument !== 'piano' && (
            <button
              type="button"
              onClick={() => void toggleMicrophone()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                micActive
                  ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {micActive ? (
                <>
                  <MicOff className="h-3.5 w-3.5" /> Nefes ({Math.round(breathPressure * 100)}%)
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" /> Mikrofon Nefes
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setToolsOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
              toolsOpen
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                : 'border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            <PanelRight className="h-3.5 w-3.5" /> Araçlar
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex flex-1 overflow-hidden">
        <main className="relative flex-1 overflow-hidden bg-slate-950">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover transition-opacity duration-300 ${
              viewMode === 'camera-ar' && visionStatus === 'running' ? 'opacity-70' : 'opacity-0'
            }`}
          />

          {/* 3D Instrument Stage */}
          <div ref={stageRef} className="relative z-10 h-full w-full" />

          {/* 2D AR Calibration & Finger Alignment Guide Overlay */}
          {visionStatus === 'running' && <CameraOverlayCanvas ref={overlayRef} />}

          {/* Top-center Camera Lock / Armed Status Banner */}
          {visionStatus === 'running' && (
            <div className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2">
              {isCameraArmed ? (
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/50 bg-emerald-950/85 px-4 py-1.5 text-xs font-semibold text-emerald-200 shadow-lg backdrop-blur">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  10/10 Parmak Hazır · Çalmaya Açık
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/50 bg-amber-950/90 px-4 py-1.5 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur">
                  <Lock className="h-4 w-4 text-amber-400" />
                  {cameraLockReason ?? `2 El / 10 Parmak Bekleniyor (${detectedFingers}/10)`}
                </div>
              )}
            </div>
          )}

          {/* Top-left Instrument & Note HUD */}
          <div className="pointer-events-none absolute left-4 top-4 z-20 flex flex-col gap-2">
            <div className="rounded-xl border border-slate-800/80 bg-slate-900/80 px-3.5 py-2.5 backdrop-blur-md">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: profile.accentColor }}
                />
                <span className="text-sm font-semibold text-white">{profile.nameTr}</span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {audioState === 'ready'
                    ? 'Gerçek Sample Hazır'
                    : audioState === 'loading'
                      ? 'Ses Yükleniyor...'
                      : audioState === 'fallback'
                        ? 'Çevrimdışı Synth'
                        : 'Hazır'}
                </span>
              </div>
              <p className="mt-1 max-w-xs text-[11px] text-slate-400">{profile.descriptionTr}</p>
            </div>

            {activeNoteLabels.length > 0 && (
              <div className="inline-flex w-fit items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-950/70 px-3 py-1.5 backdrop-blur">
                <span className="text-[11px] text-sky-300">Çalınan:</span>
                <span className="font-mono text-sm font-bold text-white">
                  {activeNoteLabels.join(' · ')}
                </span>
              </div>
            )}

            {visionError && (
              <div className="max-w-xs rounded-xl border border-rose-500/40 bg-rose-950/80 px-3 py-2 text-xs text-rose-200">
                {visionError}
              </div>
            )}
          </div>

          {/* Top-right Audio Mixer & Telemetry HUD */}
          <div className="absolute right-4 top-4 z-20 flex flex-col gap-2 rounded-xl border border-slate-800/80 bg-slate-900/80 p-3 text-xs backdrop-blur-md">
            <div className="flex items-center justify-between gap-3 font-mono text-[11px] text-slate-400">
              <span>{fps} FPS</span>
              <span>
                CV: {visionLatencyMs} ms {visionStatus === 'running' ? (usingWorker ? '(Worker)' : '(GPU)') : ''}
              </span>
            </div>

            <label className="flex items-center gap-2 text-slate-300">
              <Volume2 className="h-3.5 w-3.5 text-sky-400" />
              <span className="w-12">Ses</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-24 accent-sky-500"
              />
            </label>

            <label className="flex items-center gap-2 text-slate-300">
              <Sliders className="h-3.5 w-3.5 text-sky-400" />
              <span className="w-12">Reverb</span>
              <input
                type="range"
                min={0}
                max={0.65}
                step={0.05}
                value={reverb}
                onChange={(e) => setReverb(Number(e.target.value))}
                className="w-24 accent-sky-500"
              />
            </label>
          </div>
        </main>

        {toolsOpen && (
          <StudioToolsDrawer
            midiSupported={WebMidiController.isSupported()}
            midiDevices={midiDevices}
            onConnectMidi={() => void midiRef.current?.connect()}
            metronomeRunning={metronomeRunning}
            bpm={bpm}
            beatIndex={beatIndex}
            onToggleMetronome={() => void toggleMetronome()}
            onChangeBpm={setBpm}
            tunerRunning={tunerRunning}
            tunerReading={tunerReading}
            onToggleTuner={() => void toggleTuner()}
            recording={recording}
            tracks={tracks}
            onToggleRecord={() => void toggleRecord()}
            onPlayTrack={(trk) => {
              recorderRef.current?.playTrack(trk, {
                onNoteOn: (m, v) => triggerNoteOn(m, v),
                onNoteOff: (m) => triggerNoteOff(m),
              });
            }}
            onUploadGlb={(file) => void handleUploadGlb(file)}
          />
        )}
      </div>

      <StudioDeck
        instrument={instrument}
        baseMidi={baseMidi}
        activeMidis={activeMidis}
        fingeringMask={fingeringMask}
        woodwindKeyMode={woodwindKeyMode}
        onToggleWoodwindKeyMode={setWoodwindKeyMode}
        onShiftOctave={(delta) => setBaseMidi((m) => Math.max(24, Math.min(84, m + delta)))}
        onPressMidi={(midi) => triggerNoteOn(midi, 0.85)}
        onReleaseMidi={(midi) => triggerNoteOff(midi)}
        onToggleFingerBit={(bit) => {
          keyMaskRef.current ^= bit;
          applyWoodwindMask(keyMaskRef.current);
        }}
      />
    </div>
  );
}
