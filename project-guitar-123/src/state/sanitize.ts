import { CHORDS, clampTranspose } from '../data/chords';
import { BASS_PATTERNS } from '../data/bass';
import { DRUM_PATTERNS } from '../data/drums';
import { PIANO_PATTERNS } from '../data/piano';
import { STRUM_PATTERNS } from '../data/patterns';
import {
  EMPTY_STEP, createEmptyGrid, isGridLength, type GridStep,
} from '../data/sequencer';
import {
  DEFAULT_AUDIO_SETTINGS, type AudioSettings, type ChannelEffects, type ChannelEq, type ChannelSends,
  type BassSoundName, type DrumKitName, type InstrumentName, type PianoSoundName, type SampleSetName,
} from '../audio/types';
import { BASS_SOUNDS, DRUM_KITS, PIANO_SOUNDS, SAMPLE_SETS, isSoundOption } from '../audio/sounds';
import { createId } from '../core/ids';
import { normalizeAutomationPoints } from '../core/automation';
import {
  SCHEMA_VERSION,
  type AutomationLane, type AutomationPoint, type AutomationTarget,
  type Clip, type DrumHit, type EventData, type Pattern, type PatternSource, type Project,
  type SequencerSource, type StudioSource, type TimelineEvent, type Track, type TrackKind,
} from '../core/model';
import { PPQ, TICKS_PER_STEP, type TimeSignature } from '../core/time';
import { DEFAULT_SEQUENCER_SOURCE, DEFAULT_STUDIO_SOURCE, createTrack } from '../core/project';
import { compileProject } from './compile';
import { createDefaultProject } from './projectFactory';

type Json = Record<string, unknown>;

