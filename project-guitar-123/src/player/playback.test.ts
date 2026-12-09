import { describe, expect, it } from 'vitest';
import type { TimelineEvent } from '../core/model';
import { PPQ, TICKS_PER_STEP } from '../core/time';
import {
  buildTrackKindMap, eventToVoice, playheadStep, sortEvents,
} from './playback';

function event(patch: Partial<TimelineEvent> & Pick<TimelineEvent, 'data'>): TimelineEvent {
  return {
    id: 'e1',
    trackId: 'track-guitar',
    startTick: 0,
    durationTicks: TICKS_PER_STEP,
    velocity: 0.8,
    ...patch,
  };
}

const chordEvent = event({
  data: { type: 'chord', chord: 'Am', frets: [null, 0, 2, 2, 1, 0], strum: 'down' },
  velocity: 0.9,
});

describe('eventToVoice', () => {
  it('превращает аккорд на гитаре в страм', () => {
    expect(eventToVoice(chordEvent, 'guitar')).toEqual({
      type: 'strum',
      frets: [null, 0, 2, 2, 1, 0],
      direction: 'down',
      velocity: 0.9,
    });
  });

  it('не играет гитарный аккорд на других дорожках', () => {
    expect(eventToVoice(chordEvent, 'drums')).toBeNull();
    expect(eventToVoice(chordEvent, 'bass')).toBeNull();
  });

  it('различает приглушение и ноты разных инструментов', () => {
    const mute = event({ data: { type: 'mute' }, velocity: 0.75 });
    expect(eventToVoice(mute, 'guitar')).toEqual({ type: 'mute', velocity: 0.75 });

    const note = event({ data: { type: 'note', midi: 45 }, trackId: 'track-bass' });
    expect(eventToVoice(note, 'bass')).toEqual({
      type: 'note', instrument: 'bass', midi: 45, velocity: 0.8,
    });
    expect(eventToVoice(note, 'piano')).toMatchObject({ instrument: 'piano' });
    expect(eventToVoice(note, 'guitar')).toBeNull();
  });

  it('играет удар только на дорожке ударных', () => {
    const kick = event({ data: { type: 'drum', hit: 'kick' }, trackId: 'track-drums' });
    expect(eventToVoice(kick, 'drums')).toEqual({ type: 'drum', hit: 'kick', velocity: 0.8 });
    expect(eventToVoice(kick, 'bass')).toBeNull();
  });
});

describe('playheadStep', () => {
  it('во время отсчёта показывает первый шаг', () => {
    expect(playheadStep(0, 4 * PPQ, 8 * TICKS_PER_STEP, TICKS_PER_STEP)).toBe(0);
    expect(playheadStep(4 * PPQ - 1, 4 * PPQ, 8 * TICKS_PER_STEP, TICKS_PER_STEP)).toBe(0);
  });

  it('переводит тик в индекс шага', () => {
    const length = 8 * TICKS_PER_STEP;
    expect(playheadStep(0, 0, length, TICKS_PER_STEP)).toBe(0);
    expect(playheadStep(TICKS_PER_STEP, 0, length, TICKS_PER_STEP)).toBe(1);
    expect(playheadStep(7 * TICKS_PER_STEP + 10, 0, length, TICKS_PER_STEP)).toBe(7);
  });

  it('зацикливает и ограничивает индекс последним шагом', () => {
    const length = 8 * TICKS_PER_STEP;
    expect(playheadStep(length, 0, length, TICKS_PER_STEP)).toBe(0);
    expect(playheadStep(length + TICKS_PER_STEP, 0, length, TICKS_PER_STEP)).toBe(1);
    expect(playheadStep(length - 1, 0, length, TICKS_PER_STEP)).toBe(7);
  });

  it('не делит на ноль', () => {
    expect(playheadStep(100, 0, 0, 0)).toBe(0);
  });
});

describe('sortEvents', () => {
  it('сортирует копию по тикам, не мутируя вход', () => {
    const a = event({ id: 'a', startTick: 480, data: { type: 'mute' } });
    const b = event({ id: 'b', startTick: 0, data: { type: 'mute' } });
    const input = [a, b];

    expect(sortEvents(input).map(item => item.id)).toEqual(['b', 'a']);
    expect(input.map(item => item.id)).toEqual(['a', 'b']);
  });
});

describe('buildTrackKindMap', () => {
  it('строит карту id → инструмент', () => {
    expect(buildTrackKindMap([
      { id: 't1', kind: 'guitar' },
      { id: 't2', kind: 'drums' },
    ])).toEqual({ t1: 'guitar', t2: 'drums' });
  });
});
