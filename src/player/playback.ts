import type { DrumHit, TimelineEvent, TrackKind } from '../core/model';
import type { ChordShape } from '../data/types';

/** Действие, которое планировщик передаёт в аудио-движок. */
export type Voice =
  | { type: 'strum'; frets: ChordShape; direction: 'down' | 'up'; velocity: number }
  | { type: 'mute'; velocity: number }
  | { type: 'note'; instrument: 'bass' | 'piano'; midi: number; velocity: number }
  | { type: 'drum'; hit: DrumHit; velocity: number };

/**
 * Превращает событие таймлайна в голос конкретного инструмента.
 * Возвращает `null`, если событие не звучит на этой дорожке
 * (например, нота на дорожке ударных).
 */
export function eventToVoice(event: TimelineEvent, kind: TrackKind): Voice | null {
  const data = event.data;
  const velocity = event.velocity;

  if (data.type === 'chord' && kind === 'guitar') {
    return { type: 'strum', frets: data.frets, direction: data.strum, velocity };
  }

  if (data.type === 'mute' && kind === 'guitar') {
    return { type: 'mute', velocity };
  }

  if (data.type === 'note') {
    if (kind === 'bass' || kind === 'piano') {
      return { type: 'note', instrument: kind, midi: data.midi, velocity };
    }
    return null;
  }

  if (data.type === 'drum' && kind === 'drums') {
    return { type: 'drum', hit: data.hit, velocity };
  }

  return null;
}

/** Дорожки, включённые для воспроизведения. */
export type EnabledTracks = Record<TrackKind, boolean>;

/**
 * Индекс шага экрана для текущего тика с учётом count-in и зацикливания.
 * Во время count-in подсвечивается первый шаг.
 */
export function playheadStep(
  tick: number,
  offsetTick: number,
  lengthTicks: number,
  stepTicks: number
): number {
  if (lengthTicks <= 0 || stepTicks <= 0) return 0;
  const steps = Math.max(1, Math.ceil(lengthTicks / stepTicks));

  if (tick <= offsetTick) return 0;
  const pass = (tick - offsetTick) % lengthTicks;
  return Math.min(steps - 1, Math.floor(pass / stepTicks));
}

/** Сортирует события по времени начала, не мутируя входной массив. */
export function sortEvents(events: TimelineEvent[]): TimelineEvent[] {
  return [...events].sort((a, b) => a.startTick - b.startTick);
}

/** Карта «id дорожки → тип инструмента» для маршрутизации событий. */
export function buildTrackKindMap(
  tracks: Array<{ id: string; kind: TrackKind }>
): Record<string, TrackKind> {
  const map: Record<string, TrackKind> = {};
  for (const track of tracks) map[track.id] = track.kind;
  return map;
}