const DRUM_HITS: DrumHit[] = ['kick', 'snare', 'hihat', 'tom', 'clap', 'crash'];
const DENOMINATORS = [1, 2, 4, 8, 16];

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (!isFiniteNumber(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function uniqueId(value: unknown, prefix: string, used: Set<string>): string {
  let id = typeof value === 'string' && value.length > 0 ? value : createId(prefix);
  while (used.has(id)) id = createId(prefix);
  used.add(id);
  return id;
}

function sanitizeTimeSignature(raw: unknown, fallback: TimeSignature): TimeSignature {
  if (!isRecord(raw)) return fallback;
  const numerator = Math.round(clampNumber(raw.numerator, 1, 16, fallback.numerator));
  const denominator = DENOMINATORS.includes(raw.denominator as number)
    ? (raw.denominator as number)
    : fallback.denominator;
  return { numerator, denominator };
}

const TRACK_KINDS: TrackKind[] = ['guitar', 'drums', 'bass', 'piano'];
const AUTOMATION_TARGETS: AutomationTarget[] = [
  'volume', 'pan', 'reverb', 'delay', 'filter', 'drive', 'chorus',
];

function sanitizeTracks(raw: unknown, base: Project): Track[] {
  const list = Array.isArray(raw) ? raw.slice(0, 64) : [];
  const usedIds = new Set<string>();
  const tracks: Track[] = [];

  for (const item of list) {
    if (!isRecord(item)) continue;
    const kind = TRACK_KINDS.includes(item.kind as TrackKind) ? (item.kind as TrackKind) : null;
    if (!kind) continue;

    const fallback = createTrack(kind);
    tracks.push({
      id: uniqueId(item.id, 'track', usedIds),
      name: asString(item.name, fallback.name),
      kind,
      volume: Math.round(clampNumber(item.volume, 0, 100, fallback.volume)),
      pan: clampNumber(item.pan, -1, 1, fallback.pan),
      muted: asBoolean(item.muted, fallback.muted),
      solo: asBoolean(item.solo, fallback.solo),
      color: asString(item.color, fallback.color),
    });
  }

  // Пустой или невалидный список — откатываемся к дорожкам по умолчанию.
  if (tracks.length === 0) {
    return base.tracks.map(track => ({ ...track }));
  }
  return tracks;
}

function sanitizeGridStep(raw: unknown): GridStep {
  if (!isRecord(raw)) return { ...EMPTY_STEP };
  return {
    chord: typeof raw.chord === 'string' && CHORDS[raw.chord] ? raw.chord : 'C',
    guitar: asBoolean(raw.guitar, false),
    bass: asBoolean(raw.bass, false),
    piano: asBoolean(raw.piano, false),
    kick: asBoolean(raw.kick, false),
    snare: asBoolean(raw.snare, false),
    hihat: asBoolean(raw.hihat, false),
    tom: asBoolean(raw.tom, false),
    clap: asBoolean(raw.clap, false),
    crash: asBoolean(raw.crash, false),
  };
}

function sanitizePatternName(value: unknown, catalog: Record<string, unknown>, fallback: string): string {
  return typeof value === 'string' && catalog[value] ? value : fallback;
}

function sanitizeStudioSource(raw: Json): StudioSource {
  const rawProgression = Array.isArray(raw.progression) ? raw.progression.slice(0, 64) : [];
  const chords = rawProgression.filter((chord): chord is string => typeof chord === 'string' && chord.length > 0);
  const progression = chords.length
    ? chords.map(chord => (CHORDS[chord] ? chord : 'C'))
    : [...DEFAULT_STUDIO_SOURCE.progression];

  const rawPatterns = Array.isArray(raw.rowPatterns) ? raw.rowPatterns.slice(0, 64) : [];
  const firstPattern = rawPatterns.find(
    (name): name is string => typeof name === 'string' && Boolean(STRUM_PATTERNS[name])
  ) ?? 'Четвёрка+';
  const rowPatterns = progression.map((_, index) => {
    const name = rawPatterns[index];
    return typeof name === 'string' && STRUM_PATTERNS[name] ? name : firstPattern;
  });

  return {
    type: 'studio',
    progression,
    rowPatterns,
    drumPattern: sanitizePatternName(raw.drumPattern, DRUM_PATTERNS, 'Нет'),
    bassPattern: sanitizePatternName(raw.bassPattern, BASS_PATTERNS, 'Нет'),
    pianoPattern: sanitizePatternName(raw.pianoPattern, PIANO_PATTERNS, 'Нет'),
  };
}

function sanitizeSequencerSource(raw: Json): SequencerSource {
  const rawGrid = Array.isArray(raw.grid) ? raw.grid.slice(0, 32) : [];
  const grid = rawGrid.map(sanitizeGridStep);
  if (grid.length === 0) {
    grid.push(...createEmptyGrid(32));
  } else if (grid.length < 32) {
    grid.push(...createEmptyGrid(32 - grid.length));
  }

  return {
    type: 'sequencer',
    grid,
    gridLength: isGridLength(raw.gridLength) ? raw.gridLength : DEFAULT_SEQUENCER_SOURCE.gridLength,
  };
}

function sanitizeSource(raw: unknown): PatternSource {
  if (!isRecord(raw)) return { type: 'manual' };
  if (raw.type === 'studio') return sanitizeStudioSource(raw);
  if (raw.type === 'sequencer') return sanitizeSequencerSource(raw);
  return { type: 'manual' };
}

function sanitizeEventData(raw: unknown): EventData | null {
  if (!isRecord(raw)) return null;

  if (raw.type === 'chord') {
    if (typeof raw.chord !== 'string' || !Array.isArray(raw.frets) || raw.frets.length !== 6) return null;
    const frets = raw.frets.map(fret =>
      isFiniteNumber(fret) ? Math.round(fret) : null
    );
    return {
      type: 'chord',
      chord: raw.chord,
      frets,
      strum: raw.strum === 'up' ? 'up' : 'down',
    };
  }

  if (raw.type === 'mute') {
    return {
      type: 'mute',
      chord: typeof raw.chord === 'string' ? raw.chord : undefined,
    };
  }

  if (raw.type === 'note') {
    if (!isFiniteNumber(raw.midi)) return null;
    return { type: 'note', midi: Math.round(clampNumber(raw.midi, 0, 127, 60)) };
  }

  if (raw.type === 'drum') {
    const hit = DRUM_HITS.includes(raw.hit as DrumHit) ? (raw.hit as DrumHit) : null;
    return hit ? { type: 'drum', hit } : null;
  }

  return null;
}

function sanitizeEvent(raw: unknown, trackIds: Set<string>): TimelineEvent | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.trackId !== 'string' || !trackIds.has(raw.trackId)) return null;

  const data = sanitizeEventData(raw.data);
  if (!data) return null;

  return {
    id: asString(raw.id, createId('event')),
    trackId: raw.trackId,
    startTick: Math.round(clampNumber(raw.startTick, 0, Number.MAX_SAFE_INTEGER, 0)),
    durationTicks: Math.round(clampNumber(raw.durationTicks, 1, Number.MAX_SAFE_INTEGER, TICKS_PER_STEP)),
    velocity: clampNumber(raw.velocity, 0, 1, 0.8),
    data,
  };
}

