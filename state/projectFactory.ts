import { createEmptyGrid } from '../data/sequencer';
import type { Project } from '../core/model';
import {
  DEFAULT_SEQUENCER_SOURCE,
  DEFAULT_STUDIO_SOURCE,
  createManualPattern,
  createPattern,
  createProject,
} from '../core/project';
import { ticksPerBar } from '../core/time';
import { compileProject } from './compile';

/** Проект по умолчанию: «Студия», «Секвенсор» и пустой паттерн для piano roll. */
export function createDefaultProject(): Project {
  const project = createProject('Guitar Player');

  const studio = createPattern('Студия', 0, {
    ...DEFAULT_STUDIO_SOURCE,
    progression: [...DEFAULT_STUDIO_SOURCE.progression],
    rowPatterns: [...DEFAULT_STUDIO_SOURCE.rowPatterns],
  });
  const sequencer = createPattern('Секвенсор', 0, {
    ...DEFAULT_SEQUENCER_SOURCE,
    grid: createEmptyGrid(32),
  });
  const melody = createManualPattern('Мелодия', 2 * ticksPerBar(project.timeSignature));

  project.patterns = [studio, sequencer, melody];
  return compileProject(project);
}
