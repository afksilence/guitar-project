import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { chordShape, clampTranspose, transposeChord } from './data/chords';
import { STRUM_PATTERNS } from './data/patterns';
import { ChordDiagram } from './components/ChordDiagram';
import { PatternView } from './components/PatternView';
import { PlayerBar } from './components/PlayerBar';
import { ProgressionTable } from './components/ProgressionTable';
import { GuitarTab } from './components/GuitarTab';
import { DrumsTab } from './components/DrumsTab';
import { BassTab } from './components/BassTab';
import { PianoTab } from './components/PianoTab';
import { SequencerGrid } from './components/SequencerGrid';
import { ChannelRack } from './components/ChannelRack';
import { PianoRoll } from './components/PianoRoll';
import { Mixer } from './components/Mixer';
import { AutomationEditor } from './components/AutomationEditor';
import { Guide } from './components/Guide';
import { Arranger, type ExportTarget } from './components/Arranger';
import { renderToWav } from './audio/render';
import { downloadBlob } from './utils/download';
import { safeFilename } from './utils/filename';
import { useAudio } from './audio/useAudio';
import { usePlayer } from './player/usePlayer';
import { appReducer, type AppState, type TrackPatch } from './state/appState';
import {
  downloadState, deserializeState, loadPersisted, type PersistedState,
} from './state/persistence';
import { useAutosave } from './state/useAutosave';
import {
  selectAudibleTracks, selectPlayback, selectSequencerSource, selectSteps, selectStudioSource,
  selectTrackEnabled, type EditorMode,
} from './state/selectors';
import { buildTrackKindMap } from './player/playback';
import { TICKS_PER_SIXTEENTH, ticksPerBar } from './core/time';
import { compileArrangement } from './core/arrange';
import {
  TRACK_DEFAULTS, type AutomationPoint, type AutomationTarget, type Clip, type TimelineEvent,
  type TrackKind,
} from './core/model';
import { createManualPattern, createTrack } from './core/project';
import { createId } from './core/ids';
import type { InstrumentName } from './audio/engine';

type Tab = 'studio' | 'sequencer' | 'arrange' | 'editor' | 'mixer' | 'guitar' | 'drums' | 'bass' | 'piano' | 'guide';

const TAB_LABELS: Record<Tab, string> = {
  studio: 'Студия',
  sequencer: 'Секвенсор',
  arrange: 'Арранжер',
  editor: 'Piano roll',
  mixer: 'Микшер',
  guitar: 'Гитара',
  bass: 'Бас',
  drums: 'Ударные',
  piano: 'Пианино',
  guide: 'Справка',
};

const STEM_LABELS: Record<InstrumentName, string> = {
  guitar: 'гитара',
  drums: 'ударные',
  bass: 'бас',
  piano: 'пианино',
};

/** Безопасное имя файла из названия проекта. */
function wavFilename(projectName: string, target: ExportTarget): string {
  const base = safeFilename(projectName, 'guitar-player', 40);
  const suffix = target === 'mix' ? 'mix' : target;
  return `${base}-${suffix}-${new Date().toISOString().slice(0, 10)}.wav`;
}

/** Дорожки, которые редактируются в piano roll. */
function isPianoRollKind(kind: TrackKind): boolean {
  return kind === 'bass' || kind === 'piano' || kind === 'drums';
}

function initialState(persisted: PersistedState): AppState {
  return { project: persisted.project, transport: persisted.transport };
}

/** Не перехватываем горячие клавиши у полей ввода. */
function isEditableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || element.isContentEditable;
}

