import { beforeEach, describe, expect, it } from 'vitest';
import { CHORDS } from '../data/chords';
import { TICKS_PER_STEP } from '../core/time';
import { getTrackByKind } from '../core/project';
import type { EventData } from '../core/model';
import { resetIdCounter } from '../core/ids';
import { defaultLegacyState, type PersistedStateV1 } from './persistence';
import { EMPTY_STEP } from '../data/sequencer';
import { migratePersistedState } from './migrate';

function stateWith(patch: (state: PersistedStateV1) => void): PersistedStateV1 {
  const state = defaultLegacyState();
  patch(state);
  return state;
}

describe('migratePersistedState', () => {
  beforeEach(() => {
    resetIdCounter();
  });

  it('создаёт проект с четырьмя дорожками и версией схемы 2', () => {
    const { project } = migratePersistedState(defaultLegacyState());

    expect(project.schemaVersion).toBe(2);
    expect(project.tracks).toHaveLength(4);
    expect(project.patterns).toHaveLength(2);
    expect(project.tracks.map(track => track.kind)).toEqual(['guitar', 'drums', 'bass', 'piano']);
    expect(project.patterns.map(pattern => pattern.source.type)).toEqual(['studio', 'sequencer']);
  });

  it('переносит темп и свинг', () => {
    const { project } = migratePersistedState(stateWith(state => {
      state.bpm = 128;
      state.swing = 25;
    }));

    expect(project.bpm).toBe(128);
    expect(project.swing).toBe(25);
  });

  it('выключает дорожки, которые были отключены в v1', () => {
    const { project } = migratePersistedState(stateWith(state => {
      state.guitarEnabled = false;
      state.bassEnabled = false;
    }));

    expect(getTrackByKind(project, 'guitar')?.muted).toBe(true);
    expect(getTrackByKind(project, 'bass')?.muted).toBe(true);
    expect(getTrackByKind(project, 'drums')?.muted).toBe(false);
  });

  it('собирает события гитары из прогрессии по шагам', () => {
    const { project, studioPatternId } = migratePersistedState(defaultLegacyState());
    const studio = project.patterns.find(pattern => pattern.id === studioPatternId)!;
    const guitar = getTrackByKind(project, 'guitar')!;
    const guitarEvents = studio.events.filter(event => event.trackId === guitar.id);

    // «Четвёрка+» = ['D', '-', 'M', 'U', 'M', 'U'] → 5 событий на аккорд.
    expect(guitarEvents).toHaveLength(20);
    expect(studio.lengthTicks).toBe(24 * TICKS_PER_STEP);

    expect(guitarEvents[0]).toMatchObject({ startTick: 0, data: { type: 'chord', strum: 'down' } });
    expect(guitarEvents[1]).toMatchObject({ startTick: 2 * TICKS_PER_STEP, data: { type: 'mute' } });
    expect(guitarEvents[2]).toMatchObject({
      startTick: 3 * TICKS_PER_STEP,
      data: { type: 'chord', strum: 'up' },
    });

    // Второй аккорд начинается через 6 шагов первой строки.
    expect(guitarEvents[5]).toMatchObject({ startTick: 6 * TICKS_PER_STEP });
    expect((guitarEvents[5].data as Extract<EventData, { type: 'chord' }>).chord).toBe('Am');
  });

  it('транспонирует аккорды и аппликатуры при переносе', () => {
    const { project, studioPatternId } = migratePersistedState(stateWith(state => {
      state.transpose = 2;
    }));
    const studio = project.patterns.find(pattern => pattern.id === studioPatternId)!;
    const firstChord = studio.events.find(event => event.data.type === 'chord')!.data;

    expect(firstChord.type).toBe('chord');
    if (firstChord.type !== 'chord') throw new Error('ожидался аккорд');
    expect(firstChord.chord).toBe('D');
    expect(firstChord.frets).toEqual(CHORDS['D']);
  });

  it('собирает ударные, бас и пианино из паттернов студии', () => {
    const { project, studioPatternId } = migratePersistedState(stateWith(state => {
      state.drumPattern = 'Поп';
      state.bassPattern = 'Восьмые';
      state.pianoPattern = 'Целые';
    }));
    const studio = project.patterns.find(pattern => pattern.id === studioPatternId)!;

    const drumEvents = studio.events.filter(event => event.data.type === 'drum');
    const bassEvents = studio.events.filter(
      event => event.trackId === getTrackByKind(project, 'bass')!.id
    );
    const pianoEvents = studio.events.filter(
      event => event.trackId === getTrackByKind(project, 'piano')!.id
    );

    expect(drumEvents.length).toBeGreaterThan(0);
    expect(bassEvents.length).toBe(12); // «Восьмые»: P на 4 из 8 шагов × 24 шага / 8
    expect(pianoEvents.length).toBe(6); // «Целые»: P на 2 из 8 шагов
    expect(bassEvents[0].data).toEqual({ type: 'note', midi: expect.any(Number) });
    // Длительности нот едут в событиях: бас — восьмая, пианино — две доли.
    expect(bassEvents[0].durationTicks).toBe(TICKS_PER_STEP);
    expect(pianoEvents[0].durationTicks).toBe(4 * TICKS_PER_STEP);
  });

  it('переносит сетку секвенсора в отдельный паттерн', () => {
    const { project, sequencerPatternId } = migratePersistedState(stateWith(state => {
      state.grid[0] = {
        ...EMPTY_STEP,
        chord: 'G',
        guitar: true, bass: true, piano: true,
        kick: true, snare: true, hihat: true, tom: true, clap: true, crash: true,
      };
      state.gridLength = 8;
    }));
    const sequencer = project.patterns.find(pattern => pattern.id === sequencerPatternId)!;

    expect(sequencer.lengthTicks).toBe(8 * TICKS_PER_STEP);
    expect(sequencer.events).toHaveLength(9); // 1 гитара + 6 ударных + бас + пианино

    const hits = sequencer.events
      .filter(event => event.data.type === 'drum')
      .map(event => (event.data as Extract<EventData, { type: 'drum' }>).hit);
    expect(new Set(hits)).toEqual(new Set(['kick', 'snare', 'hihat', 'tom', 'clap', 'crash']));
    expect(sequencer.events.every(event => event.startTick === 0)).toBe(true);
  });
});
