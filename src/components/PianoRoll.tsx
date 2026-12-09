import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { DrumHit, Pattern, TimelineEvent, Track } from '../core/model';
import type { TimeSignature } from '../core/time';
import { TICKS_PER_SIXTEENTH, ticksPerBar } from '../core/time';
import { createId } from '../core/ids';
import { midiToNoteName } from '../core/music';

interface Props {
  pattern: Pattern;
  track: Track | undefined;
  tracks: Track[];
  timeSignature: TimeSignature;
  currentTick: number;
  isPlaying: boolean;
  onSelectTrack: (id: string) => void;
  onUpsert: (event: TimelineEvent) => void;
  onUpsertMany: (events: TimelineEvent[]) => void;
  onRemoveMany: (eventIds: string[]) => void;
  onPatchPattern: (patch: { name?: string; lengthTicks?: number }) => void;
}

const CELL_W = 26;
const ROW_H = 18;
const KEY_W = 48;

const RANGES = {
  bass: { low: 28, high: 52 },
  piano: { low: 48, high: 72 },
} as const;

/** Порядок дорожек ударных сверху вниз. */
const DRUM_LANES: Array<{ hit: DrumHit; label: string }> = [
  { hit: 'crash', label: 'Тарелка' },
  { hit: 'clap', label: 'Клэп' },
  { hit: 'tom', label: 'Том' },
  { hit: 'hihat', label: 'Хэт' },
  { hit: 'snare', label: 'Малый' },
  { hit: 'kick', label: 'Бочка' },
];

type EditableKind = 'bass' | 'piano' | 'drums';
type LaneMode = 'pitched' | 'drums';

type NoteView = { event: TimelineEvent; row: number };

type DragItem = { id: string; startTick: number; durationTicks: number; row: number };

type Drag = {
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  items: DragItem[];
};

type Preview = DragItem;

type Clipboard = { events: TimelineEvent[]; anchor: number };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isEditableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || element.isContentEditable;
}

function isEditableKind(kind: Track['kind'] | undefined): kind is EditableKind {
  return kind === 'bass' || kind === 'piano' || kind === 'drums';
}

function drumLabel(hit: DrumHit): string {
  return DRUM_LANES.find(lane => lane.hit === hit)?.label ?? 'Удар';
}

