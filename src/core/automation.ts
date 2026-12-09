import type { AutomationLane, AutomationPoint, AutomationTarget } from './model';

export interface AutomationTargetInfo {
  id: AutomationTarget;
  label: string;
  short: string;
  min: number;
  max: number;
  /** Значение по умолчанию, когда автоматизация ещё не нарисована. */
  base: number;
  /** Как показывать число в интерфейсе. */
  format: (value: number) => string;
}

const panFormat = (value: number): string => {
  if (Math.abs(value) < 0.02) return 'C';
  return value < 0 ? `L${Math.round(-value * 100)}` : `R${Math.round(value * 100)}`;
};

export const AUTOMATION_TARGETS: AutomationTargetInfo[] = [
  { id: 'volume', label: 'Громкость', short: 'Vol', min: 0, max: 100, base: 80, format: v => `${Math.round(v)}` },
  { id: 'pan', label: 'Панорама', short: 'Pan', min: -1, max: 1, base: 0, format: panFormat },
  { id: 'reverb', label: 'Reverb-посыл', short: 'Rev', min: 0, max: 100, base: 0, format: v => `${Math.round(v)}%` },
  { id: 'delay', label: 'Delay-посыл', short: 'Dly', min: 0, max: 100, base: 0, format: v => `${Math.round(v)}%` },
  { id: 'filter', label: 'Фильтр канала', short: 'Flt', min: 0, max: 100, base: 100, format: v => `${Math.round(v)}%` },
  { id: 'drive', label: 'Drive (перегруз)', short: 'Drv', min: 0, max: 100, base: 0, format: v => `${Math.round(v)}%` },
  { id: 'chorus', label: 'Chorus', short: 'Chr', min: 0, max: 100, base: 0, format: v => `${Math.round(v)}%` },
];

export function automationTargetInfo(target: AutomationTarget): AutomationTargetInfo {
  return AUTOMATION_TARGETS.find(item => item.id === target) ?? AUTOMATION_TARGETS[0];
}

export function clampAutomationValue(target: AutomationTarget, value: number): number {
  const info = automationTargetInfo(target);
  if (!Number.isFinite(value)) return info.base;
  return Math.min(info.max, Math.max(info.min, value));
}

/** Сортировка точек по времени; одинаковые тики схлопываются в одну точку. */
export function normalizeAutomationPoints(
  target: AutomationTarget,
  points: AutomationPoint[]
): AutomationPoint[] {
  const byTick = new Map<number, AutomationPoint>();
  for (const point of points) {
    if (!Number.isFinite(point.tick)) continue;
    const tick = Math.max(0, Math.round(point.tick));
    byTick.set(tick, {
      id: point.id,
      tick,
      value: clampAutomationValue(target, point.value),
    });
  }
  return [...byTick.values()].sort((a, b) => a.tick - b.tick);
}

/**
 * Значение автоматизации в тике по линейной интерполяции.
 * До первой точки держим первое значение, после последней — последнее.
 * Пустая дорожка возвращает null: параметр остаётся ручным.
 */
export function sampleAutomation(
  target: AutomationTarget,
  points: AutomationPoint[],
  tick: number
): number | null {
  const sorted = normalizeAutomationPoints(target, points);
  if (sorted.length === 0) return null;
  if (tick <= sorted[0].tick) return sorted[0].value;
  const last = sorted[sorted.length - 1];
  if (tick >= last.tick) return last.value;

  for (let i = 1; i < sorted.length; i++) {
    const right = sorted[i];
    if (tick > right.tick) continue;
    const left = sorted[i - 1];
    const span = right.tick - left.tick;
    if (span <= 0) return right.value;
    const progress = (tick - left.tick) / span;
    return left.value + (right.value - left.value) * progress;
  }
  return last.value;
}

export function findAutomationLane(
  lanes: AutomationLane[],
  kind: AutomationLane['kind'],
  target: AutomationTarget
): AutomationLane | undefined {
  return lanes.find(lane => lane.kind === kind && lane.target === target);
}

/** Есть ли в проекте хоть одна нарисованная точка автоматизации. */
export function hasAutomation(lanes: AutomationLane[]): boolean {
  return lanes.some(lane => lane.points.length > 0);
}
