import { beforeEach, describe, expect, it } from 'vitest';
import { appReducer, type AppState } from './appState';
import { defaultState } from './persistence';
import {
  selectAudibleTracks, selectPlayback, selectSequencerSource, selectSteps, selectStudioSource,
  selectTrackEnabled,
} from './selectors';
import { EMPTY_STEP } from '../data/sequencer';
import { TICKS_PER_SIXTEENTH, TICKS_PER_STEP, ticksPerBar } from '../core/time';
import { resetIdCounter } from '../core/ids';
import { createManualPattern, createTrack } from '../core/project';
import type { TimelineEvent, Track } from '../core/model';

function defaultApp(): AppState {
  const persisted = defaultState();
  return { project: persisted.project, transport: persisted.transport };
}

function studioEvents(state: AppState) {
  return state.project.patterns.find(pattern => pattern.source.type === 'studio')!.events;
}

function firstChord(state: AppState) {
  return studioEvents(state).find(event => event.data.type === 'chord')!.data;
}

describe('appReducer', () => {
  beforeEach(() => {
    resetIdCounter();
  });

  it('меняет прогрессию и пересобирает события студии', () => {
    const state = appReducer(defaultApp(), {
      type: 'studio/patch',
      patch: { progression: ['D'], rowPatterns: ['Галоп'] },
    });

    expect(selectStudioSource(state.project).progression).toEqual(['D']);
    expect(firstChord(state)).toMatchObject({ type: 'chord', chord: 'D' });
    // «Галоп» — 4 шага.
    expect(studioEvents(state)).toHaveLength(3); // D, U и паузы не создают событий
    expect(state.project.patterns.find(pattern => pattern.source.type === 'studio')!.lengthTicks)
      .toBe(4 * TICKS_PER_STEP);
  });

  it('транспонирует весь проект и пересобирает ноты', () => {
    let state = appReducer(defaultApp(), {
      type: 'studio/patch',
      patch: { progression: ['C'], rowPatterns: ['Галоп'] },
    });
    state = appReducer(state, { type: 'project/patch', patch: { transpose: 2 } });

    expect(state.project.transpose).toBe(2);
    expect(firstChord(state)).toMatchObject({ type: 'chord', chord: 'D' });
  });

  it('ограничивает темп, свинг и тон допустимыми значениями', () => {
    let state = appReducer(defaultApp(), { type: 'project/patch', patch: { bpm: 9999 } });
    state = appReducer(state, { type: 'project/patch', patch: { swing: 90 } });
    state = appReducer(state, { type: 'project/patch', patch: { transpose: 99 } });

    expect(state.project.bpm).toBe(300);
    expect(state.project.swing).toBe(50);
    expect(state.project.transpose).toBe(12);
  });

  it('включает и выключает дорожку через mute', () => {
    let state = appReducer(defaultApp(), {
      type: 'track/muted', kind: 'bass', muted: true,
    });
    expect(selectTrackEnabled(state.project, 'bass')).toBe(false);
    expect(selectTrackEnabled(state.project, 'guitar')).toBe(true);

    state = appReducer(state, { type: 'track/muted', kind: 'bass', muted: false });
    expect(selectTrackEnabled(state.project, 'bass')).toBe(true);
  });

  it('меняет громкость дорожки', () => {
    const state = appReducer(defaultApp(), {
      type: 'track/volume', kind: 'drums', volume: 42,
    });
    expect(state.project.tracks.find(track => track.kind === 'drums')!.volume).toBe(42);
  });

  it('обновляет транспорт отдельно от проекта', () => {
    const state = appReducer(defaultApp(), {
      type: 'transport/patch', patch: { loop: false, countIn: true },
    });
    expect(state.transport).toEqual({ loop: false, countIn: true });
  });

  it('пересобирает секвенсор при изменении сетки', () => {
    const state = appReducer(defaultApp(), {
      type: 'sequencer/patch',
      patch: {
        grid: Array.from({ length: 8 }, (_, index) => ({
          ...EMPTY_STEP,
          guitar: index === 0,
          kick: index === 0,
        })),
      },
    });

    const sequencer = selectSequencerSource(state.project);
    expect(sequencer.grid).toHaveLength(8);
    const sequencerPattern = state.project.patterns.find(pattern => pattern.source.type === 'sequencer')!;
    expect(sequencerPattern.lengthTicks).toBe(8 * TICKS_PER_STEP);
    expect(sequencerPattern.events).toHaveLength(2);
  });

  it('подменяет проект при импорте (hydrate)', () => {
    const imported = defaultApp();
    imported.project.bpm = 140;
    imported.transport.loop = false;

    const state = appReducer(defaultApp(), { type: 'hydrate', state: imported });
    expect(state.project.bpm).toBe(140);
    expect(state.transport.loop).toBe(false);
  });

  it('добавляет, обновляет и удаляет ноты ручного паттерна', () => {
    const state = defaultApp();
    const manual = state.project.patterns.find(pattern => pattern.source.type === 'manual')!;
    const piano = state.project.tracks.find(track => track.kind === 'piano')!;
    const event: TimelineEvent = {
      id: 'note-1',
      trackId: piano.id,
      startTick: 0,
      durationTicks: TICKS_PER_SIXTEENTH * 2,
      velocity: 0.8,
      data: { type: 'note', midi: 60 },
    };

    let next = appReducer(state, { type: 'manual/note', patternId: manual.id, event });
    let saved = next.project.patterns.find(pattern => pattern.id === manual.id)!;
    expect(saved.events).toHaveLength(1);

    next = appReducer(next, {
      type: 'manual/note',
      patternId: manual.id,
      event: { ...event, data: { type: 'note', midi: 64 } },
    });
    saved = next.project.patterns.find(pattern => pattern.id === manual.id)!;
    expect(saved.events).toHaveLength(1);
    expect(saved.events[0].data).toEqual({ type: 'note', midi: 64 });

    next = appReducer(next, { type: 'manual/note/remove', patternId: manual.id, eventId: event.id });
    saved = next.project.patterns.find(pattern => pattern.id === manual.id)!;
    expect(saved.events).toHaveLength(0);
  });

  it('добавляет и удаляет ручной паттерн, ограничивая длину', () => {
    const state = defaultApp();
    const pattern = createManualPattern('Новый', 2 * ticksPerBar());
    let next = appReducer(state, { type: 'pattern/add', pattern });
    expect(next.project.patterns).toHaveLength(state.project.patterns.length + 1);

    next = appReducer(next, {
      type: 'pattern/patch',
      patternId: pattern.id,
      patch: { name: '  ', lengthTicks: 99999999 },
    });
    const patched = next.project.patterns.find(item => item.id === pattern.id)!;
    expect(patched.name).toBe('Новый');
    expect(patched.lengthTicks).toBe(64 * ticksPerBar());

    next = appReducer(next, { type: 'pattern/remove', patternId: pattern.id });
    expect(next.project.patterns.some(item => item.id === pattern.id)).toBe(false);
  });

  it('удаление дорожки чистит её ноты, добавление возвращает события студии', () => {
    const state = defaultApp();
    const guitar = state.project.tracks.find(track => track.kind === 'guitar')!;

    let next = appReducer(state, { type: 'track/remove', trackId: guitar.id });
    expect(next.project.tracks.some(track => track.id === guitar.id)).toBe(false);
    expect(studioEvents(next).some(event => event.trackId === guitar.id)).toBe(false);

    const fresh = createTrack('guitar');
    next = appReducer(next, { type: 'track/add', track: fresh });
    const chords = studioEvents(next).filter(event => event.trackId === fresh.id);
    expect(chords.length).toBeGreaterThan(0);
  });

  it('редактирует имя, mute, solo и громкость дорожки', () => {
    const state = defaultApp();
    const drums = state.project.tracks.find(track => track.kind === 'drums')!;
    const next = appReducer(state, {
      type: 'track/patch',
      trackId: drums.id,
      patch: { name: 'Бит', muted: true, solo: true, volume: 150 },
    });
    const patched = next.project.tracks.find(track => track.id === drums.id)! as Track;
    expect(patched.name).toBe('Бит');
    expect(patched.muted).toBe(true);
    expect(patched.solo).toBe(true);
    expect(patched.volume).toBe(100);
  });

  it('добавляет, двигает и удаляет клипы арранжера', () => {
    const state = defaultApp();
    const pattern = state.project.patterns.find(item => item.source.type === 'manual')!;
    const clip = {
      id: 'clip-test',
      patternId: pattern.id,
      startTick: TICKS_PER_SIXTEENTH,
      lengthTicks: 0,
      muted: false,
    };

    let next = appReducer(state, { type: 'clip/add', clip });
    const added = next.project.clips.find(item => item.id === 'clip-test')!;
    expect(added.startTick).toBe(TICKS_PER_SIXTEENTH);
    expect(added.lengthTicks).toBe(TICKS_PER_SIXTEENTH);

    next = appReducer(next, {
      type: 'clip/patch',
      clipId: 'clip-test',
      patch: { startTick: -50, lengthTicks: TICKS_PER_STEP * 4 },
    });
    const patched = next.project.clips.find(item => item.id === 'clip-test')!;
    expect(patched.startTick).toBe(0);
    expect(patched.lengthTicks).toBe(TICKS_PER_STEP * 4);

    next = appReducer(next, { type: 'clips/remove', clipIds: ['clip-test'] });
    expect(next.project.clips.some(item => item.id === 'clip-test')).toBe(false);
  });

  it('меняет mute, solo и панораму всех дорожек одного инструмента', () => {
    const state = defaultApp();
    let next = appReducer(state, { type: 'track/muted', kind: 'bass', muted: true });
    next = appReducer(next, { type: 'track/solo', kind: 'bass', solo: true });
    next = appReducer(next, { type: 'track/pan', kind: 'bass', pan: -0.4 });

    const basses = next.project.tracks.filter(track => track.kind === 'bass');
    expect(basses.length).toBeGreaterThan(0);
    expect(basses.every(track => track.muted)).toBe(true);
    expect(basses.every(track => track.solo)).toBe(true);
    expect(basses.every(track => track.pan === -0.4)).toBe(true);

    next = appReducer(next, { type: 'track/pan', kind: 'bass', pan: -5 });
    expect(next.project.tracks.find(track => track.kind === 'bass')!.pan).toBe(-1);
  });

  it('отменяет и повторяет правки проекта', () => {
    const state = defaultApp();
    const manual = state.project.patterns.find(pattern => pattern.source.type === 'manual')!;
    const piano = state.project.tracks.find(track => track.kind === 'piano')!;
    const event: TimelineEvent = {
      id: 'undo-note',
      trackId: piano.id,
      startTick: 0,
      durationTicks: TICKS_PER_SIXTEENTH,
      velocity: 0.8,
      data: { type: 'note', midi: 60 },
    };

    let next = appReducer(state, { type: 'manual/note', patternId: manual.id, event });
    expect(next.project.patterns.find(item => item.id === manual.id)!.events).toHaveLength(1);

    next = appReducer(next, { type: 'history/undo' });
    expect(next.project.patterns.find(item => item.id === manual.id)!.events).toHaveLength(0);

    next = appReducer(next, { type: 'history/redo' });
    expect(next.project.patterns.find(item => item.id === manual.id)!.events).toHaveLength(1);
  });

  it('новая правка после отмены сбрасывает историю повтора', () => {
    const state = defaultApp();
    const manual = state.project.patterns.find(pattern => pattern.source.type === 'manual')!;
    const piano = state.project.tracks.find(track => track.kind === 'piano')!;
    const event: TimelineEvent = {
      id: 'redo-reset',
      trackId: piano.id,
      startTick: 0,
      durationTicks: TICKS_PER_SIXTEENTH,
      velocity: 0.8,
      data: { type: 'note', midi: 60 },
    };

    let next = appReducer(state, { type: 'manual/note', patternId: manual.id, event });
    next = appReducer(next, { type: 'history/undo' });
    next = appReducer(next, { type: 'pattern/add', pattern: createManualPattern('После отмены') });
    const patternsCount = next.project.patterns.length;
    next = appReducer(next, { type: 'history/redo' });

    expect(next.project.patterns).toHaveLength(patternsCount);
    expect(next.project.patterns.find(item => item.id === manual.id)!.events).toHaveLength(0);
  });

  it('пакетно добавляет и удаляет ноты за один шаг истории', () => {
    const state = defaultApp();
    const manual = state.project.patterns.find(pattern => pattern.source.type === 'manual')!;
    const piano = state.project.tracks.find(track => track.kind === 'piano')!;
    const make = (id: string, midi: number): TimelineEvent => ({
      id,
      trackId: piano.id,
      startTick: 0,
      durationTicks: TICKS_PER_SIXTEENTH,
      velocity: 0.8,
      data: { type: 'note', midi },
    });

    let next = appReducer(state, {
      type: 'manual/notes',
      patternId: manual.id,
      events: [make('batch-a', 60), make('batch-b', 64)],
    });
    expect(next.project.patterns.find(item => item.id === manual.id)!.events).toHaveLength(2);

    next = appReducer(next, {
      type: 'manual/notes/remove',
      patternId: manual.id,
      eventIds: ['batch-a'],
    });
    expect(next.project.patterns.find(item => item.id === manual.id)!.events).toHaveLength(1);

    next = appReducer(next, { type: 'history/undo' });
    expect(next.project.patterns.find(item => item.id === manual.id)!.events).toHaveLength(2);
  });

  it('добавляет, заменяет и очищает огибающие автоматизации', () => {
    const state = defaultApp();
    let next = appReducer(state, {
      type: 'automation/set',
      kind: 'guitar',
      target: 'volume',
      points: [
        { id: 'a', tick: 480, value: 30 },
        { id: 'b', tick: 0, value: 90 },
      ],
    });

    const first = next.project.automation.find(lane => lane.kind === 'guitar' && lane.target === 'volume')!;
    expect(first.points.map(point => [point.tick, point.value])).toEqual([[0, 90], [480, 30]]);

    next = appReducer(next, {
      type: 'automation/set',
      kind: 'guitar',
      target: 'volume',
      points: [{ id: 'c', tick: 960, value: 55 }],
    });
    const replaced = next.project.automation.filter(lane => lane.kind === 'guitar' && lane.target === 'volume');
    expect(replaced).toHaveLength(1);
    expect(replaced[0].id).toBe(first.id);
    expect(replaced[0].points).toHaveLength(1);

    next = appReducer(next, { type: 'automation/clear', kind: 'guitar', target: 'volume' });
    expect(next.project.automation.find(lane => lane.kind === 'guitar' && lane.target === 'volume'))
      .toBeUndefined();

    next = appReducer(next, { type: 'history/undo' });
    expect(next.project.automation.filter(lane => lane.kind === 'guitar' && lane.target === 'volume'))
      .toHaveLength(1);
  });
});

