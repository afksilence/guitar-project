import type { Pattern, Project, SequencerSource, StudioSource, TrackKind } from '../core/model';
import {
  DEFAULT_SEQUENCER_SOURCE, DEFAULT_STUDIO_SOURCE, getPatternBySourceType,
} from '../core/project';
import { compileArrangement } from '../core/arrange';
import { buildGridSteps, buildProgressionSteps, type StepInfo } from '../player/buildSteps';
import { TICKS_PER_SIXTEENTH } from '../core/time';

export type EditorMode = 'studio' | 'sequencer' | 'manual' | 'arrange';

/** Паттерн, который звучит на текущем экране (пока без арранжера). */
export function selectPlaybackPattern(
  project: Project,
  mode: EditorMode,
  manualPatternId?: string
): Pattern | undefined {
  if (mode === 'arrange') return undefined;
  if (mode === 'manual') {
    return project.patterns.find(
      pattern => pattern.id === manualPatternId && pattern.source.type === 'manual'
    );
  }
  return getPatternBySourceType(project, mode);
}

/** События и длина текущего паттерна для планировщика. */
export function selectPlayback(
  project: Project,
  mode: EditorMode,
  manualPatternId?: string
): { events: Pattern['events']; lengthTicks: number } {
  if (mode === 'arrange') return compileArrangement(project);
  const pattern = selectPlaybackPattern(project, mode, manualPatternId);
  if (!pattern) return { events: [], lengthTicks: TICKS_PER_SIXTEENTH * 16 };
  return { events: pattern.events, lengthTicks: Math.max(1, pattern.lengthTicks) };
}

export function selectStudioSource(project: Project): StudioSource {
  const pattern = getPatternBySourceType(project, 'studio');
  return pattern && pattern.source.type === 'studio' ? pattern.source : DEFAULT_STUDIO_SOURCE;
}

export function selectSequencerSource(project: Project): SequencerSource {
  const pattern = getPatternBySourceType(project, 'sequencer');
  return pattern && pattern.source.type === 'sequencer' ? pattern.source : DEFAULT_SEQUENCER_SOURCE;
}

export function selectTrackEnabled(project: Project, kind: TrackKind): boolean {
  const tracks = project.tracks.filter(track => track.kind === kind);
  if (!tracks.length) return false;
  return tracks.some(track => !track.muted);
}

/**
 * Какие дорожки слышны с учётом mute и solo.
 * Если есть хотя бы одна solo-дорожка, звучат только solo (и не mute).
 */
export function selectAudibleTracks(project: Project): Record<string, boolean> {
  const anySolo = project.tracks.some(track => track.solo);
  const audible: Record<string, boolean> = {};
  for (const track of project.tracks) {
    audible[track.id] = anySolo ? track.solo && !track.muted : !track.muted;
  }
  return audible;
}

/** Шаги для текущего экрана — проекция проекта, а не отдельное состояние. */
export function selectSteps(project: Project, mode: EditorMode): StepInfo[] {
  if (mode === 'sequencer') {
    const sequencer = selectSequencerSource(project);
    return buildGridSteps(sequencer.grid.slice(0, sequencer.gridLength), project.transpose);
  }
  if (mode === 'manual' || mode === 'arrange') return [];

  const studio = selectStudioSource(project);
  return buildProgressionSteps(
    studio.progression,
    studio.rowPatterns,
    studio.drumPattern,
    studio.bassPattern,
    studio.pianoPattern,
    project.transpose
  );
}
