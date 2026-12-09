import { STRUM_PATTERNS, type StrumStep } from '../data/patterns';
import { DRUM_PATTERNS, type DrumAction } from '../data/drums';
import { BASS_PATTERNS, type BassAction } from '../data/bass';
import { PIANO_PATTERNS, type PianoAction } from '../data/piano';
import { chordShape, transposeChord } from '../data/chords';
import type { ChordShape } from '../data/types';
import type { GridStep } from '../data/sequencer';

export interface StepInfo {
  chord: string;
  frets: ChordShape;
  action: StrumStep;
  drumActions: DrumAction[]; 
  bassAction: BassAction;
  pianoAction: PianoAction;
  stepIdxInPattern: number;
  lineId: number;
}

// Для Студии (по паттернам)
export function buildProgressionSteps(
  progression: string[],
  patternNames: string[] | string,
  drumPatternName: string = 'Нет',
  bassPatternName: string = 'Нет',
  pianoPatternName: string = 'Нет',
  transpose = 0
): StepInfo[] {
  const fallbackPattern = 'Четвёрка+';
  const defaultPattern = (Array.isArray(patternNames) ? patternNames[0] : patternNames) ?? fallbackPattern;
  const drumPattern = DRUM_PATTERNS[drumPatternName] || DRUM_PATTERNS['Нет'];
  const bassPattern = BASS_PATTERNS[bassPatternName] || BASS_PATTERNS['Нет'];
  const pianoPattern = PIANO_PATTERNS[pianoPatternName] || PIANO_PATTERNS['Нет'];

  const result: StepInfo[] = [];
  let drumIdx = 0, bassIdx = 0, pianoIdx = 0;

  progression.forEach((chord, rowIdx) => {
    const name = Array.isArray(patternNames)
      ? patternNames[rowIdx] ?? defaultPattern
      : patternNames;
    const pattern = STRUM_PATTERNS[name] ?? STRUM_PATTERNS[defaultPattern] ?? STRUM_PATTERNS[fallbackPattern];
    if (!pattern) return;

    const soundingChord = transposeChord(chord, transpose);
    const frets = chordShape(chord, transpose);

    pattern.forEach((action, stepIdx) => {
      const d = drumPattern[drumIdx % drumPattern.length];
      result.push({ 
        chord: soundingChord,
        frets,
        action, 
        drumActions: d !== '-' ? [d] : [], 
        bassAction: bassPattern[bassIdx % bassPattern.length],
        pianoAction: pianoPattern[pianoIdx % pianoPattern.length],
        stepIdxInPattern: stepIdx, 
        lineId: rowIdx 
      });
      drumIdx++; bassIdx++; pianoIdx++;
    });
  });
  return result;
}

// Для Секвенсора (по сетке)
export function buildGridSteps(grid: GridStep[], transpose = 0): StepInfo[] {
  return grid.map((step, idx) => {
    const drums: DrumAction[] = [];
    if (step.kick) drums.push('K');
    if (step.snare) drums.push('S');
    if (step.hihat) drums.push('H');

    if (step.tom) drums.push('T');
    if (step.clap) drums.push('C');
    if (step.crash) drums.push('R');

    return {
      chord: transposeChord(step.chord, transpose),
      frets: chordShape(step.chord, transpose),
      action: step.guitar ? 'D' : '-',
      drumActions: drums,
      bassAction: step.bass ? 'P' : '-',
      pianoAction: step.piano ? 'P' : '-',
      stepIdxInPattern: idx,
      lineId: 0
    };
  });
}