import { CHORDS, clampTranspose } from '../data/chords';
import { BASS_PATTERNS } from '../data/bass';
import { DRUM_PATTERNS } from '../data/drums';
import { PIANO_PATTERNS } from '../data/piano';
import { STRUM_PATTERNS } from '../data/patterns';
import { createEmptyGrid, isGridLength, type GridStep } from '../data/sequencer';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from '../audio/types';
import {
  DEFAULT_SEQUENCER_SOURCE, DEFAULT_STUDIO_SOURCE,
} from '../core/project';
import type { Project, TransportSettings } from '../core/model';
import { migratePersistedState } from './migrate';
import { sanitizeAudio, sanitizeProject, syncAudioVolumes } from './sanitize';
import { createDefaultProject } from './projectFactory';
import { downloadBlob } from '../utils/download';
import { safeFilename } from '../utils/filename';

const STORAGE_KEY = 'guitar-player-state-v1';

export type { AudioSettings } from '../audio/types';

/** Формат v1: только для чтения старых сохранений и импорта. */
export interface PersistedStateV1 {
  version: 1;
  progression: string[];
  rowPatterns: string[];
  drumPattern: string;
  bassPattern: string;
  pianoPattern: string;
  grid: GridStep[];
  gridLength: number;
  bpm: number;
  loop: boolean;
  swing: number;
  countIn: boolean;
  transpose: number;
  guitarEnabled: boolean;
  drumsEnabled: boolean;
  bassEnabled: boolean;
  pianoEnabled: boolean;
  audio: AudioSettings;
}

export function defaultLegacyState(): PersistedStateV1 {
  return {
    version: 1,
    progression: [...DEFAULT_STUDIO_SOURCE.progression],
    rowPatterns: [...DEFAULT_STUDIO_SOURCE.rowPatterns],
    drumPattern: DEFAULT_STUDIO_SOURCE.drumPattern,
    bassPattern: DEFAULT_STUDIO_SOURCE.bassPattern,
    pianoPattern: DEFAULT_STUDIO_SOURCE.pianoPattern,
    grid: createEmptyGrid(32),
    gridLength: DEFAULT_SEQUENCER_SOURCE.gridLength,
    bpm: 90,
    loop: true,
    swing: 0,
    countIn: false,
    transpose: 0,
    guitarEnabled: true,
    drumsEnabled: true,
    bassEnabled: true,
    pianoEnabled: true,
    audio: {
      ...DEFAULT_AUDIO_SETTINGS,
      volumes: { ...DEFAULT_AUDIO_SETTINGS.volumes },
    },
  };
}

/** Настройки транспорта, не входящие в музыкальный проект. */
export type { TransportSettings } from '../core/model';

/** Формат v2 — актуальный. */
export interface PersistedState {
  version: 2;
  project: Project;
  audio: AudioSettings;
  transport: TransportSettings;
}

