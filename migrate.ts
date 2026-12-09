import { clampTranspose } from '../data/chords';
import {
  TRACK_ORDER, createPattern, createProject, createTrack,
} from '../core/project';
import type { Project, SequencerSource, StudioSource } from '../core/model';
import { compileProject } from './compile';
import type { PersistedStateV1 } from './persistence';

export interface MigrationResult {
  project: Project;
  studioPatternId: string;
  sequencerPatternId: string;
}

const TRACK_ENABLED: Record<(typeof TRACK_ORDER)[number], keyof Pick<
  PersistedStateV1,
  'guitarEnabled' | 'drumsEnabled' | 'bassEnabled' | 'pianoEnabled'
>> = {
  guitar: 'guitarEnabled',
  drums: 'drumsEnabled',
  bass: 'bassEnabled',
  piano: 'pianoEnabled',
};

/**
 * Переносит состояние Guitar Player v1 в событийную модель проекта.
 * Ничего не мутирует во входных данных: результат полностью новый.
 */
export function migratePersistedState(state: PersistedStateV1): MigrationResult {
  const project = createProject('Guitar Player');

  project.bpm = state.bpm;
  project.swing = state.swing;
  project.transpose = clampTranspose(state.transpose);

  project.tracks = TRACK_ORDER.map(kind => createTrack(kind, {
    volume: state.audio.volumes[kind],
    muted: !state[TRACK_ENABLED[kind]],
  }));

  const studioSource: StudioSource = {
    type: 'studio',
    progression: [...state.progression],
    rowPatterns: [...state.rowPatterns],
    drumPattern: state.drumPattern,
    bassPattern: state.bassPattern,
    pianoPattern: state.pianoPattern,
  };

  const sequencerSource: SequencerSource = {
    type: 'sequencer',
    grid: state.grid.map(step => ({ ...step })),
    gridLength: state.gridLength,
  };

  const studio = createPattern('Студия', 0, studioSource);
  const sequencer = createPattern('Секвенсор', 0, sequencerSource);
  project.patterns = [studio, sequencer];

  return {
    project: compileProject(project),
    studioPatternId: studio.id,
    sequencerPatternId: sequencer.id,
  };
}
