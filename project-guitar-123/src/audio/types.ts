export type InstrumentName = 'guitar' | 'drums' | 'bass' | 'piano';
export type SampleSetName = 'steel' | 'nylon';
export type SamplerStatus = 'loading' | 'ready' | 'error';
export type DrumKitName = 'classic' | 'electro' | 'lofi' | 'jazz';
export type BassSoundName = 'analog' | 'round' | 'punch' | 'upright';
export type PianoSoundName = 'electric' | 'soft' | 'bright' | 'harpsichord';

/** Посылы канала в общие эффекты, 0…100. */
export interface ChannelSends {
  reverb: number;
  delay: number;
}

/** Трёхполосный эквалайзер канала в дБ, −12…+12. */
export interface ChannelEq {
  low: number;
  mid: number;
  high: number;
}

/** Инсерт-эффекты канала, 0…100. */
export interface ChannelEffects {
  /** Перегруз/дисторшн. */
  drive: number;
  /** Хорус. */
  chorus: number;
  /** Открытие низкочастотного фильтра: 100 — полностью открыт. */
  filter: number;
}

/** Настройки звука, не входящие в музыкальный проект. */
export interface AudioSettings {
  tone: number;
  enabled: boolean;
  hardness: number;
  volumes: Record<InstrumentName, number>;
  /** Панорама канала −1…1. */
  pans: Record<InstrumentName, number>;
  sends: Record<InstrumentName, ChannelSends>;
  eq: Record<InstrumentName, ChannelEq>;
  effects: Record<InstrumentName, ChannelEffects>;
  /** Громкость мастер-шины 0…100. */
  masterVolume: number;
  capo: number;
  drumKit: DrumKitName;
  bassSound: BassSoundName;
  pianoSound: PianoSoundName;
  sampleSet: SampleSetName;
  metronomeEnabled: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  tone: 35,
  enabled: true,
  hardness: 60,
  volumes: { guitar: 80, drums: 90, bass: 80, piano: 70 },
  pans: { guitar: 0, drums: 0, bass: 0, piano: 0 },
  sends: {
    guitar: { reverb: 18, delay: 0 },
    drums: { reverb: 6, delay: 0 },
    bass: { reverb: 0, delay: 0 },
    piano: { reverb: 14, delay: 0 },
  },
  eq: {
    guitar: { low: 0, mid: 0, high: 0 },
    drums: { low: 0, mid: 0, high: 0 },
    bass: { low: 0, mid: 0, high: 0 },
    piano: { low: 0, mid: 0, high: 0 },
  },
  effects: {
    guitar: { drive: 0, chorus: 0, filter: 100 },
    drums: { drive: 0, chorus: 0, filter: 100 },
    bass: { drive: 0, chorus: 0, filter: 100 },
    piano: { drive: 0, chorus: 0, filter: 100 },
  },
  masterVolume: 100,
  capo: 0,
  drumKit: 'classic',
  bassSound: 'analog',
  pianoSound: 'electric',
  sampleSet: 'steel',
  metronomeEnabled: false,
};
