import { describe, expect, it } from 'vitest';
import {
  BASS_CONFIGS, BASS_SOUNDS, DRUM_KIT_CONFIGS, DRUM_KITS,
  PIANO_CONFIGS, PIANO_SOUNDS, SAMPLE_SETS, isSoundOption,
} from './sounds';

describe('звуковые пресеты', () => {
  it('у каждого варианта есть настройки синтезатора', () => {
    DRUM_KITS.forEach(option => expect(DRUM_KIT_CONFIGS[option.id]).toBeDefined());
    BASS_SOUNDS.forEach(option => expect(BASS_CONFIGS[option.id]).toBeDefined());
    PIANO_SOUNDS.forEach(option => expect(PIANO_CONFIGS[option.id]).toBeDefined());
  });

  it('предлагает оба набора сэмплов гитары', () => {
    expect(SAMPLE_SETS.map(option => option.id)).toEqual(['steel', 'nylon']);
  });

  it('отвергает неизвестные пресеты', () => {
    expect(isSoundOption(DRUM_KITS, 'lofi')).toBe(true);
    expect(isSoundOption(DRUM_KITS, 'unknown')).toBe(false);
    expect(isSoundOption(BASS_SOUNDS, 'analog')).toBe(true);
    expect(isSoundOption(PIANO_SOUNDS, 42)).toBe(false);
  });
});
