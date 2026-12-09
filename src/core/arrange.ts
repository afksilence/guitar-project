import type { Pattern, Project, TimelineEvent } from './model';
import { ticksPerBar } from './time';

export interface ArrangementPlayback {
  events: TimelineEvent[];
  lengthTicks: number;
}

/** Конец последнего слышимого клипа арранжера. */
export function arrangementEndTick(project: Project): number {
  let end = 0;
  for (const clip of project.clips) {
    if (clip.muted) continue;
    end = Math.max(end, clip.startTick + Math.max(1, Math.round(clip.lengthTicks)));
  }
  return end;
}

/** Сколько раз паттерн повторяется внутри клипа. */
export function clipRepeats(pattern: Pattern, clipLengthTicks: number): number {
  const length = Math.max(1, Math.round(pattern.lengthTicks));
  return Math.max(1, Math.ceil(Math.max(1, clipLengthTicks) / length));
}

/**
 * Разворачивает клипы арранжера в события таймлайна.
 *
 * Клип ссылается на паттерн и может быть длиннее него — тогда паттерн
 * повторяется. Ноты, выходящие за границу клипа, обрезаются.
 */
export function compileArrangement(project: Project): ArrangementPlayback {
  const patterns = new Map(project.patterns.map(pattern => [pattern.id, pattern]));
  const events: TimelineEvent[] = [];

  for (const clip of project.clips) {
    if (clip.muted || clip.lengthTicks <= 0) continue;
    const pattern = patterns.get(clip.patternId);
    if (!pattern || pattern.events.length === 0) continue;

    const clipEnd = clip.startTick + Math.max(1, Math.round(clip.lengthTicks));
    const patternLength = Math.max(1, Math.round(pattern.lengthTicks));
    const repeats = Math.ceil((clipEnd - clip.startTick) / patternLength);

    for (let repeat = 0; repeat < repeats; repeat++) {
      const base = clip.startTick + repeat * patternLength;
      pattern.events.forEach((event, index) => {
        const startTick = base + event.startTick;
        if (startTick < clip.startTick || startTick >= clipEnd) return;
        events.push({
          ...event,
          id: `${event.id}~${clip.id}~${repeat}~${index}`,
          startTick,
          durationTicks: Math.max(
            1,
            Math.min(event.durationTicks, clipEnd - startTick)
          ),
        });
      });
    }
  }

  events.sort((a, b) => a.startTick - b.startTick);
  return {
    events,
    lengthTicks: Math.max(ticksPerBar(project.timeSignature), arrangementEndTick(project)),
  };
}
