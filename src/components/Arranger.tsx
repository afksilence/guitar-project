import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Clip, Pattern } from '../core/model';
import { TICKS_PER_SIXTEENTH, ticksPerBar, type TimeSignature } from '../core/time';
import { clipRepeats } from '../core/arrange';
import type { InstrumentName } from '../audio/types';

export type ExportTarget = 'mix' | InstrumentName;

interface Props {
  patterns: Pattern[];
  clips: Clip[];
  timeSignature: TimeSignature;
  currentTick: number;
  isPlaying: boolean;
  exporting: boolean;
  onAddClip: (patternId: string) => void;
  onPatchClip: (
    clipId: string,
    patch: Partial<Pick<Clip, 'startTick' | 'lengthTicks' | 'muted' | 'patternId'>>
  ) => void;
  onRemoveClip: (clipId: string) => void;
  onExport: (target: ExportTarget) => void;
}

/** Цвета клипов по порядку дорожек-паттернов. */
const CLIP_COLORS = ['#ffb020', '#3498db', '#2ecc71', '#e74c3c', '#9b59b6', '#1abc9c'];

const LABEL_WIDTH = 146;
const PX_PER_BAR = 96;
const LANE_HEIGHT = 52;
const MIN_BARS = 8;

const SOURCE_LABELS: Record<Pattern['source']['type'], string> = {
  studio: 'Студия',
  sequencer: 'Секвенсор',
  manual: 'Ручной',
};

type DragMode = 'move' | 'resize';

interface DragState {
  clipId: string;
  mode: DragMode;
  startX: number;
  origStart: number;
  origLength: number;
  startTick: number;
  lengthTicks: number;
}

function snapTicks(ticks: number): number {
  return Math.round(ticks / TICKS_PER_SIXTEENTH) * TICKS_PER_SIXTEENTH;
}

function formatLength(ticks: number, barTicks: number): string {
  const bars = ticks / barTicks;
  if (Number.isInteger(bars)) return `${bars} т.`;
  return `${(ticks / TICKS_PER_SIXTEENTH).toFixed(0)} шаг.`;
}

/**
 * Арранжер: таймлайн клипов.
 *
 * Каждая строка — паттерн проекта. Клип ссылается на паттерн и может быть
 * длиннее него: тогда паттерн повторяется. Перетаскивание двигает клип
 * по сетке 1/16, правый край меняет длину. Всё это — правки `Project`.
 */
