import { createId } from './ids';
import {
  DEFAULT_PROJECT_SETTINGS,
  SCHEMA_VERSION,
  TRACK_DEFAULTS,
  type Pattern,
  type PatternSource,
  type Project,
  type SequencerSource,
  type StudioSource,
  type Track,
  type TrackKind,
} from './model';
import { ticksPerBar } from './time';
import { createEmptyGrid } from '../data/sequencer';

export const TRACK_ORDER: TrackKind[] = ['guitar', 'drums', 'bass', 'piano'];

export const DEFAULT_STUDIO_SOURCE: StudioSource = {
  type: 'studio',
  progression: ['C', 'Am', 'F', 'G'],
  rowPatterns: ['Четвёрка+', 'Четвёрка+', 'Четвёрка+', 'Четвёрка+'],
  drumPattern: 'Нет',
  bassPattern: 'Нет',
  pianoPattern: 'Нет',
};

export const DEFAULT_SEQUENCER_SOURCE: SequencerSource = {
  type: 'sequencer',
  grid: createEmptyGrid(32),
  gridLength: 8,
};

export function createTrack(kind: TrackKind, overrides: Partial<Track> = {}): Track {
  const defaults = TRACK_DEFAULTS[kind];
  return {
    id: createId('track'),
    name: defaults.name,
    kind,
    volume: defaults.volume,
    pan: 0,
    muted: false,
    solo: false,
    color: defaults.color,
    ...overrides,
  };
}

export function createPattern(
  name: string,
  lengthTicks = ticksPerBar(),
  source: PatternSource = { type: 'manual' }
): Pattern {
  return {
    id: createId('pattern'),
    name,
    lengthTicks: Math.max(1, Math.round(lengthTicks)),
    source,
    events: [],
  };
}

/** Пустой проект с четырьмя дорожками и паттерном на такт. */
export function createProject(name = 'Новый проект'): Project {
  const { bpm, ppq, timeSignature, swing, transpose } = DEFAULT_PROJECT_SETTINGS;
  return {
    schemaVersion: SCHEMA_VERSION,
    id: createId('project'),
    name,
    bpm,
    ppq,
    timeSignature: { ...timeSignature },
    swing,
    transpose,
    tracks: TRACK_ORDER.map(kind => createTrack(kind)),
    patterns: [createPattern('Паттерн 1', ticksPerBar(timeSignature))],
    clips: [],
    automation: [],
  };
}

export function getTrackById(project: Project, trackId: string): Track | undefined {
  return project.tracks.find(track => track.id === trackId);
}

export function getTrackByKind(project: Project, kind: TrackKind): Track | undefined {
  return project.tracks.find(track => track.kind === kind);
}

export function getPatternById(project: Project, patternId: string): Pattern | undefined {
  return project.patterns.find(pattern => pattern.id === patternId);
}

export function getPatternBySourceType<T extends PatternSource['type']>(
  project: Project,
  type: T
): Pattern | undefined {
  return project.patterns.find(pattern => pattern.source.type === type);
}

/** Тик, на котором заканчивается самый поздний паттерн проекта. */
export function projectLengthTicks(project: Project): number {
  return project.patterns.reduce(
    (max, pattern) => Math.max(max, pattern.lengthTicks),
    0
  );
}

/** Пустой паттерн для ручного редактирования (piano roll). */
export function createManualPattern(
  name = 'Паттерн',
  lengthTicks = ticksPerBar() * 2
): Pattern {
  return createPattern(name, lengthTicks, { type: 'manual' });
}

/** Все паттерны, содержимое которых редактируется вручную. */
export function manualPatterns(project: Project): Pattern[] {
  return project.patterns.filter(pattern => pattern.source.type === 'manual');
}
