import Note from '@tonaljs/note';
import type { ChordShape } from './types';

export const CHORDS: Record<string, ChordShape> = {
  'C':     [null, 3, 2, 0, 1, 0],
  'Cmaj7': [null, 3, 2, 0, 0, 0],
  'G':     [3, 2, 0, 0, 0, 3],
  'D':     [null, null, 0, 2, 3, 2],
  'A':     [null, 0, 2, 2, 2, 0],
  'E':     [0, 2, 2, 1, 0, 0],
  'F':     [1, 3, 3, 2, 1, 1],
  'Am':    [null, 0, 2, 2, 1, 0],
  'Em':    [0, 2, 2, 0, 0, 0],
  'Dm':    [null, null, 0, 2, 3, 1],
  'Bm':    [null, 2, 4, 4, 3, 2],
  'B7':    [null, 2, 1, 2, 0, 2],
  'C7':    [null, 3, 2, 3, 1, 0],
  'D7':    [null, null, 0, 2, 1, 2],
  'E7':    [0, 2, 0, 1, 0, 0],
  'A7':    [null, 0, 2, 0, 2, 0],
  'G7':    [3, 2, 0, 0, 0, 1],
  'Em7':   [0, 2, 0, 0, 0, 0],
  'Am7':   [null, 0, 2, 0, 1, 0],
  'Fmaj7': [null, null, 3, 2, 1, 0],

  'B':     [null, 2, 4, 4, 4, 2],       // Си-мажор (баррэ на 2-м ладу)
  'Bb':    [null, 1, 3, 3, 3, 1],       // Си-бемоль
  'Eb':    [null, 6, 5, 3, 4, 3],       // Ми-бемоль (упрощённая форма)
  'Gm':    [3, 5, 5, 3, 3, 3],           // Соль-минор (баррэ на 3-м ладу)
  'F#':    [2, 4, 4, 3, 2, 2],           // Фа-диез
  'G#m':   [4, 6, 6, 4, 4, 4],           // Соль-диез минор
  'C#m':   [null, 4, 6, 6, 5, 4],        // До-диез минор
  'H7':    [null, 2, 1, 2, 0, 2],        // То же, что B7 (русская нотация)
};

const freqOf = (noteName: string, fallback: number): number =>
  Note.freq(noteName) ?? fallback;

const ROOT_NAMES = [
  'C', 'C#', 'Db', 'D', 'D#', 'Eb',
  'E', 'F', 'F#', 'Gb', 'G', 'G#',
  'Ab', 'A', 'A#', 'Bb', 'B',
];

// Частоты корневых нот второй октавы считает @tonaljs/note.
export const ROOT_FREQS: Record<string, number> = Object.fromEntries(
  ROOT_NAMES.map(name => [name, freqOf(`${name}2`, 82.41)])
);
ROOT_FREQS['H'] = ROOT_FREQS['B']; // H — си в русской нотации

// Извлекает корень аккорда (например, "Am7" → "A") и его частоту.
export function getBassFreq(chordName: string): number {
  const match = chordName.match(/^([A-H][#b]?)/);
  if (!match) return 82.41;
  const root = match[1] === 'H' ? 'B' : match[1];
  return ROOT_FREQS[root] ?? 82.41;
}

// Открытые струны и их частоты: E2 A2 D3 G3 B3 E4
export const GUITAR_STRINGS = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'] as const;
export const TUNING = GUITAR_STRINGS.map(note => freqOf(note, 0));

const CHROMA = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const ENHARMONICS: Record<string, string> = {
  'C#': 'Db', 'Db': 'C#', 'D#': 'Eb', 'Eb': 'D#',
  'F#': 'Gb', 'Gb': 'F#', 'G#': 'Ab', 'Ab': 'G#',
  'A#': 'Bb', 'Bb': 'A#',
};

/** Возвращает название аккорда, звучащего с капо на N ладах. */
export function transposeChord(name: string, semitones: number): string {
  const shift = semitones % 12;
  if (!shift) return name;
  const match = name.match(/^([A-H][#b]?)(.*)$/);
  if (!match) return name;

  const root = match[1] === 'H' ? 'B' : match[1];
  const base = root[0];
  let index = CHROMA.indexOf(base);
  if (index === -1) return name;
  if (root.includes('b')) index = (index + 11) % 12;

  const next = CHROMA[(index + shift + 12) % 12];
  return `${next}${match[2]}`;
}

/** Ограничивает транспозицию диапазоном −12…+12 полутонов. */
export function clampTranspose(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return Math.max(-12, Math.min(12, Math.round(n)));
}

/**
 * Аппликатура аккорда после транспозиции.
 * Если переименованный аккорд уже есть в библиотеке — берём готовую аппликатуру.
 * Иначе сдвигаем лады исходной формы, перенося высокие лады на октаву ниже.
 */
export function chordShape(name: string, transpose = 0): ChordShape {
  const base = CHORDS[name] ?? CHORDS['C'];
  const shift = transpose % 12;
  if (!shift) return base;

  const sounding = transposeChord(name, shift);
  const parts = sounding.match(/^([A-H][#b]?)(.*)$/);
  const equivalent = parts
    ? `${ENHARMONICS[parts[1]] ?? parts[1]}${parts[2]}`
    : sounding;
  const known = CHORDS[sounding] ?? CHORDS[equivalent];
  if (known) return known;

  return base.map(fret => {
    if (fret === null) return null;
    let next = fret + shift;
    while (next > 12) next -= 12;
    while (next < 0) next += 12;
    return next;
  });
}

/** Подпись тона: 0, +2, −3. */
export function formatTranspose(value: number): string {
  const n = clampTranspose(value);
  return n === 0 ? '0' : n > 0 ? `+${n}` : `${n}`;
}

