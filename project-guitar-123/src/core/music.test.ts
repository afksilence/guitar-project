import { describe, expect, it } from 'vitest';
import { freqToMidi, midiToFreq, midiToNoteName } from './music';

describe('перевод нот', () => {
  it('переводит MIDI в частоту и обратно', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 5);
    expect(midiToFreq(81)).toBeCloseTo(880, 5);
    expect(freqToMidi(440)).toBe(69);
    expect(freqToMidi(880)).toBe(81);
  });

  it('не падает на некорректной частоте', () => {
    expect(freqToMidi(0)).toBe(69);
    expect(freqToMidi(Number.NaN)).toBe(69);
  });

  it('называет ноты с октавой', () => {
    expect(midiToNoteName(60)).toBe('C4');
    expect(midiToNoteName(69)).toBe('A4');
    expect(midiToNoteName(40)).toBe('E2');
  });
});
