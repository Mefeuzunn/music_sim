import type { InstrumentEvent, InstrumentId } from './types';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
  state: 'connected' | 'disconnected';
}

export interface ParsedMidiPacket {
  kind: 'noteOn' | 'noteOff' | 'sustain' | 'breath' | 'pitchBend' | 'unknown';
  midi?: number;
  velocity?: number;
  active?: boolean;
  pressure?: number;
  cents?: number;
}

/**
 * Pure parser for standard 3-byte Web MIDI messages.
 * Supports Note On/Off, CC64 Sustain, CC2/CC11 Breath/Expression, and 14-bit Pitch Bend.
 */
export function parseMidiMessage(data: Uint8Array): ParsedMidiPacket {
  if (data.length < 2) return { kind: 'unknown' };
  const status = data[0] & 0xf0;
  const d1 = data[1];
  const d2 = data.length > 2 ? data[2] : 0;

  if (status === 0x90) {
    if (d2 === 0) {
      return { kind: 'noteOff', midi: d1 };
    }
    return { kind: 'noteOn', midi: d1, velocity: d2 / 127 };
  }

  if (status === 0x80) {
    return { kind: 'noteOff', midi: d1 };
  }

  if (status === 0xb0) {
    // CC64 = Sustain Pedal
    if (d1 === 64) {
      return { kind: 'sustain', active: d2 >= 64 };
    }
    // CC2 = Breath Controller (EWI), CC11 = Expression
    if (d1 === 2 || d1 === 11) {
      return { kind: 'breath', pressure: d2 / 127 };
    }
  }

  if (status === 0xe0) {
    // 14-bit Pitch Bend (0..16383, center 8192 -> ±200 cents)
    const raw = (d2 << 7) | d1;
    const normalized = (raw - 8192) / 8192;
    return { kind: 'pitchBend', cents: Math.round(normalized * 200) };
  }

  return { kind: 'unknown' };
}

/**
 * Browser Web MIDI API controller for plug-and-play MIDI keyboards and electronic wind controllers (EWI).
 */
export class WebMidiController {
  private access: MIDIAccess | null = null;
  private activeInstrument: InstrumentId = 'piano';
  private onEvent?: (event: InstrumentEvent) => void;
  private onDevicesChange?: (devices: MidiDeviceInfo[]) => void;

  constructor(options?: {
    onEvent?: (event: InstrumentEvent) => void;
    onDevicesChange?: (devices: MidiDeviceInfo[]) => void;
  }) {
    this.onEvent = options?.onEvent;
    this.onDevicesChange = options?.onDevicesChange;
  }

  public setInstrument(instrument: InstrumentId): void {
    this.activeInstrument = instrument;
  }

  public static isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  public async connect(): Promise<MidiDeviceInfo[]> {
    if (!WebMidiController.isSupported()) {
      return [];
    }

    this.access = await navigator.requestMIDIAccess({ sysex: false });
    this.bindInputs();
    this.access.onstatechange = () => {
      this.bindInputs();
    };
    return this.getConnectedDevices();
  }

  public getConnectedDevices(): MidiDeviceInfo[] {
    if (!this.access) return [];
    const list: MidiDeviceInfo[] = [];
    this.access.inputs.forEach((input) => {
      list.push({
        id: input.id,
        name: input.name ?? 'MIDI Cihazı',
        manufacturer: input.manufacturer ?? '',
        state: input.state === 'connected' ? 'connected' : 'disconnected',
      });
    });
    return list;
  }

  public disconnect(): void {
    if (!this.access) return;
    this.access.inputs.forEach((input) => {
      input.onmidimessage = null;
    });
    this.access.onstatechange = null;
    this.access = null;
  }

  private bindInputs(): void {
    if (!this.access) return;
    this.access.inputs.forEach((input) => {
      input.onmidimessage = (msg) => {
        if (!msg.data) return;
        const parsed = parseMidiMessage(msg.data);
        const now = performance.now();
        const instrument = this.activeInstrument;

        switch (parsed.kind) {
          case 'noteOn':
            this.onEvent?.({
              type: 'noteOn',
              instrument,
              midi: parsed.midi!,
              velocity: parsed.velocity ?? 0.8,
              source: 'midi',
              timestamp: now,
            });
            break;
          case 'noteOff':
            this.onEvent?.({
              type: 'noteOff',
              instrument,
              midi: parsed.midi!,
              source: 'midi',
              timestamp: now,
            });
            break;
          case 'sustain':
            this.onEvent?.({
              type: 'sustain',
              instrument,
              active: Boolean(parsed.active),
              source: 'midi',
              timestamp: now,
            });
            break;
          case 'breath':
            this.onEvent?.({
              type: 'breath',
              instrument,
              pressure: parsed.pressure ?? 0,
              source: 'midi',
              timestamp: now,
            });
            break;
          case 'pitchBend':
            this.onEvent?.({
              type: 'pitchBend',
              instrument,
              cents: parsed.cents ?? 0,
              source: 'midi',
              timestamp: now,
            });
            break;
        }
      };
    });

    this.onDevicesChange?.(this.getConnectedDevices());
  }
}
