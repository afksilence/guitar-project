/**
 * Музыкальное время проекта.
 *
 * Вся временная шкала хранится в тиках (целые числа), а не в секундах:
 * тики не зависят от темпа, поэтому их можно сохранять в проект и менять BPM
 * без пересчёта нот. 1 четверть = PPQ тиков.
 */

export interface TimeSignature {
  numerator: number;
  denominator: number;
}

/** Тиков на четверть (pulses per quarter). Классическое значение для DAW. */
export const PPQ = 480;

/** Шагов секвенсора в одной четверти: шаг сетки — восьмая. */
export const STEPS_PER_BEAT = 2;

/** Тиков в одном шаге сетки (восьмая). */
export const TICKS_PER_STEP = PPQ / STEPS_PER_BEAT;

/** Тиков в 1/16 — внутренний клок планировщика и сетка квантования. */
export const TICKS_PER_SIXTEENTH = PPQ / 4;

export const DEFAULT_TIME_SIGNATURE: TimeSignature = { numerator: 4, denominator: 4 };

/** Длина такта в тиках: числитель × (4/знаменатель) четвертей. */
export function ticksPerBar(timeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE): number {
  return Math.round((timeSignature.numerator * 4 * PPQ) / timeSignature.denominator);
}

export function barsToTicks(bars: number, timeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE): number {
  return Math.round(bars * ticksPerBar(timeSignature));
}

export function ticksToBars(ticks: number, timeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE): number {
  return ticks / ticksPerBar(timeSignature);
}

export function beatsToTicks(beats: number): number {
  return Math.round(beats * PPQ);
}

export function ticksToBeats(ticks: number): number {
  return ticks / PPQ;
}

export function stepsToTicks(steps: number): number {
  return Math.round(steps * TICKS_PER_STEP);
}

export function ticksToSteps(ticks: number): number {
  return ticks / TICKS_PER_STEP;
}

/** Округляет тик до ближайшей границы сетки (по умолчанию 1/16). */
export function quantizeTick(tick: number, gridTicks: number = TICKS_PER_SIXTEENTH): number {
  if (gridTicks <= 0) return Math.round(tick);
  return Math.round(tick / gridTicks) * gridTicks;
}

export function clampTick(tick: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  return Math.min(max, Math.max(min, Math.round(tick)));
}

/** Позиция «такт.доля.шаг» (все значения 1-based) для интерфейса. */
export function formatPosition(
  tick: number,
  timeSignature: TimeSignature = DEFAULT_TIME_SIGNATURE
): string {
  const safeTick = Math.max(0, Math.round(tick));
  const barTicks = ticksPerBar(timeSignature);
  const bar = Math.floor(safeTick / barTicks) + 1;
  const inBar = safeTick % barTicks;
  const beat = Math.floor(inBar / PPQ) + 1;
  const step = Math.floor((inBar % PPQ) / TICKS_PER_STEP) + 1;
  return `${bar}.${beat}.${step}`;
}