export function defaultState(): PersistedState {
  return {
    version: 2,
    project: createDefaultProject(),
    audio: {
      ...DEFAULT_AUDIO_SETTINGS,
      volumes: { ...DEFAULT_AUDIO_SETTINGS.volumes },
    },
    transport: { loop: true, countIn: false },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeLegacyState(raw: unknown): PersistedStateV1 {
  const base = defaultLegacyState();
  if (!isRecord(raw)) return base;
  const data = raw as Partial<PersistedStateV1>;

  const audio = sanitizeAudio(data.audio);

  const progression = Array.isArray(data.progression)
    ? data.progression.filter((chord): chord is string => typeof chord === 'string' && chord.length > 0)
    : [];
  const safeProgression = progression.length ? progression : base.progression;

  const rowPatterns = Array.isArray(data.rowPatterns)
    ? data.rowPatterns.filter((name): name is string => typeof name === 'string' && Boolean(STRUM_PATTERNS[name]))
    : [];

  const grid = Array.isArray(data.grid) && data.grid.length
    ? [...data.grid, ...createEmptyGrid(Math.max(0, 32 - data.grid.length))].slice(0, 32)
    : base.grid;

  return {
    ...base,
    version: 1,
    progression: safeProgression.map(chord => (CHORDS[chord] ? chord : 'C')),
    rowPatterns: safeProgression.map((_, index) => rowPatterns[index] ?? rowPatterns[0] ?? base.rowPatterns[0]),
    drumPattern: typeof data.drumPattern === 'string' && DRUM_PATTERNS[data.drumPattern]
      ? data.drumPattern : base.drumPattern,
    bassPattern: typeof data.bassPattern === 'string' && BASS_PATTERNS[data.bassPattern]
      ? data.bassPattern : base.bassPattern,
    pianoPattern: typeof data.pianoPattern === 'string' && PIANO_PATTERNS[data.pianoPattern]
      ? data.pianoPattern : base.pianoPattern,
    grid,
    gridLength: isGridLength(data.gridLength) ? data.gridLength : base.gridLength,
    bpm: typeof data.bpm === 'number' && Number.isFinite(data.bpm) ? data.bpm : base.bpm,
    loop: typeof data.loop === 'boolean' ? data.loop : base.loop,
    swing: typeof data.swing === 'number' && Number.isFinite(data.swing) ? data.swing : base.swing,
    countIn: typeof data.countIn === 'boolean' ? data.countIn : base.countIn,
    transpose: clampTranspose(data.transpose ?? base.transpose),
    guitarEnabled: typeof data.guitarEnabled === 'boolean' ? data.guitarEnabled : base.guitarEnabled,
    drumsEnabled: typeof data.drumsEnabled === 'boolean' ? data.drumsEnabled : base.drumsEnabled,
    bassEnabled: typeof data.bassEnabled === 'boolean' ? data.bassEnabled : base.bassEnabled,
    pianoEnabled: typeof data.pianoEnabled === 'boolean' ? data.pianoEnabled : base.pianoEnabled,
    audio,
  };
}

function fromLegacy(raw: unknown): PersistedState {
  const legacy = mergeLegacyState(raw);
  const { project } = migratePersistedState(legacy);
  return {
    version: 2,
    project,
    audio: legacy.audio,
    transport: { loop: legacy.loop, countIn: legacy.countIn },
  };
}

function isProjectShape(raw: unknown): boolean {
  return isRecord(raw) && isRecord(raw.project);
}

function sanitizePersisted(raw: Record<string, unknown>): PersistedState {
  const project = sanitizeProject(raw.project);
  const audio = syncAudioVolumes(project, sanitizeAudio(raw.audio));
  const transport = isRecord(raw.transport) ? raw.transport : {};
  const loopStartTick = typeof transport.loopStartTick === 'number'
    && Number.isFinite(transport.loopStartTick) && transport.loopStartTick >= 0
    ? Math.round(transport.loopStartTick)
    : undefined;
  const loopEndTick = typeof transport.loopEndTick === 'number'
    && Number.isFinite(transport.loopEndTick) && transport.loopEndTick > 0
    ? Math.round(transport.loopEndTick)
    : undefined;

  return {
    version: 2,
    project,
    audio,
    transport: {
      loop: typeof transport.loop === 'boolean' ? transport.loop : true,
      countIn: typeof transport.countIn === 'boolean' ? transport.countIn : false,
      ...(loopStartTick !== undefined ? { loopStartTick } : {}),
      ...(loopEndTick !== undefined ? { loopEndTick } : {}),
    },
  };
}

function readPersisted(raw: unknown): PersistedState {
  if (isProjectShape(raw)) {
    return sanitizePersisted(raw as Record<string, unknown>);
  }
  return fromLegacy(raw);
}

export function loadPersisted(): PersistedState {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return defaultState();
    return readPersisted(JSON.parse(text));
  } catch {
    return defaultState();
  }
}

export function savePersisted(state: PersistedState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    // Приватный режим или переполнение — сообщаем вызывающему коду.
    return false;
  }
}

export function serializeState(state: PersistedState): string {
  return JSON.stringify(state, null, 2);
}

export function deserializeState(text: string): PersistedState {
  return readPersisted(JSON.parse(text));
}

export function downloadState(state: PersistedState): void {
  const name = safeFilename(state.project.name, 'guitar-player', 40);
  const blob = new Blob([serializeState(state)], { type: 'application/json' });
  downloadBlob(blob, `${name}-${new Date().toISOString().slice(0, 10)}.json`);
}
