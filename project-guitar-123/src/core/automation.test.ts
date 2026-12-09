import { describe, expect, it } from 'vitest';
import {
  automationTargetInfo, clampAutomationValue, findAutomationLane, normalizeAutomationPoints,
  sampleAutomation,
} from './automation';
import type { AutomationLane, AutomationPoint } from './model';

function point(tick: number, value: number, id = `p${tick}`): AutomationPoint {
  return { id, tick, value };
}

describe('автоматизация', () => {
  it('ограничивает значения диапазоном параметра', () => {
    expect(clampAutomationValue('volume', -20)).toBe(0);
    expect(clampAutomationValue('volume', 120)).toBe(100);
    expect(clampAutomationValue('pan', -3)).toBe(-1);
    expect(clampAutomationValue('filter', 55)).toBe(55);
    expect(clampAutomationValue('pan', Number.NaN)).toBe(0);
  });

  it('сортирует точки и схлопывает одинаковые тики', () => {
    const normalized = normalizeAutomationPoints('volume', [
      point(480, 20, 'b'),
      point(0, 80, 'a'),
      point(480, 40, 'c'),
    ]);
    expect(normalized.map(p => [p.tick, p.value])).toEqual([[0, 80], [480, 40]]);
  });

  it('держит крайние значения и интерполирует между точками', () => {
    const points = [point(0, 0), point(960, 100)];
    expect(sampleAutomation('volume', points, -10)).toBe(0);
    expect(sampleAutomation('volume', points, 0)).toBe(0);
    expect(sampleAutomation('volume', points, 480)).toBe(50);
    expect(sampleAutomation('volume', points, 960)).toBe(100);
    expect(sampleAutomation('volume', points, 2000)).toBe(100);
  });

  it('возвращает null для пустой дорожки', () => {
    expect(sampleAutomation('pan', [], 0)).toBeNull();
  });

  it('поддерживает автоматизацию инсерт-эффектов Drive и Chorus', () => {
    expect(clampAutomationValue('drive', 140)).toBe(100);
    expect(clampAutomationValue('drive', -5)).toBe(0);
    expect(clampAutomationValue('chorus', 50)).toBe(50);
    expect(automationTargetInfo('drive').base).toBe(0);
    expect(automationTargetInfo('chorus').label).toBe('Chorus');
    expect(automationTargetInfo('drive').format(35)).toBe('35%');
  });

  it('находит дорожку по инструменту и параметру', () => {
    const lanes: AutomationLane[] = [
      { id: 'lane1', kind: 'guitar', target: 'volume', points: [] },
      { id: 'lane2', kind: 'bass', target: 'filter', points: [] },
    ];
    expect(findAutomationLane(lanes, 'bass', 'filter')?.id).toBe('lane2');
    expect(findAutomationLane(lanes, 'drums', 'volume')).toBeUndefined();
  });
});
