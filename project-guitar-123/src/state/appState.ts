import { clampTranspose } from '../data/chords';
import type {
  AutomationLane, AutomationPoint, AutomationTarget, Clip, Pattern, Project, SequencerSource,
  StudioSource, TimelineEvent, Track, TrackKind, TransportSettings,
} from '../core/model';
import { getPatternBySourceType } from '../core/project';
import { createId } from '../core/ids';
import { normalizeAutomationPoints } from '../core/automation';
import { TICKS_PER_SIXTEENTH, quantizeTick, ticksPerBar } from '../core/time';
import { compileProject } from './compile';

/** Сколько шагов назад хранит история. */
const HISTORY_LIMIT = 50;

export interface AppState {
  project: Project;
  transport: TransportSettings;
  /** Снимки проекта для undo (в памяти, не сохраняются в localStorage). */
  past?: Project[];
  future?: Project[];
}

/** Поля дорожки, доступные для ручного редактирования. */
export type TrackPatch = Partial<Pick<Track, 'name' | 'volume' | 'muted' | 'solo' | 'pan' | 'color'>>;

export type AppAction =
  | { type: 'studio/patch'; patch: Partial<Omit<StudioSource, 'type'>> }
  | { type: 'sequencer/patch'; patch: Partial<Omit<SequencerSource, 'type'>> }
  | { type: 'project/patch'; patch: Partial<Pick<Project, 'name' | 'bpm' | 'swing' | 'transpose'>> }
  | { type: 'track/muted'; kind: TrackKind; muted: boolean }
  | { type: 'track/solo'; kind: TrackKind; solo: boolean }
  | { type: 'track/pan'; kind: TrackKind; pan: number }
  | { type: 'track/volume'; kind: TrackKind; volume: number }
  | { type: 'track/add'; track: Track }
  | { type: 'track/remove'; trackId: string }
  | { type: 'track/patch'; trackId: string; patch: TrackPatch }
  | { type: 'pattern/add'; pattern: Pattern }
  | { type: 'pattern/remove'; patternId: string }
  | { type: 'pattern/patch'; patternId: string; patch: { name?: string; lengthTicks?: number } }
  | { type: 'manual/note'; patternId: string; event: TimelineEvent }
  | { type: 'manual/notes'; patternId: string; events: TimelineEvent[] }
  | { type: 'manual/note/remove'; patternId: string; eventId: string }
  | { type: 'manual/notes/remove'; patternId: string; eventIds: string[] }
  | { type: 'clip/add'; clip: Clip }
  | { type: 'clips/upsert'; clips: Clip[] }
  | { type: 'clips/remove'; clipIds: string[] }
  | { type: 'clip/patch'; clipId: string; patch: Partial<Pick<Clip, 'startTick' | 'lengthTicks' | 'muted' | 'patternId'>> }
  | { type: 'automation/set'; kind: TrackKind; target: AutomationTarget; points: AutomationPoint[] }
  | { type: 'automation/clear'; kind: TrackKind; target: AutomationTarget }
  | { type: 'history/undo' }
  | { type: 'history/redo' }
  | { type: 'transport/patch'; patch: Partial<TransportSettings> }
  | { type: 'hydrate'; state: AppState };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Фиксирует изменение проекта в истории.
 * Снимок делается до правки, поэтому undo возвращает ровно предыдущее состояние.
 */
function commit(state: AppState, project: Project): AppState {
  const past = [...(state.past ?? []), state.project];
  if (past.length > HISTORY_LIMIT) past.splice(0, past.length - HISTORY_LIMIT);
  return { project, transport: state.transport, past, future: [] };
}

function patchStudio(project: Project, patch: Partial<Omit<StudioSource, 'type'>>): Project {
  return compileProject({
    ...project,
    patterns: project.patterns.map(pattern =>
      pattern.source.type === 'studio'
        ? { ...pattern, source: { ...pattern.source, ...patch } }
        : pattern
    ),
  });
}

function patchSequencer(project: Project, patch: Partial<Omit<SequencerSource, 'type'>>): Project {
  return compileProject({
    ...project,
    patterns: project.patterns.map(pattern =>
      pattern.source.type === 'sequencer'
        ? { ...pattern, source: { ...pattern.source, ...patch } }
        : pattern
    ),
  });
}

