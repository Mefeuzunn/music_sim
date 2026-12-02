import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Crosshair,
  Hand,
  Lock,
  Mic,
  MicOff,
  PanelRight,
  ShieldCheck,
  Sliders,
  Smile,
  Volume2,
} from 'lucide-react';
import {
  INSTRUMENT_LIST,
  INSTRUMENT_PROFILES,
  KEYBOARD_NOTE_OFFSETS,
  WOODWIND_FINGER_KEYS,
  WebMidiController,
  midiToNoteInfo,
  resolveWoodwindEntry,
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
  type CameraPlayMode,
  type VisionStatus,
} from '@music-sim/vision-engine';
import { InstrumentScene3D } from '@music-sim/scene-3d';
import {
  CameraOverlayCanvas,
  type CameraOverlayHandle,
} from './components/CameraOverlayCanvas';
import { StudioDeck } from './components/StudioDeck';
import { StudioToolsDrawer } from './components/StudioToolsDrawer';
import { StatusLed, StudioButton } from './components/ui/primitives';

export function App() {
  const [instrument, setInstrument] = useState<InstrumentId>('piano');
  const [viewMode, setViewMode] = useState<ViewMode>('studio');
  const [cameraPlayMode, setCameraPlayMode] = useState<CameraPlayMode>('pinch');
  const [breathMode, setBreathMode] = useState<BreathMode>('auto');
  const [woodwindKeyMode, setWoodwindKeyMode] = useState<'easy' | 'realistic'>('easy');
  const [baseMidi, setBaseMidi] = useState<number>(48);
  const [toolsOpen, setToolsOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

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

  // Throttled HUD sync (~8 Hz) prevents React 60 FPS re-render lag
  const lastHudSyncRef = useRef(0);
  const hudCacheRef = useRef({
    fingers: -1,
    armed: false,
    lockReason: null as string | null,
    worker: false,
  });

  const activeMidisRef = useRef<Set<number>>(new Set());
  const cameraActiveMidisRef = useRef<Set<number>>(new Set());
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
    trackerRef.current?.setPlayMode(cameraPlayMode);
  }, [cameraPlayMode]);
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
      audioRef.current?.noteOn(midi, velocity);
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
    if (cameraActiveMidisRef.current.size > 0) {
      for (const midi of cameraActiveMidisRef.current) {
        triggerNoteOff(midi);
      }
      cameraActiveMidisRef.current = new Set();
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

      const entry = resolveWoodwindEntry(inst, mask, true);
      const resolved = entry?.concertMidi ?? null;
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
      sceneRef.current = new InstrumentScene3D(stageRef.current, {
        onFps: (currentFps) => setFps(currentFps),
        onKeyPointerDown: (midi) => triggerNoteOn(midi, 0.88),
        onKeyPointerUp: (midi) => triggerNoteOff(midi),
        onWoodwindPadClick: (bit) => {
          keyMaskRef.current ^= bit;
          applyWoodwindMask(keyMaskRef.current);
        },
      });
    }

    // Panic silence on window blur so no note can EVER stick if user switches tabs
    const onBlur = () => {
      audio.stopAll();
      cameraActiveMidisRef.current = new Set();
      woodwindNoteRef.current = null;
      syncActiveNotes(new Set());
    };
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('blur', onBlur);
      metronomeRef.current?.stop();
      tunerRef.current?.stop();
      breathDetectorRef.current?.stop();
      midiRef.current?.disconnect();
      trackerRef.current?.dispose();
      sceneRef.current?.dispose();
      audio.dispose();
    };
  }, [applyWoodwindMask, syncActiveNotes, triggerNoteOff, triggerNoteOn]);

  useEffect(() => {
    const profile = INSTRUMENT_PROFILES[instrument];
    setBaseMidi(instrument === 'piano' ? 48 : profile.defaultBaseMidi);
    setFingeringMask(0);
    keyMaskRef.current = 0;
    woodwindNoteRef.current = null;
    cameraActiveMidisRef.current = new Set();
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

  // Full 4-Row Bass-to-Treble Keyboard Handler for ALL 5 Instruments
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setBaseMidi((m) => Math.max(24, m - 12));
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        setBaseMidi((m) => Math.min(72, m + 12));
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
      audioRef.current?.stopAll();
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
    // Warm up AudioContext synchronously on the user's button click so notes fire with 0 ms async delay!
    void audioRef.current?.ensureContext();
    setViewMode('camera-ar');

    if (!trackerRef.current) {
      trackerRef.current = new CameraHandTracker({
        preferWorker: true,
        onStatus: (status, err) => {
          setVisionStatus(status);
          if (err) setVisionError(err);
        },
        onFrame: (frame) => {
          overlayRef.current?.drawFrame(frame, instrumentRef.current);

          const now = frame.timestamp;
          if (now - lastHudSyncRef.current >= 125) {
            lastHudSyncRef.current = now;
            setVisionLatencyMs(frame.processingMs);
            if (hudCacheRef.current.worker !== frame.usingWorker) {
              hudCacheRef.current.worker = frame.usingWorker;
              setUsingWorker(frame.usingWorker);
            }
            if (hudCacheRef.current.fingers !== frame.detectedFingerCount) {
              hudCacheRef.current.fingers = frame.detectedFingerCount;
              setDetectedFingers(frame.detectedFingerCount);
            }
            if (hudCacheRef.current.armed !== frame.isArmed) {
              hudCacheRef.current.armed = frame.isArmed;
              setIsCameraArmed(frame.isArmed);
            }
            if (hudCacheRef.current.lockReason !== frame.lockReasonTr) {
              hudCacheRef.current.lockReason = frame.lockReasonTr;
              setCameraLockReason(frame.lockReasonTr);
            }
            if (embouchureBlowingRef.current !== frame.embouchure.isBlowing) {
              setEmbouchureStrength(frame.embouchure.strength);
            }
          }

          embouchureBlowingRef.current = frame.embouchure.isBlowing;
          if (breathModeRef.current === 'embouchure' && frame.embouchure.isBlowing) {
            audioRef.current?.setBreath(Math.max(0.4, frame.embouchure.strength));
          }

          if (!frame.isArmed) {
            releaseAllCameraNotes();
            if (instrumentRef.current !== 'piano' && keyMaskRef.current === 0) {
              setFingeringMask(0);
              sceneRef.current?.setFingeringMask(0);
            }
            return;
          }

          // Animate 3D woodwind tone holes cleanly
          if (instrumentRef.current !== 'piano') {
            sceneRef.current?.setFingeringMask(frame.woodwindMask);
          }

          // Respect breath gate on woodwinds if user explicitly turned on Microphone or Embouchure mode
          const breathBlocked =
            instrumentRef.current !== 'piano' &&
            ((breathModeRef.current === 'microphone' && !micBlowingRef.current) ||
              (breathModeRef.current === 'embouchure' && !embouchureBlowingRef.current));

          const nextSet = breathBlocked ? new Set<number>() : new Set(frame.activeCameraMidis);
          const prevSet = cameraActiveMidisRef.current;

          // Strictly release any note no longer pinched/folded FIRST (zero stuck notes!)
          for (const midi of prevSet) {
            if (!nextSet.has(midi)) triggerNoteOff(midi);
          }
          // Then start newly pinched/folded notes synchronously
          for (const midi of nextSet) {
            if (!prevSet.has(midi)) triggerNoteOn(midi, 0.88);
          }
          cameraActiveMidisRef.current = nextSet;
        },
      });
      trackerRef.current.setInstrument(instrumentRef.current);
      trackerRef.current.setPlayMode(cameraPlayMode);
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

  const handlePreviewFingering = (mask: number, concertMidi: number) => {
    setFingeringMask(mask);
    sceneRef.current?.setFingeringMask(mask);
    triggerNoteOn(concertMidi, 0.85);
    window.setTimeout(() => {
      triggerNoteOff(concertMidi);
    }, 650);
  };

  const activeNoteLabels = Array.from(activeMidis)
    .sort((a, b) => a - b)
    .map((m) => midiToNoteInfo(m).nameTr);

  const profile = INSTRUMENT_PROFILES[instrument];

  return (
    <div className="flex h-full flex-col bg-[#09090b] text-zinc-100">
      {/* Responsive Hardware Top Bar */}
      <header className="flex flex-col gap-2 border-b border-zinc-800/90 bg-[#111113] px-3 py-2 lg:flex-row lg:items-center lg:justify-between lg:px-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 font-mono text-xs font-bold text-[#f97316]">
              MS
            </div>
            <div className="flex items-baseline gap-2">
              <h1 className="text-sm font-semibold tracking-tight text-zinc-100">MusicSim</h1>
              <span className="hidden font-mono text-[10px] uppercase tracking-widest text-zinc-500 sm:inline">
                Studio v0.4
              </span>
            </div>
          </div>

          {/* Compact Mobile / Tablet Controls */}
          <div className="flex items-center gap-1.5 lg:hidden">
            <StudioButton
              size="xs"
              variant={visionStatus === 'running' ? 'active' : 'default'}
              onClick={() => void toggleCamera()}
            >
              {visionStatus === 'running' ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{visionStatus === 'running' ? 'Açık' : 'Kamera'}</span>
            </StudioButton>

            {visionStatus === 'running' && (
              <StudioButton
                size="xs"
                variant={cameraPlayMode === 'pinch' ? 'active' : 'default'}
                onClick={() => setCameraPlayMode((m) => (m === 'pinch' ? 'fingers' : 'pinch'))}
              >
                <Hand className="h-3.5 w-3.5" />
              </StudioButton>
            )}

            {instrument !== 'piano' && (
              <StudioButton
                size="xs"
                variant={micActive ? 'active' : 'default'}
                onClick={() => void toggleMicrophone()}
              >
                {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </StudioButton>
            )}

            <StudioButton
              size="xs"
              variant={toolsOpen ? 'primary' : 'default'}
              onClick={() => setToolsOpen((v) => !v)}
            >
              <PanelRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Panel</span>
            </StudioButton>
          </div>
        </div>

        {/* Scrollable Instrument Bar on Mobile/Tablet */}
        <nav className="no-scrollbar flex items-center gap-0.5 overflow-x-auto rounded-md border border-zinc-800 bg-[#09090b] p-0.5">
          {INSTRUMENT_LIST.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setInstrument(item.id)}
              className={`flex-1 shrink-0 whitespace-nowrap rounded px-3 py-1 text-xs font-medium transition lg:flex-none ${
                instrument === item.id
                  ? 'bg-[#fafafa] text-[#09090b]'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
              }`}
            >
              {item.nameTr}
            </button>
          ))}
        </nav>

        {/* Desktop Controls */}
        <div className="hidden items-center gap-1.5 lg:flex">
          <StudioButton
            variant={visionStatus === 'running' ? 'active' : 'default'}
            onClick={() => void toggleCamera()}
          >
            {visionStatus === 'running' ? (
              <>
                <CameraOff className="h-3.5 w-3.5" /> Kamera Açık
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5" /> Kamera
              </>
            )}
          </StudioButton>

          {visionStatus === 'running' && (
            <StudioButton
              onClick={() => {
                releaseAllCameraNotes();
                audioRef.current?.stopAll();
                trackerRef.current?.resetCalibration();
              }}
            >
              <Crosshair className="h-3.5 w-3.5" /> Kalibre
            </StudioButton>
          )}

          {visionStatus === 'running' && (
            <StudioButton
              variant={cameraPlayMode === 'pinch' ? 'active' : 'default'}
              onClick={() => setCameraPlayMode((m) => (m === 'pinch' ? 'fingers' : 'pinch'))}
            >
              <Hand className="h-3.5 w-3.5" />
              {cameraPlayMode === 'pinch' ? 'Çimdik (8 Nota)' : 'Parmak Katlama'}
            </StudioButton>
          )}

          {instrument !== 'piano' && visionStatus === 'running' && (
            <StudioButton
              variant={embouchureEnabled ? 'active' : 'default'}
              onClick={() => void toggleEmbouchure()}
            >
              <Smile className="h-3.5 w-3.5" /> Dudak{' '}
              {embouchureEnabled ? `${Math.round(embouchureStrength * 100)}%` : ''}
            </StudioButton>
          )}

          {instrument !== 'piano' && (
            <StudioButton
              variant={micActive ? 'active' : 'default'}
              onClick={() => void toggleMicrophone()}
            >
              {micActive ? (
                <>
                  <MicOff className="h-3.5 w-3.5" /> {Math.round(breathPressure * 100)}%
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" /> Nefes
                </>
              )}
            </StudioButton>
          )}

          <StudioButton
            variant={toolsOpen ? 'primary' : 'default'}
            onClick={() => setToolsOpen((v) => !v)}
          >
            <PanelRight className="h-3.5 w-3.5" /> Panel
          </StudioButton>
        </div>
      </header>

      {/* Main Stage + Drawer */}
      <div className="flex flex-1 overflow-hidden">
        <main className="relative flex-1 overflow-hidden bg-[#09090b]">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-cover transition-opacity duration-300 ${
              viewMode === 'camera-ar' && visionStatus === 'running' ? 'opacity-70' : 'opacity-0'
            }`}
          />

          <div ref={stageRef} className="relative z-10 h-full w-full touch-none" />

          {visionStatus === 'running' && <CameraOverlayCanvas ref={overlayRef} />}

          {/* Top-center Camera Readiness / Lock Pill */}
          {visionStatus === 'running' && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-30 -translate-x-1/2">
              {isCameraArmed ? (
                <div className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-emerald-500/40 bg-[#09090b]/90 px-3 py-1 text-[11px] font-medium text-emerald-300 backdrop-blur-md sm:px-3.5 sm:py-1.5 sm:text-xs">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  {cameraPlayMode === 'pinch'
                    ? 'Başparmak + Parmak Dokun = Çal · Bırak = Sus'
                    : 'Parmak Katla = Çal · Aç = Sus'}
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-amber-500/40 bg-[#09090b]/90 px-3 py-1 text-[11px] font-medium text-amber-200 backdrop-blur-md sm:px-3.5 sm:py-1.5 sm:text-xs">
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                  {cameraLockReason ?? `2 El Gösterin (${detectedFingers}/10)`}
                </div>
              )}
            </div>
          )}

          {/* Top-left Status Badge */}
          <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 flex flex-col gap-1.5 sm:left-4 sm:top-3">
            <div className="inline-flex items-center gap-2 rounded-md border border-zinc-800 bg-[#111113]/90 px-2.5 py-1 backdrop-blur-md sm:px-3 sm:py-1.5">
              <StatusLed
                color={
                  audioState === 'ready'
                    ? 'emerald'
                    : audioState === 'loading'
                      ? 'amber'
                      : 'orange'
                }
              />
              <span className="text-xs font-semibold text-zinc-100">{profile.nameTr}</span>
              <span className="hidden font-mono text-[10px] text-zinc-500 sm:inline">
                {audioState === 'ready'
                  ? 'SAMPLE'
                  : audioState === 'loading'
                    ? 'LOADING'
                    : audioState === 'fallback'
                      ? 'SYNTH'
                      : 'READY'}
              </span>
            </div>

            {activeNoteLabels.length > 0 && (
              <div className="inline-flex w-fit items-center gap-2 rounded-md border border-[#f97316]/50 bg-[#09090b]/90 px-2.5 py-1 backdrop-blur-md sm:px-3 sm:py-1.5">
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  OUT
                </span>
                <span className="font-mono text-sm font-bold text-[#fb923c]">
                  {activeNoteLabels.join(' · ')}
                </span>
              </div>
            )}

            {visionError && (
              <div className="max-w-xs rounded-md border border-red-500/40 bg-red-950/90 px-3 py-2 text-xs text-red-200">
                {visionError}
              </div>
            )}
          </div>

          {/* Bottom-left Compact Telemetry & Mini Mixer */}
          <div className="absolute bottom-2.5 left-2.5 z-20 flex items-center gap-2.5 rounded-md border border-zinc-800 bg-[#111113]/90 px-2.5 py-1.5 text-[11px] backdrop-blur-md sm:bottom-3 sm:left-4 sm:gap-3 sm:px-3">
            <span className="font-mono text-zinc-400">{fps} FPS</span>
            {visionStatus === 'running' && (
              <span className="hidden font-mono text-zinc-400 sm:inline">
                CV {visionLatencyMs}ms {usingWorker ? 'WORKER' : 'GPU'}
              </span>
            )}
            <label className="flex items-center gap-1.5 text-zinc-400">
              <Volume2 className="h-3.5 w-3.5 text-zinc-300" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="w-14 sm:w-16"
              />
            </label>
            <label className="hidden items-center gap-1.5 text-zinc-400 sm:flex">
              <Sliders className="h-3.5 w-3.5 text-zinc-300" />
              <input
                type="range"
                min={0}
                max={0.65}
                step={0.05}
                value={reverb}
                onChange={(e) => setReverb(Number(e.target.value))}
                className="w-16"
              />
            </label>
          </div>
        </main>

        {toolsOpen && (
          <StudioToolsDrawer
            instrument={instrument}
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
            onPreviewFingering={handlePreviewFingering}
            onUploadGlb={(file) => void handleUploadGlb(file)}
            onClose={() => setToolsOpen(false)}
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
        onShiftOctave={(delta) => setBaseMidi((m) => Math.max(24, Math.min(72, m + delta)))}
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