export function App() {
  const initial = useMemo(() => loadPersisted(), []);
  const [state, dispatch] = useReducer(appReducer, initial, initialState);
  const { project, transport } = state;

  const [activeTab, setActiveTab] = useState<Tab>('studio');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState<ExportTarget | null>(null);

  const studio = selectStudioSource(project);
  const sequencer = selectSequencerSource(project);

  const [viewedChord, setViewedChord] = useState(studio.progression[0] ?? 'C');
  const [viewedRowIdx, setViewedRowIdx] = useState(0);

  const enabled = useMemo(() => ({
    guitar: selectTrackEnabled(project, 'guitar'),
    drums: selectTrackEnabled(project, 'drums'),
    bass: selectTrackEnabled(project, 'bass'),
    piano: selectTrackEnabled(project, 'piano'),
  }), [project]);

  const mode: EditorMode = activeTab === 'sequencer'
    ? 'sequencer'
    : activeTab === 'arrange'
      ? 'arrange'
      : activeTab === 'editor'
        ? 'manual'
        : 'studio';

  const steps = useMemo(() => selectSteps(project, mode), [project, mode]);
  const trackKinds = useMemo(() => buildTrackKindMap(project.tracks), [project.tracks]);
  const audible = useMemo(() => selectAudibleTracks(project), [project]);

  const manualPatternList = useMemo(
    () => project.patterns.filter(pattern => pattern.source.type === 'manual'),
    [project.patterns]
  );
  const [manualPatternId, setManualPatternId] = useState<string | null>(null);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const activeManualPattern = manualPatternList.find(pattern => pattern.id === manualPatternId)
    ?? manualPatternList[0]
    ?? null;
  const activeManualId = activeManualPattern?.id ?? null;
  const pianoRollTrack = project.tracks.find(
    track => track.id === selectedTrackId && isPianoRollKind(track.kind)
  )
    ?? project.tracks.find(track => track.kind === 'piano')
    ?? project.tracks.find(track => track.kind === 'bass')
    ?? project.tracks.find(track => track.kind === 'drums');

  const playback = useMemo(
    () => selectPlayback(project, mode, activeManualId ?? undefined),
    [project, mode, activeManualId]
  );

  const audio = useAudio(initial.audio);
  const player = usePlayer(
    playback.events,
    playback.lengthTicks,
    trackKinds,
    enabled,
    audible,
    audio,
    project.bpm, transport.loop, project.swing, transport.countIn,
    ticksPerBar(project.timeSignature),
    project.automation,
  );

  const {
    setBpm: playerSetBpm,
    setSwing: playerSetSwing,
    setLoop: playerSetLoop,
    setCountIn: playerSetCountIn,
  } = player;
  const { setVolume: audioSetVolume } = audio;
  const { setPan: audioSetPan } = audio;
  const { getSettings: getAudioSettings } = audio;

  const currentState = useCallback((): PersistedState => ({
    version: 2,
    project,
    transport,
    audio: getAudioSettings(),
  }), [project, transport, getAudioSettings]);
  const persistedState = useMemo(() => currentState(), [currentState]);
  const saveStatus = useAutosave(persistedState);

  const setTranspose = useCallback((value: number) => {
    dispatch({ type: 'project/patch', patch: { transpose: clampTranspose(value) } });
  }, []);

  const handleBpmChange = useCallback((value: number) => {
    dispatch({ type: 'project/patch', patch: { bpm: value } });
    playerSetBpm(value);
  }, [playerSetBpm]);

  const handleSwingChange = useCallback((value: number) => {
    dispatch({ type: 'project/patch', patch: { swing: value } });
    playerSetSwing(value);
  }, [playerSetSwing]);

  const handleLoopChange = useCallback((value: boolean) => {
    dispatch({ type: 'transport/patch', patch: { loop: value } });
    playerSetLoop(value);
  }, [playerSetLoop]);

  const handleCountInChange = useCallback((value: boolean) => {
    dispatch({ type: 'transport/patch', patch: { countIn: value } });
    playerSetCountIn(value);
  }, [playerSetCountIn]);

  const handleVolumeChange = useCallback((instrument: InstrumentName, value: number) => {
    audioSetVolume(instrument, value);
    dispatch({ type: 'track/volume', kind: instrument, volume: value });
  }, [audioSetVolume]);

  const handleAddManualPattern = useCallback(() => {
    const pattern = createManualPattern(
      `Паттерн ${manualPatternList.length + 1}`,
      2 * ticksPerBar(project.timeSignature)
    );
    dispatch({ type: 'pattern/add', pattern });
    setManualPatternId(pattern.id);
  }, [manualPatternList.length, project.timeSignature]);

  const handleRemoveManualPattern = useCallback((patternId: string) => {
    dispatch({ type: 'pattern/remove', patternId });
    setManualPatternId(current => (current === patternId ? null : current));
  }, []);

  const handleAddTrack = useCallback((kind: TrackKind) => {
    const sameKind = project.tracks.filter(track => track.kind === kind);
    const base = createTrack(kind);
    const track = sameKind.length === 0
      ? base
      : { ...base, name: `${TRACK_DEFAULTS[kind].name} ${sameKind.length + 1}` };
    dispatch({ type: 'track/add', track });
    setSelectedTrackId(track.id);
  }, [project.tracks]);

  const handleRemoveTrack = useCallback((trackId: string) => {
    dispatch({ type: 'track/remove', trackId });
    setSelectedTrackId(current => (current === trackId ? null : current));
  }, []);

  const handlePatchTrack = useCallback((trackId: string, patch: TrackPatch) => {
    dispatch({ type: 'track/patch', trackId, patch });
  }, []);

  const handleTrackVolume = useCallback((trackId: string, value: number) => {
    const track = project.tracks.find(item => item.id === trackId);
    dispatch({ type: 'track/patch', trackId, patch: { volume: value } });
    if (track) audioSetVolume(track.kind, value);
  }, [project.tracks, audioSetVolume]);

  const handleAutomationSet = useCallback((
    kind: TrackKind,
    target: AutomationTarget,
    points: AutomationPoint[]
  ) => {
    dispatch({ type: 'automation/set', kind, target, points });
  }, []);

  const handleAutomationClear = useCallback((kind: TrackKind, target: AutomationTarget) => {
    dispatch({ type: 'automation/clear', kind, target });
  }, []);

  const handleMixPan = useCallback((kind: TrackKind, value: number) => {
    dispatch({ type: 'track/pan', kind, pan: value });
    audioSetPan(kind, value);
  }, [audioSetPan]);

  const handleMixMute = useCallback((kind: TrackKind, muted: boolean) => {
    dispatch({ type: 'track/muted', kind, muted });
  }, []);

  const handleMixSolo = useCallback((kind: TrackKind, solo: boolean) => {
    dispatch({ type: 'track/solo', kind, solo });
  }, []);

  const handleAddClip = useCallback((patternId: string) => {
    const pattern = project.patterns.find(item => item.id === patternId);
    if (!pattern) return;
    // Новый клип встаёт в конец своей дорожки, чтобы не перекрывать старые.
    const laneEnd = project.clips
      .filter(clip => clip.patternId === patternId)
      .reduce((max, clip) => Math.max(max, clip.startTick + clip.lengthTicks), 0);
    dispatch({
      type: 'clip/add',
      clip: {
        id: createId('clip'),
        patternId,
        startTick: laneEnd,
        lengthTicks: Math.max(TICKS_PER_SIXTEENTH, Math.round(pattern.lengthTicks)),
        muted: false,
      },
    });
  }, [project.patterns, project.clips]);

  const handlePatchClip = useCallback((
    clipId: string,
    patch: Partial<Pick<Clip, 'startTick' | 'lengthTicks' | 'muted' | 'patternId'>>
  ) => {
    dispatch({ type: 'clip/patch', clipId, patch });
  }, []);

  const handleRemoveClip = useCallback((clipId: string) => {
    dispatch({ type: 'clips/remove', clipIds: [clipId] });
  }, []);

  const handleExportWav = useCallback(async (target: ExportTarget) => {
    if (exporting) return;
    if (project.clips.length === 0) {
      setNotice('Сначала добавьте клипы в арранжер');
      return;
    }
    setExporting(target);
    try {
      const song = compileArrangement(project);
      const lengthTicks = Math.max(ticksPerBar(project.timeSignature), song.lengthTicks);
      const blob = await renderToWav({
        project: { bpm: project.bpm, swing: project.swing },
        audio: getAudioSettings(),
        events: song.events,
        lengthTicks,
        trackKinds,
        audible,
        enabled,
        soloInstrument: target === 'mix' ? undefined : target,
        automation: project.automation,
      });
      downloadBlob(blob, wavFilename(project.name, target));
      setNotice(target === 'mix'
        ? 'WAV микса сохранён'
        : `WAV (${STEM_LABELS[target]}) сохранён`);
    } catch (error) {
      console.error('Не удалось экспортировать WAV:', error);
      setNotice('Не удалось создать WAV');
    } finally {
      setExporting(null);
    }
  }, [
    exporting, project, getAudioSettings, trackKinds, audible, enabled,
  ]);

  // Глобальные горячие клавиши: пробел — играть/стоп,
  // Ctrl+S — сохранить проект в файл, Ctrl+Shift+E — экспорт WAV микса.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;

      if (event.code === 'Space' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        if (player.isPlaying) player.stop();
        else void player.toggle();
        return;
      }

      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 's' && !event.shiftKey) {
        event.preventDefault();
        downloadState(currentState());
        setNotice('Проект сохранён в файл');
      } else if (key === 'e' && event.shiftKey) {
        event.preventDefault();
        void handleExportWav('mix');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [player, currentState, handleExportWav]);

  const handleNoteUpsert = useCallback((event: TimelineEvent) => {
    if (!activeManualId) return;
    dispatch({ type: 'manual/note', patternId: activeManualId, event });
  }, [activeManualId]);

  const handleNotesUpsert = useCallback((events: TimelineEvent[]) => {
    if (!activeManualId || events.length === 0) return;
    dispatch({ type: 'manual/notes', patternId: activeManualId, events });
  }, [activeManualId]);

  const handleNotesRemove = useCallback((eventIds: string[]) => {
    if (!activeManualId || eventIds.length === 0) return;
    dispatch({ type: 'manual/notes/remove', patternId: activeManualId, eventIds });
  }, [activeManualId]);

  const handleManualPatternPatch = useCallback((patch: { name?: string; lengthTicks?: number }) => {
    if (!activeManualId) return;
    dispatch({ type: 'pattern/patch', patternId: activeManualId, patch });
  }, [activeManualId]);

  // Undo/redo общий: работает на любой вкладке, кроме полей ввода.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || isEditableTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        dispatch({ type: event.shiftKey ? 'history/redo' : 'history/undo' });
      } else if (key === 'y') {
        event.preventDefault();
        dispatch({ type: 'history/redo' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Tap tempo меняет темп внутри плеера — переносим его в проект.
  useEffect(() => {
    if (player.bpm !== project.bpm) {
      dispatch({ type: 'project/patch', patch: { bpm: player.bpm } });
    }
  }, [player.bpm, project.bpm]);

  useEffect(() => {
    if (player.isPlaying) player.stop();
  }, [activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleImport = useCallback(async (file: File) => {
    try {
      const next = deserializeState(await file.text());
      player.stop();

      dispatch({ type: 'hydrate', state: { project: next.project, transport: next.transport } });

      const nextStudio = selectStudioSource(next.project);
      setViewedChord(nextStudio.progression[0] ?? 'C');
      setViewedRowIdx(0);

      playerSetBpm(next.project.bpm);
      playerSetSwing(next.project.swing);
      playerSetLoop(next.transport.loop);
      playerSetCountIn(next.transport.countIn);

      audio.setTone(next.audio.tone);
      audio.setEnabled(next.audio.enabled);
      audio.setHardness(next.audio.hardness);
      audio.setCapo(next.audio.capo);
      audio.setDrumKit(next.audio.drumKit);
      audio.setBassSound(next.audio.bassSound);
      audio.setPianoSound(next.audio.pianoSound);
      audio.setSampleSet(next.audio.sampleSet);
      audio.setMetronomeEnabled(next.audio.metronomeEnabled);
      (Object.keys(next.audio.volumes) as InstrumentName[]).forEach(instrument =>
        audio.setVolume(instrument, next.audio.volumes[instrument])
      );
      (Object.keys(next.audio.pans) as InstrumentName[]).forEach(instrument =>
        audio.setPan(instrument, next.audio.pans[instrument])
      );
      (Object.keys(next.audio.sends) as InstrumentName[]).forEach(instrument => {
        audio.setSend(instrument, 'reverb', next.audio.sends[instrument].reverb);
        audio.setSend(instrument, 'delay', next.audio.sends[instrument].delay);
      });
      (Object.keys(next.audio.eq) as InstrumentName[]).forEach(instrument => {
        audio.setEq(instrument, 'low', next.audio.eq[instrument].low);
        audio.setEq(instrument, 'mid', next.audio.eq[instrument].mid);
        audio.setEq(instrument, 'high', next.audio.eq[instrument].high);
      });
      (Object.keys(next.audio.effects) as InstrumentName[]).forEach(instrument => {
        audio.setEffect(instrument, 'drive', next.audio.effects[instrument].drive);
        audio.setEffect(instrument, 'chorus', next.audio.effects[instrument].chorus);
        audio.setEffect(instrument, 'filter', next.audio.effects[instrument].filter);
      });
      audio.setMasterVolume(next.audio.masterVolume);

      setNotice('Настройки импортированы');
    } catch (error) {
      console.error('Не удалось импортировать файл:', error);
      setNotice('Не удалось прочитать файл');
    }
  }, [
    audio, player, playerSetBpm, playerSetSwing, playerSetLoop, playerSetCountIn,
  ]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 2500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handlePlayToggle = () => {
    if (player.isPlaying) player.stop();
    else player.toggle();
  };

  const activeStep = player.isPlaying ? steps[player.currentGlobalIdx] : undefined;
  const displayChord = activeStep?.chord ?? transposeChord(viewedChord, project.transpose);
  const displayFrets = activeStep?.frets ?? chordShape(viewedChord, project.transpose);
  const currentLineId = activeStep?.lineId ?? 0;
  const currentStepInPattern = activeStep?.stepIdxInPattern ?? 0;

  const patternName = studio.rowPatterns[currentLineId] ?? studio.rowPatterns[0] ?? 'Четвёрка+';

  const handleTabClick = (tab: Tab) => {
    setActiveTab(tab);
    setIsMenuOpen(false);
    // Новый экран открывается с начала, а не с прокрутки предыдущего.
    window.scrollTo(0, 0);
    // Ссылка на раздел справки не должна оставаться в адресе другой вкладки.
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };

  const playerBarProps = {
    isPlaying: player.isPlaying,
    onToggle: handlePlayToggle,
    bpm: project.bpm,
    onBpmChange: handleBpmChange,
    onTapTempo: player.tapTempo,
    loop: transport.loop,
    onLoopChange: handleLoopChange,
    hardness: audio.hardness,
    onHardnessChange: audio.setHardness,
    swing: project.swing,
    onSwingChange: handleSwingChange,
    countIn: transport.countIn,
    onCountInChange: handleCountInChange,
    transpose: project.transpose,
    onTransposeChange: setTranspose,
    metronomeEnabled: audio.metronomeEnabled,
    onMetronomeChange: audio.setMetronomeEnabled,
    drumPattern: studio.drumPattern,
    onDrumPatternChange: (value: string) =>
      dispatch({ type: 'studio/patch', patch: { drumPattern: value } }),
    guitarEnabled: enabled.guitar,
    onGuitarChange: (value: boolean) =>
      dispatch({ type: 'track/muted', kind: 'guitar', muted: !value }),
    drumsEnabled: enabled.drums,
    onDrumsChange: (value: boolean) =>
      dispatch({ type: 'track/muted', kind: 'drums', muted: !value }),
    bassPattern: studio.bassPattern,
    onBassPatternChange: (value: string) =>
      dispatch({ type: 'studio/patch', patch: { bassPattern: value } }),
    bassEnabled: enabled.bass,
    onBassChange: (value: boolean) =>
      dispatch({ type: 'track/muted', kind: 'bass', muted: !value }),
    pianoPattern: studio.pianoPattern,
    onPianoPatternChange: (value: string) =>
      dispatch({ type: 'studio/patch', patch: { pianoPattern: value } }),
    pianoEnabled: enabled.piano,
    onPianoChange: (value: boolean) =>
      dispatch({ type: 'track/muted', kind: 'piano', muted: !value }),
    sampleSet: audio.sampleSet,
    onSampleSetChange: audio.setSampleSet,
    drumKit: audio.drumKit,
    onDrumKitChange: audio.setDrumKit,
    bassSound: audio.bassSound,
    onBassSoundChange: audio.setBassSound,
    pianoSound: audio.pianoSound,
    onPianoSoundChange: audio.setPianoSound,
    volumes: audio.volumes,
    onVolumeChange: handleVolumeChange,
    onExport: () => downloadState(currentState()),
    onImport: handleImport,
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-container">
          <div className="header-title">
            <h1>Guitar Player</h1>
            <span className="header-tab-badge">{TAB_LABELS[activeTab]}</span>
          </div>
          <div className="header-status">
            <span
              className={'save-badge ' + saveStatus}
              title={saveStatus === 'error'
                ? 'Браузер не дал сохранить проект — выгрузите его в файл'
                : 'Проект автоматически сохраняется в браузере'}
            >
              {saveStatus === 'saving' ? '… сохранение' : saveStatus === 'error' ? '⚠ не сохранено' : '✓ сохранено'}
            </span>
            {notice && <span className="notice">{notice}</span>}
            <button className="burger-btn" onClick={() => setIsMenuOpen(!isMenuOpen)}>
              ☰ Разделы
            </button>
          </div>
        </div>

        <nav className={`main-tabs ${isMenuOpen ? 'open' : ''}`} aria-label="Разделы приложения">
          <div className="tab-group">
            <span className="tab-group-label">Паттерны</span>
            <div className="tab-group-items">
              <button className={'main-tab' + (activeTab === 'studio' ? ' active' : '')} onClick={() => handleTabClick('studio')}>🎛 Студия</button>
              <button className={'main-tab' + (activeTab === 'sequencer' ? ' active' : '')} onClick={() => handleTabClick('sequencer')}>🎹 Секвенсор</button>
            </div>
          </div>

          <div className="tab-group">
            <span className="tab-group-label">Трек</span>
            <div className="tab-group-items">
              <button className={'main-tab' + (activeTab === 'arrange' ? ' active' : '')} onClick={() => handleTabClick('arrange')}>🎞 Арранжер</button>
              <button className={'main-tab' + (activeTab === 'editor' ? ' active' : '')} onClick={() => handleTabClick('editor')}>✏ Piano roll</button>
              <button className={'main-tab' + (activeTab === 'mixer' ? ' active' : '')} onClick={() => handleTabClick('mixer')}>🎚 Микшер</button>
            </div>
          </div>

          <div className="tab-group">
            <span className="tab-group-label">Инструменты</span>
            <div className="tab-group-items">
              <button className={'main-tab' + (activeTab === 'guitar' ? ' active' : '')} onClick={() => handleTabClick('guitar')}>🎸 Гитара</button>
              <button className={'main-tab' + (activeTab === 'bass' ? ' active' : '')} onClick={() => handleTabClick('bass')}>🎸 Бас</button>
              <button className={'main-tab' + (activeTab === 'drums' ? ' active' : '')} onClick={() => handleTabClick('drums')}>🥁 Ударные</button>
              <button className={'main-tab' + (activeTab === 'piano' ? ' active' : '')} onClick={() => handleTabClick('piano')}>🎹 Пианино</button>
            </div>
          </div>

          <div className="tab-group">
            <span className="tab-group-label">Помощь</span>
            <div className="tab-group-items">
              <button className={'main-tab' + (activeTab === 'guide' ? ' active' : '')} onClick={() => handleTabClick('guide')}>❓ Справка</button>
            </div>
          </div>
        </nav>
      </header>

      {activeTab === 'studio' && (
        <>
          {project.clips.length === 0 && (
            <div className="guide-banner">
              <span>Впервые здесь? В справке — пять шагов до первого трека.</span>
              <button type="button" onClick={() => handleTabClick('guide')}>
                ❓ Открыть справку
              </button>
            </div>
          )}
          <div className="board">
            <ChordDiagram name={displayChord} frets={displayFrets} />
          </div>
          <PlayerBar {...playerBarProps} />
          <PatternView
            pattern={STRUM_PATTERNS[patternName] ?? []}
            currentStep={currentStepInPattern}
            isPlaying={player.isPlaying}
          />

          <div className="mobile-scroll-wrapper">
            <ProgressionTable
              progression={studio.progression}
              rowPatterns={studio.rowPatterns}
              transpose={project.transpose}
              onChange={(chords, patterns) =>
                dispatch({ type: 'studio/patch', patch: { progression: chords, rowPatterns: patterns } })
              }
              highlightRowIdx={player.isPlaying ? currentLineId : viewedRowIdx}
              isPlaying={player.isPlaying}
              onRowClick={(idx) => { setViewedRowIdx(idx); setViewedChord(studio.progression[idx]); }}
            />
          </div>
        </>
      )}

      {activeTab === 'sequencer' && (
        <>
          <PlayerBar {...playerBarProps} hidePatterns />
          <SequencerGrid
            grid={sequencer.grid} onChange={(grid) => dispatch({ type: 'sequencer/patch', patch: { grid } })}
            currentStep={player.currentGlobalIdx} isPlaying={player.isPlaying}
            gridLength={sequencer.gridLength}
            onLengthChange={(length) => dispatch({ type: 'sequencer/patch', patch: { gridLength: length } })}
            transpose={project.transpose}
          />
        </>
      )}

      {activeTab === 'arrange' && (
        <>
          <PlayerBar {...playerBarProps} hidePatterns />
          <Arranger
            patterns={project.patterns}
            clips={project.clips}
            timeSignature={project.timeSignature}
            currentTick={player.currentTick}
            isPlaying={player.isPlaying}
            exporting={exporting !== null}
            onAddClip={handleAddClip}
            onPatchClip={handlePatchClip}
            onRemoveClip={handleRemoveClip}
            onExport={handleExportWav}
          />
          <AutomationEditor
            automation={project.automation}
            spanTicks={playback.lengthTicks}
            currentTick={player.currentTick}
            isPlaying={player.isPlaying}
            timeSignature={project.timeSignature}
            onSetPoints={handleAutomationSet}
            onClear={handleAutomationClear}
          />
        </>
      )}

      {activeTab === 'editor' && (
        <>
          <PlayerBar {...playerBarProps} hidePatterns />
          <ChannelRack
            tracks={project.tracks}
            patterns={manualPatternList}
            selectedPatternId={activeManualId}
            selectedTrackId={pianoRollTrack?.id ?? null}
            onSelectPattern={setManualPatternId}
            onAddPattern={handleAddManualPattern}
            onRemovePattern={handleRemoveManualPattern}
            onSelectTrack={setSelectedTrackId}
            onAddTrack={handleAddTrack}
            onRemoveTrack={handleRemoveTrack}
            onPatchTrack={handlePatchTrack}
            onVolume={handleTrackVolume}
          />
          {activeManualPattern ? (
            <PianoRoll
              pattern={activeManualPattern}
              track={pianoRollTrack}
              tracks={project.tracks}
              timeSignature={project.timeSignature}
              currentTick={player.currentTick}
              isPlaying={player.isPlaying}
              onSelectTrack={setSelectedTrackId}
              onUpsert={handleNoteUpsert}
              onUpsertMany={handleNotesUpsert}
              onRemoveMany={handleNotesRemove}
              onPatchPattern={handleManualPatternPatch}
            />
          ) : (
            <div className="pr-empty">
              Нет ручных паттернов — создайте первый кнопкой «+ Паттерн».
            </div>
          )}
        </>
      )}

      {activeTab === 'mixer' && (
        <>
          <PlayerBar {...playerBarProps} hidePatterns />
          <Mixer
            tracks={project.tracks}
            audio={audio}
            isPlaying={player.isPlaying}
            onVolume={handleVolumeChange}
            onPan={handleMixPan}
            onToggleMute={handleMixMute}
            onToggleSolo={handleMixSolo}
          />
          <AutomationEditor
            automation={project.automation}
            spanTicks={playback.lengthTicks}
            currentTick={player.currentTick}
            isPlaying={player.isPlaying}
            timeSignature={project.timeSignature}
            onSetPoints={handleAutomationSet}
            onClear={handleAutomationClear}
          />
        </>
      )}

      {activeTab === 'guide' && <Guide onNavigate={handleTabClick} />}

      {activeTab === 'guitar' && <GuitarTab displayChord={viewedChord} setDisplayChord={setViewedChord} transpose={project.transpose} audio={audio} />}
      {activeTab === 'drums' && <DrumsTab audio={audio} />}
      {activeTab === 'bass' && <BassTab transpose={project.transpose} audio={audio} />}
      {activeTab === 'piano' && <PianoTab displayChord={viewedChord} setDisplayChord={setViewedChord} transpose={project.transpose} audio={audio} />}
    </div>
  );
}
