import { describe, expect, it } from 'vitest';
import { compileArrangement, arrangementEndTick, clipRepeats } from './arrange';
import { createManualPattern, createProject } from './project';
import { createId } from './ids';
import { TICKS_PER_SIXTEENTH, ticksPerBar } from './time';
import type { Clip, TimelineEvent } from './model';

function makeProject() {
  const project = createProject();
  const pattern = createManualPattern('Риф', ticksPerBar());
  const piano = project.tracks.find(track => track.kind === 'piano')!;
  const event: TimelineEvent = {
    id: 'note-a',
    trackId: piano.id,
    startTick: 0,
    durationTicks: TICKS_PER_SIXTEENTH * 2,
    velocity: 0.8,
    data: { type: 'note', midi: 60 },
  };
  pattern.events = [event];
  project.patterns.push(pattern);
  return { project, pattern, piano };
}

function clip(patternId: string, startTick: number, lengthTicks: number): Clip {
  return { id: createId('clip'), patternId, startTick, lengthTicks, muted: false };
}

describe('arrange', () => {
  it('разворачивает клип и повторяет паттерн', () => {
    const { project, pattern } = makeProject();
    const bar = ticksPerBar(project.timeSignature);
    project.clips = [clip(pattern.id, bar, bar * 2)];

    const playback = compileArrangement(project);
    expect(playback.events).toHaveLength(2);
    expect(playback.events.map(event => event.startTick)).toEqual([bar, bar * 2]);
    expect(playback.lengthTicks).toBe(bar * 3);
  });

  it('обрезает ноты по границе клипа и игнорирует mute', () => {
    const { project, pattern } = makeProject();
    const bar = ticksPerBar(project.timeSignature);
    project.clips = [
      clip(pattern.id, 0, TICKS_PER_SIXTEENTH),
      { ...clip(pattern.id, bar, bar), muted: true },
    ];

    const playback = compileArrangement(project);
    expect(playback.events).toHaveLength(1);
    expect(playback.events[0].durationTicks).toBe(TICKS_PER_SIXTEENTH);
    expect(arrangementEndTick(project)).toBe(TICKS_PER_SIXTEENTH);
    expect(playback.lengthTicks).toBe(bar);
  });

  it('считает число повторов паттерна в клипе', () => {
    const { project, pattern } = makeProject();
    const bar = ticksPerBar(project.timeSignature);
    expect(clipRepeats(pattern, bar)).toBe(1);
    expect(clipRepeats(pattern, bar * 2 + 1)).toBe(3);
  });
});