function sanitizePattern(raw: unknown, project: Project, usedIds: Set<string>): Pattern | null {
  if (!isRecord(raw)) return null;

  const trackIds = new Set(project.tracks.map(track => track.id));
  const rawEvents = Array.isArray(raw.events) ? raw.events : [];
  const events = rawEvents
    .map(event => sanitizeEvent(event, trackIds))
    .filter((event): event is TimelineEvent => event !== null);

  return {
    id: uniqueId(raw.id, 'pattern', usedIds),
    name: asString(raw.name, 'Паттерн'),
    lengthTicks: Math.round(clampNumber(raw.lengthTicks, 1, Number.MAX_SAFE_INTEGER, TICKS_PER_STEP * 8)),
    source: sanitizeSource(raw.source),
    events,
  };
}

function cloneSource(source: PatternSource): PatternSource {
  if (source.type === 'studio') {
    return {
      ...source,
      progression: [...source.progression],
      rowPatterns: [...source.rowPatterns],
    };
  }
  if (source.type === 'sequencer') {
    return {
      ...source,
      grid: source.grid.map(step => ({ ...step })),
    };
  }
  return { type: 'manual' };
}

function sanitizePatterns(raw: unknown, project: Project, base: Pattern[]): Pattern[] {
  const list = Array.isArray(raw) ? raw.slice(0, 64) : [];
  const usedIds = new Set<string>();
  const patterns: Pattern[] = [];

  for (const item of list) {
    const pattern = sanitizePattern(item, project, usedIds);
    if (pattern) patterns.push(pattern);
  }

  // Проект всегда должен иметь паттерны «Студия» и «Секвенсор».
  for (const type of ['studio', 'sequencer'] as const) {
    if (patterns.some(pattern => pattern.source.type === type)) continue;
    const fallback = base.find(pattern => pattern.source.type === type);
    if (!fallback) continue;
    patterns.push({
      ...fallback,
      id: uniqueId(undefined, 'pattern', usedIds),
      source: cloneSource(fallback.source),
      events: [],
    });
  }

  if (patterns.length === 0) {
    return base.map(pattern => ({
      ...pattern,
      id: uniqueId(undefined, 'pattern', usedIds),
      source: cloneSource(pattern.source),
      events: [],
    }));
  }

  return patterns;
}

function sanitizeClips(raw: unknown, patterns: Pattern[]): Clip[] {
  if (!Array.isArray(raw)) return [];
  const patternIds = new Set(patterns.map(pattern => pattern.id));

  const clips: Clip[] = [];
  for (const item of raw.slice(0, 256)) {
    if (!isRecord(item)) continue;
    if (typeof item.patternId !== 'string' || !patternIds.has(item.patternId)) continue;
    clips.push({
      id: asString(item.id, createId('clip')),
      patternId: item.patternId,
      startTick: Math.round(clampNumber(item.startTick, 0, Number.MAX_SAFE_INTEGER, 0)),
      lengthTicks: Math.round(clampNumber(item.lengthTicks, 1, Number.MAX_SAFE_INTEGER, TICKS_PER_STEP * 4)),
      muted: asBoolean(item.muted, false),
    });
  }
  return clips;
}

