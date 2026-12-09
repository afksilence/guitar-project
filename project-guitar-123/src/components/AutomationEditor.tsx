import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CSSProperties, PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent,
} from 'react';
import type {
  AutomationLane, AutomationPoint, AutomationTarget, TrackKind,
} from '../core/model';
import { TRACK_DEFAULTS } from '../core/model';
import {
  AUTOMATION_TARGETS, automationTargetInfo, clampAutomationValue, findAutomationLane,
  normalizeAutomationPoints, sampleAutomation,
} from '../core/automation';
import { TICKS_PER_SIXTEENTH, ticksPerBar, type TimeSignature } from '../core/time';
import { createId } from '../core/ids';

interface Props {
  automation: AutomationLane[];
  spanTicks: number;
  currentTick: number;
  isPlaying: boolean;
  timeSignature: TimeSignature;
  onSetPoints: (kind: TrackKind, target: AutomationTarget, points: AutomationPoint[]) => void;
  onClear: (kind: TrackKind, target: AutomationTarget) => void;
}

const KINDS: TrackKind[] = ['guitar', 'drums', 'bass', 'piano'];
const HIT_RADIUS = 9;
const LANE_HEIGHT = 132;

interface Size {
  width: number;
  height: number;
}

/** Ближайшая к курсору точка, если она в пределах радиуса захвата. */
function pointAt(
  points: AutomationPoint[],
  x: number,
  y: number,
  size: Size,
  spanTicks: number,
  target: AutomationTarget
): AutomationPoint | null {
  const info = automationTargetInfo(target);
  let best: AutomationPoint | null = null;
  let bestDistance = HIT_RADIUS;
  for (const point of points) {
    const px = (point.tick / spanTicks) * size.width;
    const py = (1 - (point.value - info.min) / (info.max - info.min)) * size.height;
    const distance = Math.hypot(px - x, py - y);
    if (distance <= bestDistance) {
      best = point;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Редактор огибающих: клик добавляет точку, перетаскивание меняет её,
 * правый клик удаляет. История проекта получает одну запись за жест.
 */
export function AutomationEditor({
  automation, spanTicks, currentTick, isPlaying, timeSignature, onSetPoints, onClear,
}: Props) {
  const [kind, setKind] = useState<TrackKind>('guitar');
  const [target, setTarget] = useState<AutomationTarget>('volume');
  const [draft, setDraft] = useState<AutomationPoint[] | null>(null);
  const [size, setSize] = useState<Size>({ width: 720, height: LANE_HEIGHT });

  const laneRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: string; pointerId: number } | null>(null);
  const draftRef = useRef<AutomationPoint[] | null>(null);

  const span = Math.max(1, Math.round(spanTicks));
  const info = automationTargetInfo(target);
  const color = TRACK_DEFAULTS[kind].color;
  const stored = findAutomationLane(automation, kind, target)?.points ?? [];
  const points = draft ?? stored;

  useEffect(() => {
    const node = laneRef.current;
    if (!node) return;
    const update = () => {
      setSize({ width: node.clientWidth, height: node.clientHeight });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const updateDraft = (next: AutomationPoint[] | null) => {
    draftRef.current = next;
    setDraft(next);
  };

  // Смена параметра или канала не должна сохранять чужой черновик.
  const resetDraft = () => {
    updateDraft(null);
    dragRef.current = null;
  };

  const toX = (tick: number) => (Math.min(span, Math.max(0, tick)) / span) * size.width;
  const toY = (value: number) =>
    (1 - (value - info.min) / (info.max - info.min)) * size.height;
  const tickFromX = (x: number) => {
    const raw = (Math.min(size.width, Math.max(0, x)) / Math.max(1, size.width)) * span;
    return Math.min(span, Math.max(0, Math.round(raw / TICKS_PER_SIXTEENTH) * TICKS_PER_SIXTEENTH));
  };
  const valueFromY = (y: number) => {
    const ratio = 1 - Math.min(size.height, Math.max(0, y)) / Math.max(1, size.height);
    return clampAutomationValue(target, info.min + ratio * (info.max - info.min));
  };

  const commit = (next: AutomationPoint[]) => {
    const normalized = normalizeAutomationPoints(target, next);
    updateDraft(null);
    onSetPoints(kind, target, normalized);
  };

  const localPoint = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = laneRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: Math.min(rect.width, Math.max(0, event.clientX - rect.left)),
      y: Math.min(rect.height, Math.max(0, event.clientY - rect.top)),
    };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const pos = localPoint(event);
    if (!pos) return;
    event.preventDefault();

    const hit = pointAt(points, pos.x, pos.y, size, span, target);
    const active = hit ?? {
      id: createId('auto'),
      tick: tickFromX(pos.x),
      value: valueFromY(pos.y),
    };
    const next = normalizeAutomationPoints(target, hit ? points : [...points, active]);
    updateDraft(next);
    dragRef.current = { id: active.id, pointerId: event.pointerId };
    try {
      laneRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Синтетическое событие (тесты, автоматизация) не имеет активного указателя.
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const pos = localPoint(event);
    if (!pos) return;

    const tick = tickFromX(pos.x);
    const value = valueFromY(pos.y);
    const base = draftRef.current ?? points;
    const next = base.map(point =>
      point.id === drag.id ? { ...point, tick, value } : point
    );
    updateDraft(normalizeAutomationPoints(target, next));
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      if (laneRef.current?.hasPointerCapture(event.pointerId)) {
        laneRef.current.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Указатель уже мог быть отпущен браузером.
    }
    const latest = draftRef.current;
    if (latest) commit(latest);
    else updateDraft(null);
  };

  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = laneRef.current?.getBoundingClientRect();
    if (!rect) return;
    const hit = pointAt(
      points,
      event.clientX - rect.left,
      event.clientY - rect.top,
      size,
      span,
      target
    );
    if (!hit) return;
    commit(points.filter(point => point.id !== hit.id));
  };

  const currentValue = points.length > 0
    ? sampleAutomation(target, points, currentTick)
    : null;

  const bars = useMemo(() => {
    const barTicks = ticksPerBar(timeSignature);
    const ticks: number[] = [];
    for (let tick = 0; tick <= span; tick += barTicks) ticks.push(tick);
    return ticks;
  }, [span, timeSignature]);

  // Полилиния учитывает «полки» до первой и после последней точки.
  const line = useMemo(() => {
    if (points.length === 0) return '';
    const sorted = normalizeAutomationPoints(target, points);
    const range = Math.max(0.0001, info.max - info.min);
    const px = (tick: number) => (Math.min(span, Math.max(0, tick)) / span) * size.width;
    const py = (value: number) => (1 - (value - info.min) / range) * size.height;
    const vertices: Array<[number, number]> = [];
    if (sorted[0].tick > 0) vertices.push([0, py(sorted[0].value)]);
    for (const point of sorted) vertices.push([px(point.tick), py(point.value)]);
    if (sorted[sorted.length - 1].tick < span) {
      vertices.push([size.width, py(sorted[sorted.length - 1].value)]);
    }
    return vertices.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  }, [points, target, span, size.width, size.height, info.min, info.max]);

  const playheadLeft = `${(Math.min(span, Math.max(0, currentTick)) / span) * 100}%`;

  return (
    <section className="auto-panel">
      <div className="auto-head">
        <div>
          <h3>Автоматизация</h3>
          <p className="auto-hint">
            Клик — добавить точку, перетаскивание — изменить, правый клик — удалить.
          </p>
        </div>
        <div className="auto-controls">
          <label>
            <span>Канал</span>
            <select
              value={kind}
              onChange={(e) => {
                resetDraft();
                setKind(e.target.value as TrackKind);
              }}
            >
              {KINDS.map(item => (
                <option key={item} value={item}>{TRACK_DEFAULTS[item].name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Параметр</span>
            <select
              value={target}
              onChange={(e) => {
                resetDraft();
                setTarget(e.target.value as AutomationTarget);
              }}
            >
              {AUTOMATION_TARGETS.map(item => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
          </label>
          <div className="auto-readout">
            <span>Сейчас</span>
            <b>{currentValue === null ? '—' : info.format(currentValue)}</b>
          </div>
          <button
            type="button"
            className="auto-clear"
            disabled={stored.length === 0}
            onClick={() => {
              updateDraft(null);
              onClear(kind, target);
            }}
          >
            Очистить
          </button>
        </div>
      </div>

      <div
        className="auto-lane"
        ref={laneRef}
        style={{ height: LANE_HEIGHT, '--auto-color': color } as CSSProperties}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={() => { dragRef.current = null; updateDraft(null); }}
        onContextMenu={handleContextMenu}
      >
        <svg className="auto-svg" width={size.width} height={size.height}>
          {bars.map(tick => (
            <line
              key={tick}
              x1={toX(tick)}
              x2={toX(tick)}
              y1={0}
              y2={size.height}
              className="auto-grid"
            />
          ))}
          <line
            x1={0}
            x2={size.width}
            y1={toY(info.base)}
            y2={toY(info.base)}
            className="auto-base"
          />
          {line && (
            <polyline points={line} className="auto-curve" />
          )}
          {points.map(point => (
            <circle
              key={point.id}
              cx={toX(point.tick)}
              cy={toY(point.value)}
              r={4.5}
              className="auto-point"
            />
          ))}
        </svg>
        {isPlaying && <div className="auto-playhead" style={{ left: playheadLeft }} />}
      </div>
      <div className="auto-foot">
        <span>{points.length} {points.length === 1 ? 'точка' : 'точек'}</span>
        <span>шкала: {Math.round(span / ticksPerBar(timeSignature))} такт(ов)</span>
      </div>
    </section>
  );
}