export function Arranger({
  patterns, clips, timeSignature, currentTick, isPlaying, exporting,
  onAddClip, onPatchClip, onRemoveClip, onExport,
}: Props) {
  const barTicks = ticksPerBar(timeSignature);
  const [selectedPatternId, setSelectedPatternId] = useState<string>(patterns[0]?.id ?? '');
  const [exportTarget, setExportTarget] = useState<ExportTarget>('mix');
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => { dragRef.current = drag; }, [drag]);

  // Держим выбранный паттерн валидным после удаления/импорта без setState в эффекте.
  const effectivePatternId = patterns.some(pattern => pattern.id === selectedPatternId)
    ? selectedPatternId
    : patterns[0]?.id ?? '';

  const colorOf = useMemo(() => {
    const map = new Map<string, string>();
    patterns.forEach((pattern, index) => {
      map.set(pattern.id, CLIP_COLORS[index % CLIP_COLORS.length]);
    });
    return map;
  }, [patterns]);

  const bars = useMemo(() => {
    const end = clips.reduce(
      (max, clip) => Math.max(max, clip.startTick + clip.lengthTicks),
      0
    );
    return Math.max(MIN_BARS, Math.ceil(end / barTicks) + 2);
  }, [clips, barTicks]);

  const timelineWidth = bars * PX_PER_BAR;
  const bodyHeight = 26 + patterns.length * LANE_HEIGHT;
  const playheadLeft = LABEL_WIDTH + (currentTick / barTicks) * PX_PER_BAR;

  // Перетаскивание и изменение длины: локальный предпросмотр, запись в проект
  // одним действием на pointerup (одна запись в истории).
  useEffect(() => {
    if (!drag) return;

    const onMove = (event: PointerEvent) => {
      const state = dragRef.current;
      if (!state) return;
      const deltaTicks = snapTicks(
        ((event.clientX - state.startX) / PX_PER_BAR) * barTicks
      );
      if (state.mode === 'move') {
        const startTick = Math.max(0, snapTicks(state.origStart + deltaTicks));
        setDrag({ ...state, startTick });
      } else {
        const lengthTicks = Math.max(
          TICKS_PER_SIXTEENTH,
          snapTicks(state.origLength + deltaTicks)
        );
        setDrag({ ...state, lengthTicks });
      }
    };

    const onUp = () => {
      const state = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!state) return;
      if (state.mode === 'move' && state.startTick !== state.origStart) {
        onPatchClip(state.clipId, { startTick: state.startTick });
      } else if (state.mode === 'resize' && state.lengthTicks !== state.origLength) {
        onPatchClip(state.clipId, { lengthTicks: state.lengthTicks });
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [drag?.clipId, barTicks, onPatchClip]); // eslint-disable-line react-hooks/exhaustive-deps

  const beginDrag = (event: ReactPointerEvent<HTMLElement>, clip: Clip, mode: DragMode) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const state: DragState = {
      clipId: clip.id,
      mode,
      startX: event.clientX,
      origStart: clip.startTick,
      origLength: clip.lengthTicks,
      startTick: clip.startTick,
      lengthTicks: clip.lengthTicks,
    };
    dragRef.current = state;
    setDrag(state);
  };

  return (
    <section className="arr">
      <div className="arr-head">
        <strong>Арранжер</strong>
        <span className="arr-hint">
          Клип повторяет свой паттерн. Тяните клип, чтобы двигать, и правый край — чтобы менять длину.
        </span>
      </div>

      <div className="arr-toolbar">
        <label className="arr-field">
          Паттерн
          <select
            value={effectivePatternId}
            onChange={event => setSelectedPatternId(event.target.value)}
          >
            {patterns.map(pattern => (
              <option key={pattern.id} value={pattern.id}>{pattern.name}</option>
            ))}
          </select>
        </label>
        <button
          className="arr-add"
          disabled={!effectivePatternId}
          onClick={() => effectivePatternId && onAddClip(effectivePatternId)}
        >
          + Клип
        </button>
        <span className="arr-info">
          {clips.length} клипов · {patternCountLabel(patterns.length)} · {bars} тактов
        </span>
      </div>

      <div className="arr-export">
        <span className="arr-export-label">Экспорт</span>
        <select
          value={exportTarget}
          onChange={event => setExportTarget(event.target.value as ExportTarget)}
        >
          <option value="mix">Микс — вся песня</option>
          <option value="guitar">Стем: гитара</option>
          <option value="drums">Стем: ударные</option>
          <option value="bass">Стем: бас</option>
          <option value="piano">Стем: пианино</option>
        </select>
        <button
          className="arr-add"
          disabled={exporting || clips.length === 0}
          onClick={() => onExport(exportTarget)}
        >
          {exporting ? '⏳ Рендер…' : '⬇ Скачать WAV'}
        </button>
        <span className="arr-export-hint">
          {clips.length > 0 ? 'рендерится весь арранжер' : 'добавьте клип, чтобы экспортировать'}
        </span>
      </div>

      <div className="arr-scroll">
        <div className="arr-body" style={{ width: LABEL_WIDTH + timelineWidth, minHeight: bodyHeight }}>
          <div className="arr-ruler-row">
            <div className="arr-corner">Паттерн</div>
            <div className="arr-ruler" style={{ width: timelineWidth }}>
              {Array.from({ length: bars }, (_, index) => (
                <span
                  key={index}
                  className="arr-bar-num"
                  style={{ left: index * PX_PER_BAR + 5 }}
                >
                  {index + 1}
                </span>
              ))}
            </div>
          </div>

          {patterns.map((pattern, patternIndex) => {
            const laneClips = clips.filter(clip => clip.patternId === pattern.id);
            const color = colorOf.get(pattern.id) ?? CLIP_COLORS[0];
            return (
              <div className="arr-lane-row" key={pattern.id} style={{ height: LANE_HEIGHT }}>
                <div className="arr-lane-label">
                  <span className="arr-lane-dot" style={{ background: color }} />
                  <span className="arr-lane-name" title={pattern.name}>{pattern.name}</span>
                  <span className="arr-lane-meta">{SOURCE_LABELS[pattern.source.type]}</span>
                </div>
                <div
                  className="arr-lane"
                  style={{
                    width: timelineWidth,
                    backgroundSize: `${PX_PER_BAR}px 100%, ${PX_PER_BAR / 4}px 100%`,
                  }}
                >
                  {laneClips.map(clip => {
                    const dragging = drag?.clipId === clip.id;
                    const startTick = dragging && drag.mode === 'move' ? drag.startTick : clip.startTick;
                    const lengthTicks = dragging && drag.mode === 'resize'
                      ? drag.lengthTicks
                      : clip.lengthTicks;
                    const repeats = clipRepeats(pattern, lengthTicks);
                    const width = Math.max(18, (lengthTicks / barTicks) * PX_PER_BAR);
                    return (
                      <div
                        key={clip.id}
                        className={
                          'arr-clip'
                          + (clip.muted ? ' muted' : '')
                          + (dragging ? ' dragging' : '')
                        }
                        style={{
                          left: (startTick / barTicks) * PX_PER_BAR,
                          width,
                          background: `linear-gradient(180deg, ${color}, ${color}b0)`,
                          zIndex: dragging ? 5 : patternIndex + 1,
                        }}
                        title={`${pattern.name} · ${formatLength(lengthTicks, barTicks)} · ×${repeats}`}
                        onPointerDown={event => beginDrag(event, clip, 'move')}
                      >
                        <span className="arr-clip-name">{pattern.name}</span>
                        <span className="arr-clip-repeat">×{repeats}</span>
                        <button
                          className={'arr-clip-mute' + (clip.muted ? ' on' : '')}
                          title={clip.muted ? 'Включить клип' : 'Заглушить клип'}
                          onPointerDown={event => event.stopPropagation()}
                          onClick={() => onPatchClip(clip.id, { muted: !clip.muted })}
                        >M</button>
                        <button
                          className="arr-clip-del"
                          title="Удалить клип"
                          onPointerDown={event => event.stopPropagation()}
                          onClick={() => onRemoveClip(clip.id)}
                        >×</button>
                        <div
                          className="arr-clip-resize"
                          title="Изменить длину"
                          onPointerDown={event => beginDrag(event, clip, 'resize')}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div
            className={'arr-playhead' + (isPlaying ? ' playing' : '')}
            style={{ left: playheadLeft, height: bodyHeight }}
          />
        </div>
      </div>
    </section>
  );
}

function patternCountLabel(count: number): string {
  return `${count} паттерн${count === 1 ? '' : count < 5 ? 'а' : 'ов'}`;
}