function sanitizeAutomationPoint(raw: unknown): AutomationPoint | null {
  if (!isRecord(raw)) return null;
  if (!isFiniteNumber(raw.tick) || !isFiniteNumber(raw.value)) return null;
  return {
    id: asString(raw.id, createId('auto')),
    tick: Math.round(clampNumber(raw.tick, 0, Number.MAX_SAFE_INTEGER, 0)),
    value: raw.value,
  };
}

function sanitizeAutomation(raw: unknown): AutomationLane[] {
  if (!Array.isArray(raw)) return [];
  const lanes: AutomationLane[] = [];
  const used = new Set<string>();

  for (const item of raw.slice(0, 64)) {
    if (!isRecord(item)) continue;
    const kind = TRACK_KINDS.includes(item.kind as TrackKind) ? (item.kind as TrackKind) : null;
    const target = AUTOMATION_TARGETS.includes(item.target as AutomationTarget)
      ? (item.target as AutomationTarget)
      : null;
    if (!kind || !target) continue;
    const key = `${kind}:${target}`;
    if (used.has(key)) continue;
    used.add(key);

    const rawPoints = Array.isArray(item.points) ? item.points.slice(0, 512) : [];
    const points = normalizeAutomationPoints(
      target,
      rawPoints
        .map(sanitizeAutomationPoint)
        .filter((point): point is AutomationPoint => point !== null)
    );

    lanes.push({
      id: asString(item.id, createId('lane')),
      kind,
      target,
      points,
    });
  }
  return lanes;
}

/** Приводит произвольный объект к валидному проекту и пересобирает события. */
export function sanitizeProject(raw: unknown): Project {
  const base = createDefaultProject();
  if (!isRecord(raw)) return base;

  const project: Project = {
    ...base,
    schemaVersion: SCHEMA_VERSION,
    id: asString(raw.id, base.id),
    name: asString(raw.name, base.name),
    bpm: Math.round(clampNumber(raw.bpm, 30, 300, base.bpm)),
    ppq: PPQ,
    timeSignature: sanitizeTimeSignature(raw.timeSignature, base.timeSignature),
    swing: Math.round(clampNumber(raw.swing, 0, 50, base.swing)),
    transpose: clampTranspose(raw.transpose),
    tracks: sanitizeTracks(raw.tracks, base),
    patterns: [],
    clips: [],
    automation: [],
  };

  project.patterns = sanitizePatterns(raw.patterns, project, base.patterns);
  project.clips = sanitizeClips(raw.clips, project.patterns);
  project.automation = sanitizeAutomation(raw.automation);

  return compileProject(project);
}

function sanitizeVolume(raw: Json, key: InstrumentName, fallback: number): number {
  return Math.round(clampNumber(raw[key], 0, 100, fallback));
}

function sanitizePan(raw: Json, key: InstrumentName, fallback: number): number {
  return clampNumber(raw[key], -1, 1, fallback);
}

