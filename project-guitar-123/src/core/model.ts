import type { ChordShape } from '../data/types';
import type { GridStep } from '../data/sequencer';
import { DEFAULT_TIME_SIGNATURE, PPQ, type TimeSignature } from './time';

/** Версия формата проекта. Растёт при несовместимых изменениях модели. */
export const SCHEMA_VERSION = 2;

export type TrackKind = 'guitar' | 'bass' | 'piano' | 'drums';

export type DrumHit = 'kick' | 'snare' | 'hihat' | 'tom' | 'clap' | 'crash';

/**
 * Содержимое события. События разных инструментов живут в одной модели,
 * но различаются по типу — это позволяет позже рисовать их в piano roll,
 * арранжере и микшере без привязки к текущим экранам приложения.
 */
export type EventData =
  | { type: 'chord'; chord: string; frets: ChordShape; strum: 'down' | 'up' }
  | { type: 'mute'; chord?: string }
  | { type: 'note'; midi: number }
  | { type: 'drum'; hit: DrumHit };

export interface TimelineEvent {
  id: string;
  trackId: string;
  /** Начало в тиках от старта паттерна. */
  startTick: number;
  /** Длительность в тиках (для ударных — короткий импульс). */
  durationTicks: number;
  /** Громкость 0…1. */
  velocity: number;
  data: EventData;
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  /** Громкость канала 0…100. */
  volume: number;
  /** Панорама −1…1. */
  pan: number;
  muted: boolean;
  solo: boolean;
  /** Цвет дорожки в интерфейсе. */
  color: string;
}

/** Настройки генератора аккомпанемента (вкладка «Студия»). */
export interface StudioSource {
  type: 'studio';
  progression: string[];
  rowPatterns: string[];
  drumPattern: string;
  bassPattern: string;
  pianoPattern: string;
}

/** Настройки пошаговой сетки (вкладка «Секвенсор»). */
export interface SequencerSource {
  type: 'sequencer';
  grid: GridStep[];
  gridLength: number;
}

/**
 * Откуда берётся содержимое паттерна.
 * `manual` — события рисуются напрямую (piano roll, будущие этапы).
 */
export type PatternSource =
  | StudioSource
  | SequencerSource
  | { type: 'manual' };

export interface Pattern {
  id: string;
  name: string;
  /** Длина паттерна в тиках (может не совпадать с целым числом тактов). */
  lengthTicks: number;
  source: PatternSource;
  events: TimelineEvent[];
}

/** Клип арранжера: ссылка на паттерн, размещённая на таймлайне. */
export interface Clip {
  id: string;
  patternId: string;
  startTick: number;
  lengthTicks: number;
  muted: boolean;
}

/** Параметр, которым можно управлять автоматизацией. */
export type AutomationTarget =
  | 'volume'
  | 'pan'
  | 'reverb'
  | 'delay'
  | 'filter'
  | 'drive'
  | 'chorus';

/** Точка огибающей: тик композиции и значение параметра. */
export interface AutomationPoint {
  id: string;
  tick: number;
  value: number;
}

/** Огибающая одного параметра одного инструментального канала. */
export interface AutomationLane {
  id: string;
  kind: TrackKind;
  target: AutomationTarget;
  points: AutomationPoint[];
}

export interface Project {
  schemaVersion: typeof SCHEMA_VERSION;
  id: string;
  name: string;
  bpm: number;
  ppq: number;
  timeSignature: TimeSignature;
  /** Свинг 0…50 %. */
  swing: number;
  /** Тон всей прогрессии −12…+12 полутонов. */
  transpose: number;
  tracks: Track[];
  patterns: Pattern[];
  clips: Clip[];
  /** Огибающие громкости, панорамы, посылов и фильтра по каналам. */
  automation: AutomationLane[];
}

/** Настройки транспорта, не входящие в музыкальный проект. */
export interface TransportSettings {
  loop: boolean;
  countIn: boolean;
  /** Начало лууп-региона арранжера в тиках (необязательно). */
  loopStartTick?: number;
  /** Конец лууп-региона арранжера в тиках (необязательно). */
  loopEndTick?: number;
}

export const TRACK_DEFAULTS: Record<TrackKind, { name: string; color: string; volume: number }> = {
  guitar: { name: 'Гитара', color: '#ffb020', volume: 80 },
  bass: { name: 'Бас', color: '#3498db', volume: 80 },
  piano: { name: 'Пианино', color: '#2ecc71', volume: 70 },
  drums: { name: 'Ударные', color: '#e74c3c', volume: 90 },
};

export const DEFAULT_PROJECT_SETTINGS = {
  bpm: 90,
  ppq: PPQ,
  timeSignature: DEFAULT_TIME_SIGNATURE,
  swing: 0,
  transpose: 0,
} as const;
