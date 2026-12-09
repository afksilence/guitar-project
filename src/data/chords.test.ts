import { describe, expect, it } from 'vitest';
import Note from '@tonaljs/note';
import {
  CHORDS, chordShape, clampTranspose, formatTranspose,
  getBassFreq, ROOT_FREQS, TUNING, transposeChord,
} from './chords';

describe('chords', () => {
  it('считает частоты открытых струн через tonal', () => {
    expect(TUNING[0]).toBeCloseTo(Note.freq('E2')!, 5);
    expect(TUNING[5]).toBeCloseTo(Note.freq('E4')!, 5);
  });

  it('извлекает корень аккорда, включая русскую нотацию', () => {
    expect(getBassFreq('Am7')).toBeCloseTo(ROOT_FREQS['A'], 5);
    expect(getBassFreq('H7')).toBeCloseTo(ROOT_FREQS['B'], 5);
    expect(getBassFreq('C#m')).toBeCloseTo(ROOT_FREQS['C#'], 5);
  });

  it('транспонирует название аккорда', () => {
    expect(transposeChord('C', 2)).toBe('D');
    expect(transposeChord('Bb', 1)).toBe('B');
    expect(transposeChord('H', 1)).toBe('C');
    expect(transposeChord('Am7', 2)).toBe('Bm7');
    expect(transposeChord('F#', 12)).toBe('F#');
    expect(transposeChord('C', 0)).toBe('C');
  });

  it('транспонирует аппликатуру через готовую форму или сдвиг ладов', () => {
    expect(chordShape('C', 2)).toEqual(CHORDS['D']);
    expect(chordShape('Am', 2)).toEqual(CHORDS['Bm']);
    expect(chordShape('C', 1)).toEqual([null, 4, 3, 1, 2, 1]);
    expect(chordShape('Am7', 1)).toEqual([null, 1, 3, 1, 2, 1]);
    expect(chordShape('C', 0)).toEqual(CHORDS['C']);
  });

  it('ограничивает тон и подписывает его', () => {
    expect(clampTranspose(20)).toBe(12);
    expect(clampTranspose(-20)).toBe(-12);
    expect(clampTranspose('x')).toBe(0);
    expect(formatTranspose(0)).toBe('0');
    expect(formatTranspose(2)).toBe('+2');
    expect(formatTranspose(-3)).toBe('-3');
  });

  it('все аккорды содержат шесть струн', () => {
    Object.values(CHORDS).forEach(frets => expect(frets).toHaveLength(6));
  });
});
