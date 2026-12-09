import { getBassFreq } from '../data/chords';
import type { DrumAction } from '../data/drums';
import { buildGridSteps, buildProgressionSteps, type StepInfo } from '../player/buildSteps';
import { createId } from '../core/ids';
import type {
  DrumHit, EventData, Pattern, Project, SequencerSource, StudioSource, TimelineEvent, TrackKind,
} from '../core/model';
import { getTrackByKind } from '../core/project';
import { freqToMidi } from '../core/music';
import { TICKS_PER_STEP } from '../core/time';

export interface CompiledPattern {
  events: TimelineEvent[];
  lengthTicks: number;
}

const DRUM_HITS: Record<Exclude<DrumAction, '-'>, DrumHit> = {
  K: 'kick',
  S: 'snare',
  H: 'hihat',
  T: 'tom',
  C: 'clap',
  R: 'crash',
};

function trackId(project: Project, kind: TrackKind): string | null {
  return getTrackByKind(project, kind)?.id ?? null;
}

function pushEvent(
  events: TimelineEvent[],
  id: string,
  startTick: number,
  durationTicks: number,
  velocity: number,
  data: EventData
): void {
  events.push({
    id: createId('event'),
    trackId: id,
    startTick,
    durationTicks,
    velocity,
    data,
  });
}

function collectDrumEvents(
  events: TimelineEvent[],
  drumTrackId: string | null,
  step: StepInfo,
  startTick: number
): void {
  if (!drumTrackId) return;
  const seen = new Set<DrumHit>();
  for (const action of step.drumActions) {
    if (action === '-') continue;
    const hit = DRUM_HITS[action];
    // Один и тот же барабан дважды за шаг не дублируем.
    if (seen.has(hit)) continue;
    seen.add(hit);
    pushEvent(events, drumTrackId, startTick, Math.round(TICKS_PER_STEP / 2), 1, { type: 'drum', hit });
  }
}

function pushNote(
  events: TimelineEvent[],
  id: string,
  startTick: number,
  midi: number,
  velocity = 1,
  durationTicks = TICKS_PER_STEP
): void {
  pushEvent(events, id, startTick, durationTicks, velocity, { type: 'note', midi });
}

/** Компилирует настройки «Студии» в события паттерна. */
export function compileStudioPattern(source: StudioSource, project: Project): CompiledPattern {
  const steps = buildProgressionSteps(
    source.progression,
    source.rowPatterns,
    source.drumPattern,
    source.bassPattern,
    source.pianoPattern,
    project.transpose
  );

  const events: TimelineEvent[] = [];
  const guitar = trackId(project, 'guitar');
  const drums = trackId(project, 'drums');
  const bass = trackId(project, 'bass');
  const piano = trackId(project, 'piano');

  steps.forEach((step, index) => {
    const startTick = index * TICKS_PER_STEP;

    if (guitar && (step.action === 'D' || step.action === 'U')) {
      pushEvent(events, guitar, startTick, TICKS_PER_STEP, step.action === 'D' ? 0.9 : 0.5, {
        type: 'chord',
        chord: step.chord,
        frets: step.frets,
        strum: step.action === 'D' ? 'down' : 'up',
      });
    } else if (guitar && step.action === 'M') {
      pushEvent(events, guitar, startTick, TICKS_PER_STEP, 0.75, {
        type: 'mute',
        chord: step.chord,
      });
    }

    collectDrumEvents(events, drums, step, startTick);

    if (bass && step.bassAction === 'P') {
      pushNote(events, bass, startTick, freqToMidi(getBassFreq(step.chord)));
    }

    if (piano && step.pianoAction === 'P') {
      // Как и раньше, пианино держит ноту две доли.
      pushNote(events, piano, startTick, freqToMidi(getBassFreq(step.chord) * 2), 1, 4 * TICKS_PER_STEP);
    }
  });

  return {
    events,
    lengthTicks: Math.max(TICKS_PER_STEP, steps.length * TICKS_PER_STEP),
  };
}

/** Компилирует пошаговую сетку в события паттерна. */
export function compileSequencerPattern(source: SequencerSource, project: Project): CompiledPattern {
  const grid = source.grid.slice(0, Math.max(1, source.gridLength));
  const steps = buildGridSteps(grid, project.transpose);

  const events: TimelineEvent[] = [];
  const guitar = trackId(project, 'guitar');
  const drums = trackId(project, 'drums');
  const bass = trackId(project, 'bass');
  const piano = trackId(project, 'piano');

  steps.forEach((step, index) => {
    const startTick = index * TICKS_PER_STEP;

    if (guitar && (step.action === 'D' || step.action === 'U')) {
      pushEvent(events, guitar, startTick, TICKS_PER_STEP, 0.9, {
        type: 'chord',
        chord: step.chord,
        frets: step.frets,
        strum: step.action === 'D' ? 'down' : 'up',
      });
    }

    collectDrumEvents(events, drums, step, startTick);

    if (bass && step.bassAction === 'P') {
      pushNote(events, bass, startTick, freqToMidi(getBassFreq(step.chord)));
    }

    if (piano && step.pianoAction === 'P') {
      pushNote(events, piano, startTick, freqToMidi(getBassFreq(step.chord) * 2), 1, 4 * TICKS_PER_STEP);
    }
  });

  return {
    events,
    lengthTicks: Math.max(TICKS_PER_STEP, grid.length * TICKS_PER_STEP),
  };
}

/** Пересобирает события одного паттерна по его источнику. */
export function compilePattern(project: Project, pattern: Pattern): Pattern {
  if (pattern.source.type === 'studio') {
    const compiled = compileStudioPattern(pattern.source, project);
    return { ...pattern, events: compiled.events, lengthTicks: compiled.lengthTicks };
  }
  if (pattern.source.type === 'sequencer') {
    const compiled = compileSequencerPattern(pattern.source, project);
    return { ...pattern, events: compiled.events, lengthTicks: compiled.lengthTicks };
  }
  return pattern;
}

/** Возвращает проект с согласованными событиями всех генераторных паттернов. */
export function compileProject(project: Project): Project {
  return {
    ...project,
    patterns: project.patterns.map(pattern => compilePattern(project, pattern)),
  };
}
