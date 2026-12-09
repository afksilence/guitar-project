/** Перевод между музыкальными единицами. Чистые функции без побочных эффектов. */

const A4_MIDI = 69;
const A4_FREQ = 440;

export function midiToFreq(midi: number): number {
  return A4_FREQ * Math.pow(2, (midi - A4_MIDI) / 12);
}

export function freqToMidi(freq: number): number {
  if (!Number.isFinite(freq) || freq <= 0) return A4_MIDI;
  return Math.round(A4_MIDI + 12 * Math.log2(freq / A4_FREQ));
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Имя ноты с октавой по MIDI-номеру: 60 → «C4». */
export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[pitchClass]}${octave}`;
}