describe('selectPlayback', () => {
  it('играет выбранный ручной паттерн и учитывает его длину', () => {
    const state = defaultApp();
    const manual = state.project.patterns.find(pattern => pattern.source.type === 'manual')!;
    const piano = state.project.tracks.find(track => track.kind === 'piano')!;
    const event: TimelineEvent = {
      id: 'note-2',
      trackId: piano.id,
      startTick: TICKS_PER_SIXTEENTH,
      durationTicks: TICKS_PER_SIXTEENTH,
      velocity: 0.7,
      data: { type: 'note', midi: 67 },
    };
    const next = appReducer(state, { type: 'manual/note', patternId: manual.id, event });

    const playback = selectPlayback(next.project, 'manual', manual.id);
    expect(playback.events).toHaveLength(1);
    expect(playback.lengthTicks).toBe(manual.lengthTicks);

    expect(selectPlayback(next.project, 'manual', 'unknown').events).toHaveLength(0);
  });

  it('в режиме арранжера разворачивает клипы таймлайна', () => {
    const state = defaultApp();
    const manual = state.project.patterns.find(pattern => pattern.source.type === 'manual')!;
    const piano = state.project.tracks.find(track => track.kind === 'piano')!;
    const event: TimelineEvent = {
      id: 'note-clip',
      trackId: piano.id,
      startTick: 0,
      durationTicks: TICKS_PER_SIXTEENTH,
      velocity: 0.7,
      data: { type: 'note', midi: 64 },
    };
    let next = appReducer(state, { type: 'manual/note', patternId: manual.id, event });
    next = appReducer(next, {
      type: 'clip/add',
      clip: {
        id: 'clip-a',
        patternId: manual.id,
        startTick: TICKS_PER_STEP,
        lengthTicks: TICKS_PER_STEP * 2,
        muted: false,
      },
    });

    const playback = selectPlayback(next.project, 'arrange');
    expect(playback.events).toHaveLength(1);
    expect(playback.events[0].startTick).toBe(TICKS_PER_STEP);
    expect(playback.lengthTicks).toBe(ticksPerBar());
  });

  it('solo заглушает остальные дорожки', () => {
    const state = defaultApp();
    const bass = state.project.tracks.find(track => track.kind === 'bass')!;
    const next = appReducer(state, {
      type: 'track/patch', trackId: bass.id, patch: { solo: true },
    });
    const audible = selectAudibleTracks(next.project);
    expect(audible[bass.id]).toBe(true);
    for (const track of next.project.tracks.filter(item => item.id !== bass.id)) {
      expect(audible[track.id]).toBe(false);
    }
  });
});

describe('selectSteps', () => {
  it('отдаёт разные шаги для студии и секвенсора', () => {
    const state = defaultApp();
    const studioSteps = selectSteps(state.project, 'studio');
    const sequencerSteps = selectSteps(state.project, 'sequencer');

    expect(studioSteps.length).toBeGreaterThan(0);
    expect(sequencerSteps).toHaveLength(8);
    expect(studioSteps[0].lineId).toBe(0);
  });
});
