import { describe, expect, it } from 'vitest';
import { defaultState, deserializeState, serializeState } from './persistence';
import { selectSequencerSource, selectStudioSource } from './selectors';

describe('persistence', () => {
  it('сериализует и восстанавливает проект v2 без потерь', () => {
    const state = defaultState();
    const studioPattern = state.project.patterns.find(pattern => pattern.source.type === 'studio')!;
    if (studioPattern.source.type === 'studio') {
      studioPattern.source.progression = ['Am', 'F'];
      studioPattern.source.rowPatterns = ['Шестёрка', 'Галоп'];
    }
    state.project.bpm = 128;
    state.project.transpose = -3;
    state.transport.loop = false;
    state.audio.capo = 2;
    state.audio.drumKit = 'lofi';
    state.audio.bassSound = 'punch';
    state.audio.pianoSound = 'bright';
    state.audio.sampleSet = 'nylon';

    const restored = deserializeState(serializeState(state));

    expect(restored.version).toBe(2);
    expect(restored.project.bpm).toBe(128);
    expect(restored.project.transpose).toBe(-3);
    expect(restored.transport.loop).toBe(false);
    expect(restored.audio.capo).toBe(2);
    expect(restored.audio.drumKit).toBe('lofi');
    expect(restored.audio.bassSound).toBe('punch');
    expect(restored.audio.pianoSound).toBe('bright');
    expect(restored.audio.sampleSet).toBe('nylon');

    const studio = selectStudioSource(restored.project);
    expect(studio.progression).toEqual(['Am', 'F']);
    expect(studio.rowPatterns).toEqual(['Шестёрка', 'Галоп']);

    // События пересобраны по восстановленному источнику.
    const firstChord = restored.project.patterns
      .find(pattern => pattern.source.type === 'studio')!
      .events.find(event => event.data.type === 'chord');
    expect(firstChord?.data).toMatchObject({ type: 'chord', chord: 'F#m' });
  });

  it('мигрирует старое состояние v1 при импорте', () => {
    const restored = deserializeState(JSON.stringify({
      version: 1,
      bpm: 100,
      progression: ['D', 'A'],
      rowPatterns: ['Галоп'],
      transpose: 2,
      guitarEnabled: false,
      loop: false,
      countIn: true,
    }));

    expect(restored.version).toBe(2);
    expect(restored.project.bpm).toBe(100);
    expect(restored.project.transpose).toBe(2);
    expect(restored.transport).toEqual({ loop: false, countIn: true });

    const studio = selectStudioSource(restored.project);
    expect(studio.progression).toEqual(['D', 'A']);
    expect(studio.rowPatterns).toEqual(['Галоп', 'Галоп']);

    const guitar = restored.project.tracks.find(track => track.kind === 'guitar')!;
    expect(guitar.muted).toBe(true);
  });

  it('дополняет отсутствующие поля значениями по умолчанию', () => {
    const restored = deserializeState(JSON.stringify({ bpm: 100, progression: ['D'] }));

    expect(restored.project.bpm).toBe(100);
    expect(selectStudioSource(restored.project).progression).toEqual(['D']);
    expect(selectStudioSource(restored.project).rowPatterns).toHaveLength(1);
    expect(selectSequencerSource(restored.project).grid).toHaveLength(32);
    expect(restored.project.transpose).toBe(0);
    expect(restored.audio.volumes.guitar).toBe(80);
  });

  it('подменяет неизвестные пресеты значениями по умолчанию', () => {
    const restored = deserializeState(JSON.stringify({
      audio: { drumKit: 'bogus', bassSound: 'bogus', pianoSound: 'bogus' },
    }));
    expect(restored.audio.drumKit).toBe('classic');
    expect(restored.audio.bassSound).toBe('analog');
    expect(restored.audio.pianoSound).toBe('electric');
  });

  it('сохраняет настройки микшера и чинит их значения', () => {
    const restored = deserializeState(JSON.stringify({
      audio: {
        pans: { guitar: -0.5, drums: 5 },
        sends: { guitar: { reverb: 40, delay: 150 } },
        eq: { bass: { low: 6, mid: -20, high: 3 } },
        effects: { guitar: { drive: 150, chorus: 30, filter: -5 } },
        masterVolume: 72,
      },
    }));

    expect(restored.audio.pans.guitar).toBe(-0.5);
    expect(restored.audio.pans.drums).toBe(1);
    expect(restored.audio.pans.bass).toBe(0);
    expect(restored.audio.sends.guitar).toEqual({ reverb: 40, delay: 100 });
    expect(restored.audio.eq.bass).toEqual({ low: 6, mid: -12, high: 3 });
    expect(restored.audio.effects.guitar).toEqual({ drive: 100, chorus: 30, filter: 0 });
    expect(restored.audio.masterVolume).toBe(72);
  });

  it('сохраняет огибающие автоматизации и чинит точки', () => {
    const restored = deserializeState(JSON.stringify({
      project: {
        automation: [
          {
            id: 'a1',
            kind: 'guitar',
            target: 'volume',
            points: [
              { id: 'p2', tick: 240, value: 120 },
              { id: 'p1', tick: -10, value: 20 },
            ],
          },
        ],
      },
    }));

    expect(restored.project.automation).toHaveLength(1);
    expect(restored.project.automation[0].points.map(point => [point.tick, point.value]))
      .toEqual([[0, 20], [240, 100]]);
  });

  it('отбрасывает неизвестные параметры и дубли дорожек автоматизации', () => {
    const restored = deserializeState(JSON.stringify({
      project: {
        automation: [
          { id: 'a1', kind: 'guitar', target: 'pan', points: [] },
          { id: 'a2', kind: 'guitar', target: 'pan', points: [] },
          { id: 'a3', kind: 'drums', target: 'bogus', points: [] },
          { id: 'a4', kind: 'kazoo', target: 'volume', points: [] },
        ],
      },
    }));

    expect(restored.project.automation).toHaveLength(1);
    expect(restored.project.automation[0]).toMatchObject({ id: 'a1', kind: 'guitar', target: 'pan' });
  });

  it('принимает автоматизацию инсерт-эффектов Drive и Chorus', () => {
    const restored = deserializeState(JSON.stringify({
      project: {
        automation: [
          { id: 'd1', kind: 'guitar', target: 'drive', points: [{ id: 'p1', tick: 0, value: 140 }] },
          { id: 'c1', kind: 'piano', target: 'chorus', points: [{ id: 'p2', tick: 480, value: -20 }] },
        ],
      },
    }));

    expect(restored.project.automation).toHaveLength(2);
    expect(restored.project.automation[0].points[0].value).toBe(100);
    expect(restored.project.automation[1].points[0].value).toBe(0);
  });

  it('сохраняет клипы арранжера и отбрасывает битые ссылки', () => {
    const restored = deserializeState(JSON.stringify({
      project: {
        patterns: [
          { id: 'p1', name: 'Риф', lengthTicks: 480, source: { type: 'manual' }, events: [] },
        ],
        clips: [
          { id: 'c1', patternId: 'p1', startTick: 480, lengthTicks: 960, muted: true },
          { id: 'c2', patternId: 'nope', startTick: 0, lengthTicks: 480, muted: false },
        ],
      },
    }));

    expect(restored.project.clips).toHaveLength(1);
    expect(restored.project.clips[0]).toMatchObject({
      id: 'c1',
      patternId: 'p1',
      startTick: 480,
      lengthTicks: 960,
      muted: true,
    });
  });

  it('чинит повреждённый проект v2', () => {
    const restored = deserializeState(JSON.stringify({
      version: 2,
      project: {
        bpm: 9999,
        transpose: 99,
        tracks: [{ kind: 'guitar', volume: 500, muted: 'yes' }],
        patterns: [{ source: { type: 'studio', progression: ['НетТакого'] } }],
      },
      transport: { loop: 'yes' },
    }));

    expect(restored.project.bpm).toBe(300);
    expect(restored.project.transpose).toBe(12);
    expect(restored.project.tracks.find(track => track.kind === 'guitar')!.volume).toBe(100);
    expect(restored.project.tracks.find(track => track.kind === 'guitar')!.muted).toBe(false);
    expect(selectStudioSource(restored.project).progression).toEqual(['C']);
    expect(restored.transport.loop).toBe(true);
  });
});