function patchProject(
  project: Project,
  patch: Partial<Pick<Project, 'name' | 'bpm' | 'swing' | 'transpose'>>
): Project {
  const next: Project = { ...project, ...patch };
  next.bpm = Math.round(clamp(next.bpm, 30, 300));
  next.swing = Math.round(clamp(next.swing, 0, 50));
  next.transpose = clampTranspose(next.transpose);

  // Транспонирование меняет ноты и аппликатуры — пересобираем события.
  return compileProject(next);
}

/** Применяет изменение только к ручному паттерну с указанным id. */
function updateManualPattern(
  project: Project,
  patternId: string,
  updater: (pattern: Pattern) => Pattern
): Project {
  return {
    ...project,
    patterns: project.patterns.map(pattern =>
      pattern.id === patternId && pattern.source.type === 'manual'
        ? updater(pattern)
        : pattern
    ),
  };
}

/** Добавляет или обновляет набор событий ручного паттерна за один шаг истории. */
function mergeEvents(events: TimelineEvent[], patch: TimelineEvent[]): TimelineEvent[] {
  const patchById = new Map(patch.map(event => [event.id, event]));
  const merged = events.map(event => patchById.get(event.id) ?? event);
  const existing = new Set(events.map(event => event.id));
  for (const event of patch) {
    if (!existing.has(event.id)) merged.push(event);
  }
  return merged;
}

/** Приводит клип к безопасным значениям таймлайна. */
function sanitizeClipNumbers(clip: Clip): Clip {
  return {
    ...clip,
    startTick: Math.max(0, Math.round(clip.startTick)),
    lengthTicks: Math.max(TICKS_PER_SIXTEENTH, Math.round(clip.lengthTicks)),
  };
}

/** Добавляет или обновляет клипы арранжера за один шаг истории. */
function mergeClips(clips: Clip[], patch: Clip[]): Clip[] {
  const patchById = new Map(patch.map(clip => [clip.id, sanitizeClipNumbers(clip)]));
  const merged = clips.map(clip => patchById.get(clip.id) ?? clip);
  const existing = new Set(clips.map(clip => clip.id));
  for (const clip of patch) {
    if (!existing.has(clip.id)) merged.push(sanitizeClipNumbers(clip));
  }
  return merged;
}