export function sanitizeAudio(raw: unknown): AudioSettings {
  const base = DEFAULT_AUDIO_SETTINGS;
  if (!isRecord(raw)) {
    return {
      ...base,
      volumes: { ...base.volumes },
      pans: { ...base.pans },
      sends: {
        guitar: { ...base.sends.guitar },
        drums: { ...base.sends.drums },
        bass: { ...base.sends.bass },
        piano: { ...base.sends.piano },
      },
      eq: {
        guitar: { ...base.eq.guitar },
        drums: { ...base.eq.drums },
        bass: { ...base.eq.bass },
        piano: { ...base.eq.piano },
      },
      effects: {
        guitar: { ...base.effects.guitar },
        drums: { ...base.effects.drums },
        bass: { ...base.effects.bass },
        piano: { ...base.effects.piano },
      },
    };
  }
  const volumesRaw = isRecord(raw.volumes) ? raw.volumes : {};
  const pansRaw = isRecord(raw.pans) ? raw.pans : {};
  const sendsRaw = isRecord(raw.sends) ? raw.sends : {};
  const eqRaw = isRecord(raw.eq) ? raw.eq : {};
  const effectsRaw = isRecord(raw.effects) ? raw.effects : {};

  const readSends = (kind: InstrumentName): ChannelSends => {
    const item = isRecord(sendsRaw[kind]) ? sendsRaw[kind] as Json : {};
    return {
      reverb: Math.round(clampNumber(item.reverb, 0, 100, base.sends[kind].reverb)),
      delay: Math.round(clampNumber(item.delay, 0, 100, base.sends[kind].delay)),
    };
  };

  const readEq = (kind: InstrumentName): ChannelEq => {
    const item = isRecord(eqRaw[kind]) ? eqRaw[kind] as Json : {};
    return {
      low: Math.round(clampNumber(item.low, -12, 12, base.eq[kind].low)),
      mid: Math.round(clampNumber(item.mid, -12, 12, base.eq[kind].mid)),
      high: Math.round(clampNumber(item.high, -12, 12, base.eq[kind].high)),
    };
  };

  const readEffects = (kind: InstrumentName): ChannelEffects => {
    const item = isRecord(effectsRaw[kind]) ? effectsRaw[kind] as Json : {};
    return {
      drive: Math.round(clampNumber(item.drive, 0, 100, base.effects[kind].drive)),
      chorus: Math.round(clampNumber(item.chorus, 0, 100, base.effects[kind].chorus)),
      filter: Math.round(clampNumber(item.filter, 0, 100, base.effects[kind].filter)),
    };
  };

  return {
    tone: Math.round(clampNumber(raw.tone, 0, 100, base.tone)),
    enabled: asBoolean(raw.enabled, base.enabled),
    hardness: Math.round(clampNumber(raw.hardness, 0, 100, base.hardness)),
    volumes: {
      guitar: sanitizeVolume(volumesRaw, 'guitar', base.volumes.guitar),
      drums: sanitizeVolume(volumesRaw, 'drums', base.volumes.drums),
      bass: sanitizeVolume(volumesRaw, 'bass', base.volumes.bass),
      piano: sanitizeVolume(volumesRaw, 'piano', base.volumes.piano),
    },
    pans: {
      guitar: sanitizePan(pansRaw, 'guitar', base.pans.guitar),
      drums: sanitizePan(pansRaw, 'drums', base.pans.drums),
      bass: sanitizePan(pansRaw, 'bass', base.pans.bass),
      piano: sanitizePan(pansRaw, 'piano', base.pans.piano),
    },
    sends: {
      guitar: readSends('guitar'),
      drums: readSends('drums'),
      bass: readSends('bass'),
      piano: readSends('piano'),
    },
    eq: {
      guitar: readEq('guitar'),
      drums: readEq('drums'),
      bass: readEq('bass'),
      piano: readEq('piano'),
    },
    effects: {
      guitar: readEffects('guitar'),
      drums: readEffects('drums'),
      bass: readEffects('bass'),
      piano: readEffects('piano'),
    },
    masterVolume: Math.round(clampNumber(raw.masterVolume, 0, 100, base.masterVolume)),
    capo: Math.round(clampNumber(raw.capo, 0, 12, base.capo)),
    drumKit: isSoundOption(DRUM_KITS, raw.drumKit) ? (raw.drumKit as DrumKitName) : base.drumKit,
    bassSound: isSoundOption(BASS_SOUNDS, raw.bassSound) ? (raw.bassSound as BassSoundName) : base.bassSound,
    pianoSound: isSoundOption(PIANO_SOUNDS, raw.pianoSound) ? (raw.pianoSound as PianoSoundName) : base.pianoSound,
    sampleSet: isSoundOption(SAMPLE_SETS, raw.sampleSet) ? (raw.sampleSet as SampleSetName) : base.sampleSet,
    metronomeEnabled: asBoolean(raw.metronomeEnabled, base.metronomeEnabled),
  };
}

/** Переносит громкости и панораму дорожек проекта в настройки аудио. */
export function syncAudioVolumes(project: Project, audio: AudioSettings): AudioSettings {
  const volumes = { ...audio.volumes };
  const pans = { ...audio.pans };
  for (const track of project.tracks) {
    volumes[track.kind] = track.volume;
    pans[track.kind] = track.pan;
  }
  return { ...audio, volumes, pans };
}