/** Piano roll: ноты, ударные, выделение, копирование и изменение velocity. */
export function PianoRoll({
  pattern, track, tracks, timeSignature, currentTick, isPlaying,
  onSelectTrack, onUpsert, onUpsertMany, onRemoveMany, onPatchPattern,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [defaultLength, setDefaultLength] = useState(2);
  const [previews, setPreviews] = useState<Preview[]>([]);
  const dragRef = useRef<Drag | null>(null);
  const previewsRef = useRef<Preview[]>([]);
  const clipboardRef = useRef<Clipboard | null>(null);

  const barTicks = ticksPerBar(timeSignature);
  const editableTracks = tracks.filter(
    (item): item is Track & { kind: EditableKind } => isEditableKind(item.kind)
  );

  const kind: EditableKind | null = track && isEditableKind(track.kind) ? track.kind : null;
  const laneMode: LaneMode = kind === 'drums' ? 'drums' : 'pitched';
  const range = kind && kind !== 'drums' ? RANGES[kind] : null;
  const laneCount = laneMode === 'drums'
    ? DRUM_LANES.length
    : range
      ? range.high - range.low + 1
      : RANGES.piano.high - RANGES.piano.low + 1;
  const steps = Math.max(1, Math.round(pattern.lengthTicks / TICKS_PER_SIXTEENTH));
  const bars = Math.max(1, Math.round(pattern.lengthTicks / barTicks));

  const notes = useMemo<NoteView[]>(() => {
    if (!track || !kind) return [];
    return pattern.events.flatMap(event => {
      if (event.trackId !== track.id) return [];
      const data = event.data;
      if (kind === 'drums') {
        if (data.type !== 'drum') return [];
        const row = DRUM_LANES.findIndex(lane => lane.hit === data.hit);
        return row < 0 ? [] : [{ event, row }];
      }
      if (data.type !== 'note') return [];
      return [{ event, row: RANGES[kind].high - data.midi }];
    });
  }, [pattern.events, track, kind]);

  const selectedEvents = useMemo(
    () => notes.filter(note => selectedIds.includes(note.event.id)).map(note => note.event),
    [notes, selectedIds]
  );
  const primary = selectedEvents.length === 1 ? selectedEvents[0] : undefined;

  const rowToData = (row: number): TimelineEvent['data'] => (
    laneMode === 'drums'
      ? { type: 'drum', hit: DRUM_LANES[row].hit }
      : { type: 'note', midi: range!.high - row }
  );

  const rowLabel = (row: number): string => {
    if (laneMode === 'drums') return DRUM_LANES[row]?.label ?? '';
    const midi = range!.high - row;
    return midi % 12 === 0 ? midiToNoteName(midi) : '';
  };

  const primaryData = primary?.data;
  const primaryLabel = primaryData?.type === 'note'
    ? midiToNoteName(primaryData.midi)
    : primaryData?.type === 'drum'
      ? drumLabel(primaryData.hit)
      : '';

  const setPreviewState = (next: Preview[]) => {
    previewsRef.current = next;
    setPreviews(next);
  };

  const beginDrag = (
    e: ReactPointerEvent<HTMLElement>,
    note: NoteView,
    mode: 'move' | 'resize'
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    // Shift/Ctrl/Cmd + клик — только выделение, без перетаскивания.
    if (mode === 'move' && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      setSelectedIds(current =>
        current.includes(note.event.id)
          ? current.filter(id => id !== note.event.id)
          : [...current, note.event.id]
      );
      return;
    }

    const chosen = selectedIds.includes(note.event.id) ? selectedIds : [note.event.id];
    if (!selectedIds.includes(note.event.id)) setSelectedIds(chosen);

    const anchor: DragItem = {
      id: note.event.id,
      startTick: note.event.startTick,
      durationTicks: note.event.durationTicks,
      row: note.row,
    };
    const items = mode === 'resize'
      ? [anchor]
      : notes
          .filter(item => chosen.includes(item.event.id))
          .map(item => ({
            id: item.event.id,
            startTick: item.event.startTick,
            durationTicks: item.event.durationTicks,
            row: item.row,
          }));

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Синтетические события и некоторые среды не имеют активного указателя.
    }
    dragRef.current = { mode, startX: e.clientX, startY: e.clientY, items };
    setPreviewState([]);
  };

  const moveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.items.length === 0) return;
    const deltaTicks = Math.round((e.clientX - drag.startX) / CELL_W) * TICKS_PER_SIXTEENTH;
    const deltaRows = Math.round((e.clientY - drag.startY) / ROW_H);

    if (drag.mode === 'resize') {
      const item = drag.items[0];
      const durationTicks = clamp(
        item.durationTicks + deltaTicks,
        TICKS_PER_SIXTEENTH,
        pattern.lengthTicks - item.startTick
      );
      setPreviewState([{ ...item, durationTicks }]);
      return;
    }

    const minStart = Math.min(...drag.items.map(item => item.startTick));
    const maxEnd = Math.max(...drag.items.map(item => item.startTick + item.durationTicks));
    const minRow = Math.min(...drag.items.map(item => item.row));
    const maxRow = Math.max(...drag.items.map(item => item.row));

    const ticks = clamp(deltaTicks, -minStart, Math.max(0, pattern.lengthTicks - maxEnd));
    const rowShift = clamp(deltaRows, -minRow, laneCount - 1 - maxRow);

    setPreviewState(drag.items.map(item => ({
      ...item,
      startTick: item.startTick + ticks,
      row: item.row + rowShift,
    })));
  };

  const endDrag = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // Синтетические события и некоторые среды не имеют активного указателя.
    }

    const changed = previewsRef.current.filter(preview => {
      const original = drag.items.find(item => item.id === preview.id);
      return original && (
        preview.startTick !== original.startTick
        || preview.durationTicks !== original.durationTicks
        || preview.row !== original.row
      );
    });

    if (changed.length > 0) {
      const events = changed.flatMap(preview => {
        const event = notes.find(note => note.event.id === preview.id)?.event;
        return event ? [{
          ...event,
          startTick: preview.startTick,
          durationTicks: preview.durationTicks,
          data: rowToData(preview.row),
        }] : [];
      });
      if (events.length > 0) onUpsertMany(events);
    }

    dragRef.current = null;
    setPreviewState([]);
  };

  const handleCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !track || !kind) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const col = Math.floor((e.clientX - rect.left) / CELL_W);
    const row = Math.floor((e.clientY - rect.top) / ROW_H);
    if (col < 0 || col >= steps || row < 0 || row >= laneCount) return;

    const startTick = col * TICKS_PER_SIXTEENTH;
    const lengthCols = Math.max(1, Math.min(defaultLength, steps - col));
    const event: TimelineEvent = {
      id: createId('event'),
      trackId: track.id,
      startTick,
      durationTicks: lengthCols * TICKS_PER_SIXTEENTH,
      velocity: 0.8,
      data: rowToData(row),
    };
    onUpsert(event);
    setSelectedIds([event.id]);
  };

  const updatePrimary = (patch: Partial<Pick<TimelineEvent, 'durationTicks' | 'velocity'>>) => {
    if (!primary) return;
    onUpsert({ ...primary, ...patch });
  };

  const copySelection = useCallback(() => {
    if (selectedEvents.length === 0) return;
    const anchor = Math.min(...selectedEvents.map(event => event.startTick));
    clipboardRef.current = {
      events: selectedEvents.map(event => ({ ...event })),
      anchor,
    };
  }, [selectedEvents]);

  const pasteClipboard = useCallback(() => {
    const clipboard = clipboardRef.current;
    if (!clipboard || !track) return;

    // Не смешиваем ноты и удары: вставляем только совместимые события.
    const source = clipboard.events.filter(event => (
      laneMode === 'drums' ? event.data.type === 'drum' : event.data.type === 'note'
    ));
    if (source.length === 0) return;

    const target = Math.round(
      (Number.isFinite(currentTick) ? currentTick : 0) / TICKS_PER_SIXTEENTH
    ) * TICKS_PER_SIXTEENTH;
    let delta = target - clipboard.anchor;
    if (delta === 0) delta = TICKS_PER_SIXTEENTH;

    const created = source.map(event => {
      const startTick = clamp(
        event.startTick + delta,
        0,
        Math.max(0, pattern.lengthTicks - TICKS_PER_SIXTEENTH)
      );
      return {
        ...event,
        id: createId('event'),
        trackId: track.id,
        startTick,
        durationTicks: clamp(
          event.durationTicks,
          TICKS_PER_SIXTEENTH,
          Math.max(TICKS_PER_SIXTEENTH, pattern.lengthTicks - startTick)
        ),
      };
    });
    onUpsertMany(created);
    setSelectedIds(created.map(event => event.id));
  }, [currentTick, laneMode, onUpsertMany, pattern.lengthTicks, track]);

  const duplicateSelection = useCallback(() => {
    if (selectedEvents.length === 0) return;
    const created = selectedEvents.map(event => {
      const startTick = clamp(
        event.startTick + TICKS_PER_SIXTEENTH,
        0,
        Math.max(0, pattern.lengthTicks - TICKS_PER_SIXTEENTH)
      );
      return {
        ...event,
        id: createId('event'),
        startTick,
        durationTicks: clamp(
          event.durationTicks,
          TICKS_PER_SIXTEENTH,
          Math.max(TICKS_PER_SIXTEENTH, pattern.lengthTicks - startTick)
        ),
      };
    });
    onUpsertMany(created);
    setSelectedIds(created.map(event => event.id));
  }, [onUpsertMany, pattern.lengthTicks, selectedEvents]);

  const removeSelection = useCallback(() => {
    if (selectedIds.length === 0) return;
    onRemoveMany(selectedIds);
    setSelectedIds([]);
  }, [onRemoveMany, selectedIds]);

  const selectAll = useCallback(() => {
    setSelectedIds(notes.map(note => note.event.id));
  }, [notes]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      if (e.key === 'Escape') {
        setSelectedIds([]);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        e.preventDefault();
        removeSelection();
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;

      const key = e.key.toLowerCase();
      if (key === 'c') {
        e.preventDefault();
        copySelection();
      } else if (key === 'v') {
        e.preventDefault();
        pasteClipboard();
      } else if (key === 'd') {
        e.preventDefault();
        duplicateSelection();
      } else if (key === 'a') {
        e.preventDefault();
        selectAll();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copySelection, duplicateSelection, pasteClipboard, removeSelection, selectAll, selectedIds.length]);

  const safeTick = Number.isFinite(currentTick) ? currentTick : 0;
  const playCol = Math.floor(safeTick / TICKS_PER_SIXTEENTH) % steps;
  const barCols = Math.max(1, Math.round(barTicks / TICKS_PER_SIXTEENTH));
  const barLines = Array.from({ length: Math.ceil(steps / barCols) }, (_, i) => i * barCols).slice(1);

  return (
    <div className="pr">
      <div className="pr-toolbar">
        <label className="pr-field">
          Паттерн
          <input
            value={pattern.name}
            onChange={(e) => onPatchPattern({ name: e.target.value })}
          />
        </label>

        <label className="pr-field">
          Дорожка
          <select
            value={track && kind ? track.id : ''}
            onChange={(e) => onSelectTrack(e.target.value)}
          >
            {editableTracks.length === 0 && <option value="">Нет подходящих дорожек</option>}
            {editableTracks.map(item => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </label>

        <div className="pr-field">
          Длина
          <div className="pr-bars">
            {[1, 2, 4, 8].map(value => (
              <button
                key={value}
                className={'pr-bar-btn' + (bars === value ? ' active' : '')}
                onClick={() => onPatchPattern({ lengthTicks: value * barTicks })}
              >{value}т</button>
            ))}
          </div>
        </div>

        <label className="pr-field">
          Новые ноты
          <select value={defaultLength} onChange={(e) => setDefaultLength(+e.target.value)}>
            {[1, 2, 3, 4, 6, 8].map(value => (
              <option key={value} value={value}>{value}/16</option>
            ))}
          </select>
        </label>
      </div>

      {!track || !kind ? (
        <div className="pr-empty">
          Выберите дорожку баса, пианино или ударных в Channel Rack, чтобы рисовать партию.
        </div>
      ) : (
        <div className="pr-scroll">
          <div className="pr-inner" style={{ width: KEY_W + steps * CELL_W }}>
            <div className="pr-keys" style={{ width: KEY_W, height: laneCount * ROW_H }}>
              {Array.from({ length: laneCount }, (_, row) => {
                const isRoot = laneMode === 'pitched' && (range!.high - row) % 12 === 0;
                return (
                  <div
                    key={row}
                    className={
                      'pr-key'
                      + (isRoot ? ' c' : '')
                      + (laneMode === 'drums' ? ' drum' : '')
                    }
                    style={{ height: ROW_H }}
                  >
                    {laneMode === 'drums' ? DRUM_LANES[row].label : rowLabel(row)}
                  </div>
                );
              })}
            </div>

            <div
              className={'pr-canvas' + (laneMode === 'drums' ? ' drums' : '')}
              style={{
                width: steps * CELL_W,
                height: laneCount * ROW_H,
                backgroundSize: `${CELL_W}px ${ROW_H}px`,
              } as CSSProperties}
              onPointerDown={handleCanvasPointerDown}
            >
              {barLines.map(col => (
                <div key={col} className="pr-bar-line" style={{ left: col * CELL_W }} />
              ))}

              {notes.map(note => {
                const live = previews.find(preview => preview.id === note.event.id);
                const startTick = live?.startTick ?? note.event.startTick;
                const durationTicks = live?.durationTicks ?? note.event.durationTicks;
                const row = live?.row ?? note.row;
                const width = Math.max(CELL_W, (durationTicks / TICKS_PER_SIXTEENTH) * CELL_W);
                const top = row * ROW_H;
                const isSelected = selectedIds.includes(note.event.id);
                return (
                  <div
                    key={note.event.id}
                    className={'pr-note' + (isSelected ? ' selected' : '') + (laneMode === 'drums' ? ' drum' : '')}
                    style={{
                      left: (startTick / TICKS_PER_SIXTEENTH) * CELL_W,
                      top,
                      width,
                      height: ROW_H - 1,
                      background: track.color,
                      opacity: 0.45 + note.event.velocity * 0.55,
                    }}
                    onPointerDown={(e) => beginDrag(e, note, 'move')}
                    onPointerMove={moveDrag}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    <span className="pr-note-label">
                      {laneMode === 'pitched'
                        ? midiToNoteName(range!.high - row)
                        : DRUM_LANES[row]?.label ?? ''}
                    </span>
                    {laneMode === 'pitched' && (
                      <span
                        className="pr-note-resize"
                        onPointerDown={(e) => beginDrag(e, note, 'resize')}
                        onPointerMove={moveDrag}
                        onPointerUp={endDrag}
                        onPointerCancel={endDrag}
                      />
                    )}
                  </div>
                );
              })}

              {isPlaying && (
                <div className="pr-playhead" style={{ left: playCol * CELL_W }} />
              )}
            </div>
          </div>
        </div>
      )}

      {primary && (
        <div className="pr-selected">
          <strong>{primaryLabel}</strong>
          <span className="pr-pos">
            старт {(primary.startTick / TICKS_PER_SIXTEENTH + 1).toFixed(0)}/16
          </span>
          {laneMode === 'pitched' && (
            <label>
              Длина
              <input
                type="range"
                min={1}
                max={Math.max(1, Math.round((pattern.lengthTicks - primary.startTick) / TICKS_PER_SIXTEENTH))}
                value={Math.round(primary.durationTicks / TICKS_PER_SIXTEENTH)}
                onChange={(e) => updatePrimary({ durationTicks: +e.target.value * TICKS_PER_SIXTEENTH })}
              />
              <b>{Math.round(primary.durationTicks / TICKS_PER_SIXTEENTH)}/16</b>
            </label>
          )}
          <label>
            Velocity
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(primary.velocity * 100)}
              onChange={(e) => updatePrimary({ velocity: +e.target.value / 100 })}
            />
            <b>{Math.round(primary.velocity * 100)}</b>
          </label>
          <button className="pr-delete" onClick={removeSelection}>Удалить</button>
        </div>
      )}

      {selectedEvents.length > 1 && (
        <div className="pr-selected">
          <strong>Выбрано {selectedEvents.length} нот</strong>
          <button className="pr-action" onClick={duplicateSelection}>Дублировать</button>
          <button className="pr-delete" onClick={removeSelection}>Удалить</button>
        </div>
      )}

      <div className="pr-hint">
        Клик — добавить ноту, тянуть ноту — двигать, за правый край — длина.
        Shift+клик — выделить несколько, Ctrl+C/V — копировать/вставить,
        Ctrl+D — дублировать, Delete — удалить, Ctrl+Z — отменить.
      </div>
    </div>
  );
}
