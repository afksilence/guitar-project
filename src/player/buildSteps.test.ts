import { describe, expect, it } from 'vitest';
import { buildGridSteps, buildProgressionSteps } from './buildSteps';
import { EMPTY_STEP, type GridStep } from '../data/sequencer';
import { CHORDS } from '../data/chords';

describe('buildProgressionSteps', () => {
  it('использует отдельный бой для каждой строки', () => {
    const steps = buildProgressionSteps(
      ['C', 'Am'],
      ['Четвёрка+', 'Шестёрка'],
      'Нет', 'Нет', 'Нет'
    );

    expect(steps).toHaveLength(6 + 8);
    expect(steps.filter(s => s.lineId === 0)).toHaveLength(6);
    expect(steps.filter(s => s.lineId === 1)).toHaveLength(8);
    expect(steps[0].chord).toBe('C');
    expect(steps[6].chord).toBe('Am');
    expect(steps.filter(s => s.lineId === 1)[0].action).toBe('D');
  });

  it('подставляет паттерн по умолчанию, если строка ссылается на неизвестный бой', () => {
    const steps = buildProgressionSteps(['C'], ['Неизвестный']);
    expect(steps).toHaveLength(6);
    expect(steps[0].action).toBe('D');
  });

  it('поддерживает один общий паттерн в виде строки', () => {
    const steps = buildProgressionSteps(['C', 'G'], 'Галоп');
    expect(steps).toHaveLength(8);
  });

  it('транспонирует название и аппликатуру каждого шага', () => {
    const steps = buildProgressionSteps(
      ['C', 'Am'], ['Четвёрка+', 'Четвёрка+'], 'Нет', 'Нет', 'Нет', 2
    );
    expect(steps[0].chord).toBe('D');
    expect(steps[0].frets).toEqual(CHORDS['D']);
    expect(steps[6].chord).toBe('Bm');
    expect(steps[6].frets).toEqual(CHORDS['Bm']);
  });
});

describe('buildGridSteps', () => {
  it('собирает действия всех инструментов из ячейки', () => {
    const step: GridStep = {
      ...EMPTY_STEP,
      guitar: true, bass: true, piano: true,
      kick: true, snare: true, hihat: true,
      tom: true, clap: true, crash: true,
    };

    const [result] = buildGridSteps([step]);
    expect(result.action).toBe('D');
    expect(result.bassAction).toBe('P');
    expect(result.pianoAction).toBe('P');
    expect(result.drumActions).toEqual(['K', 'S', 'H', 'T', 'C', 'R']);
  });

  it('транспонирует аккорд ячейки', () => {
    const [result] = buildGridSteps([{ ...EMPTY_STEP, chord: 'C' }], -2);
    expect(result.chord).toBe('A#');
    expect(result.frets).toEqual(CHORDS['Bb']);
  });
});