/** Заменяет огибающую канала; сама дорожка создаётся при первой точке. */
function setAutomationLane(
  project: Project,
  kind: TrackKind,
  target: AutomationTarget,
  points: AutomationPoint[]
): Project {
  const normalized = normalizeAutomationPoints(target, points);
  const existing = project.automation.find(lane => lane.kind === kind && lane.target === target);

  if (normalized.length === 0) {
    return {
      ...project,
      automation: project.automation.filter(lane => lane !== existing),
    };
  }

  const lane: AutomationLane = {
    id: existing?.id ?? createId('lane'),
    kind,
    target,
    points: normalized,
  };
  return {
    ...project,
    automation: existing
      ? project.automation.map(item => (item === existing ? lane : item))
      : [...project.automation, lane],
  };
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'studio/patch':
      return commit(state, patchStudio(state.project, action.patch));

    case 'sequencer/patch':
      return commit(state, patchSequencer(state.project, action.patch));

    case 'project/patch':
      return commit(state, patchProject(state.project, action.patch));

    case 'track/muted':
      return commit(state, {
        ...state.project,
        tracks: state.project.tracks.map(track =>
          track.kind === action.kind ? { ...track, muted: action.muted } : track
        ),
      });

    case 'track/solo':
      return commit(state, {
        ...state.project,
        tracks: state.project.tracks.map(track =>
          track.kind === action.kind ? { ...track, solo: action.solo } : track
        ),
      });

    case 'track/pan':
      return commit(state, {
        ...state.project,
        tracks: state.project.tracks.map(track =>
          track.kind === action.kind
            ? { ...track, pan: clamp(action.pan, -1, 1) }
            : track
        ),
      });

    case 'track/volume':
      return commit(state, {
        ...state.project,
        tracks: state.project.tracks.map(track =>
          track.kind === action.kind
            ? { ...track, volume: Math.round(clamp(action.volume, 0, 100)) }
            : track
        ),
      });

    case 'track/add':
      return commit(state, compileProject({
        ...state.project,
        tracks: [...state.project.tracks, { ...action.track }],
      }));

    case 'track/remove':
      return commit(state, compileProject({
        ...state.project,
        tracks: state.project.tracks.filter(track => track.id !== action.trackId),
        patterns: state.project.patterns.map(pattern => ({
          ...pattern,
          events: pattern.events.filter(event => event.trackId !== action.trackId),
        })),
      }));

    case 'track/patch':
      return commit(state, {
        ...state.project,
        tracks: state.project.tracks.map(track =>
          track.id === action.trackId
            ? {
                ...track,
                ...action.patch,
                volume: action.patch.volume !== undefined
                  ? Math.round(clamp(action.patch.volume, 0, 100))
                  : track.volume,
              }
            : track
        ),
      });

    case 'pattern/add':
      return commit(state, {
        ...state.project,
        patterns: [...state.project.patterns, action.pattern],
      });

    case 'pattern/remove':
      return commit(state, {
        ...state.project,
        patterns: state.project.patterns.filter(pattern => pattern.id !== action.patternId),
        clips: state.project.clips.filter(clip => clip.patternId !== action.patternId),
      });

    case 'pattern/patch':
      return commit(state, {
        ...state.project,
        patterns: state.project.patterns.map(pattern => {
          if (pattern.id !== action.patternId || pattern.source.type !== 'manual') return pattern;
          const maxTicks = 64 * ticksPerBar(state.project.timeSignature);
          const length = action.patch.lengthTicks !== undefined
            ? clamp(
                quantizeTick(action.patch.lengthTicks, TICKS_PER_SIXTEENTH),
                TICKS_PER_SIXTEENTH,
                maxTicks
              )
            : pattern.lengthTicks;
          const name = action.patch.name !== undefined && action.patch.name.trim().length > 0
            ? action.patch.name.trim()
            : pattern.name;
          return { ...pattern, name, lengthTicks: length };
        }),
      });

    case 'manual/note':
      return commit(state, updateManualPattern(state.project, action.patternId, pattern => ({
        ...pattern,
        events: mergeEvents(pattern.events, [action.event]),
      })));

    case 'manual/notes':
      return commit(state, updateManualPattern(state.project, action.patternId, pattern => ({
        ...pattern,
        events: mergeEvents(pattern.events, action.events),
      })));

    case 'manual/note/remove':
      return commit(state, updateManualPattern(state.project, action.patternId, pattern => ({
        ...pattern,
        events: pattern.events.filter(event => event.id !== action.eventId),
      })));

    case 'manual/notes/remove':
      return commit(state, updateManualPattern(state.project, action.patternId, pattern => {
        const removed = new Set(action.eventIds);
        return {
          ...pattern,
          events: pattern.events.filter(event => !removed.has(event.id)),
        };
      }));

    case 'clip/add':
      return commit(state, {
        ...state.project,
        clips: mergeClips(state.project.clips, [action.clip]),
      });

    case 'clips/upsert':
      return commit(state, {
        ...state.project,
        clips: mergeClips(state.project.clips, action.clips),
      });

    case 'clips/remove':
      return commit(state, {
        ...state.project,
        clips: state.project.clips.filter(clip => !action.clipIds.includes(clip.id)),
      });

    case 'clip/patch':
      return commit(state, {
        ...state.project,
        clips: state.project.clips.map(clip =>
          clip.id === action.clipId
            ? sanitizeClipNumbers({ ...clip, ...action.patch })
            : clip
        ),
      });

    case 'automation/set':
      return commit(state, setAutomationLane(
        state.project, action.kind, action.target, action.points
      ));

    case 'automation/clear':
      return commit(state, setAutomationLane(
        state.project, action.kind, action.target, []
      ));

    case 'history/undo': {
      const past = state.past ?? [];
      if (past.length === 0) return state;
      const previous = past[past.length - 1];
      return {
        project: previous,
        transport: state.transport,
        past: past.slice(0, -1),
        future: [state.project, ...(state.future ?? [])],
      };
    }

    case 'history/redo': {
      const future = state.future ?? [];
      if (future.length === 0) return state;
      const [next, ...rest] = future;
      return {
        project: next,
        transport: state.transport,
        past: [...(state.past ?? []), state.project],
        future: rest,
      };
    }

    case 'transport/patch':
      return { ...state, transport: { ...state.transport, ...action.patch } };

    case 'hydrate':
      return { project: action.state.project, transport: action.state.transport };

    default:
      return state;
  }
}

/** Есть ли в проекте паттерн нужного типа (для проверок и тестов). */
export function hasPatternSource(project: Project, type: StudioSource['type'] | SequencerSource['type']): boolean {
  return Boolean(getPatternBySourceType(project, type));
}
