import { describe, expect, it } from 'vitest';
import {
  PPQ,
  TICKS_PER_SIXTEENTH,
  TICKS_PER_STEP,
  barsToTicks,
  clampTick,
  formatPosition,
  quantizeTick,
  stepsToTicks,
  ticksPerBar,
  ticksToSteps,
} from './time';

describe('музыкальное время', () => {
  it('держит базовые константы сетки', () => {
    expect(PPQ).toBe(480);
    expect(TICKS_PER_STEP).toBe(240);
    expect(TICKS_PER_SIXTEENTH).toBe(120);
  });

  it('считает длину такта для разных размеров', () => {
    expect(ticksPerBar({ numerator: 4, denominator: 4 })).toBe(1920);
    expect(ticksPerBar({ numerator: 3, denominator: 4 })).toBe(1440);
    expect(ticksPerBar({ numerator: 6, denominator: 8 })).toBe(1440);
  });

  it('переводит такты и шаги в тики и обратно', () => {
    expect(barsToTicks(2)).toBe(3840);
    expect(stepsToTicks(8)).toBe(1920);
    expect(ticksToSteps(1920)).toBe(8);
  });

  it('квантует по сетке 1/16', () => {
    expect(quantizeTick(0)).toBe(0);
    expect(quantizeTick(59)).toBe(0);
    expect(quantizeTick(61)).toBe(120);
    expect(quantizeTick(200)).toBe(240);
    expect(quantizeTick(200, 240)).toBe(240);
  });

  it('ограничивает тик неотрицательными значениями', () => {
    expect(clampTick(-10)).toBe(0);
    expect(clampTick(12.6)).toBe(13);
    expect(clampTick(5000, 0, 1000)).toBe(1000);
  });

  it('форматирует позицию как такт.доля.шаг', () => {
    expect(formatPosition(0)).toBe('1.1.1');
    expect(formatPosition(PPQ)).toBe('1.2.1');
    expect(formatPosition(TICKS_PER_STEP)).toBe('1.1.2');
    expect(formatPosition(1920)).toBe('2.1.1');
    expect(formatPosition(1920 + 480)).toBe('2.2.1');
  });
});
