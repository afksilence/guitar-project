import { useRef } from 'react';
import { DRUM_PATTERNS } from '../data/drums';
import { BASS_PATTERNS } from '../data/bass';
import { PIANO_PATTERNS } from '../data/piano';
import { useSamplerStatus } from '../audio/useSamplerStatus';
import { BASS_SOUNDS, DRUM_KITS, PIANO_SOUNDS, SAMPLE_SETS } from '../audio/sounds';
import { clampTranspose, formatTranspose } from '../data/chords';
import type {
  BassSoundName, DrumKitName, InstrumentName, PianoSoundName, SampleSetName,
} from '../audio/engine';

interface Props {
  isPlaying: boolean;
  onToggle: () => void;
  bpm: number;
  onBpmChange: (v: number) => void;
  onTapTempo: () => void;
  loop: boolean;
  onLoopChange: (v: boolean) => void;
  hardness: number;
  onHardnessChange: (v: number) => void;
  swing: number;
  onSwingChange: (v: number) => void;
  countIn: boolean;
  onCountInChange: (v: boolean) => void;
  transpose: number;
  onTransposeChange: (v: number) => void;
  metronomeEnabled: boolean;
  onMetronomeChange: (v: boolean) => void;

  drumPattern: string;
  onDrumPatternChange: (v: string) => void;

  guitarEnabled: boolean;
  onGuitarChange: (v: boolean) => void;
  drumsEnabled: boolean;
  onDrumsChange: (v: boolean) => void;

  bassPattern: string;
  onBassPatternChange: (v: string) => void;
  bassEnabled: boolean;
  onBassChange: (v: boolean) => void;

  pianoPattern: string;
  onPianoPatternChange: (v: string) => void;
  pianoEnabled: boolean;
  onPianoChange: (v: boolean) => void;

  hidePatterns?: boolean;

  sampleSet: SampleSetName;
  onSampleSetChange: (v: SampleSetName) => void;

  drumKit: DrumKitName;
  onDrumKitChange: (v: DrumKitName) => void;
  bassSound: BassSoundName;
  onBassSoundChange: (v: BassSoundName) => void;
  pianoSound: PianoSoundName;
  onPianoSoundChange: (v: PianoSoundName) => void;

  volumes: Record<InstrumentName, number>;
  onVolumeChange: (inst: InstrumentName, val: number) => void;

  onExport: () => void;
  onImport: (file: File) => void;
}

const TRANSPOSE_VALUES = Array.from({ length: 25 }, (_, i) => i - 12);

function hardnessLabel(h: number): string {
  if (h < 25) return 'Нежно';
  if (h < 50) return 'Мягко';
  if (h < 75) return 'Средне';
  return 'Жёстко';
}

export function PlayerBar({
  isPlaying, onToggle,
  bpm, onBpmChange, onTapTempo,
  loop, onLoopChange,
  hardness, onHardnessChange,
  swing, onSwingChange,
  countIn, onCountInChange,
  transpose, onTransposeChange,
  metronomeEnabled, onMetronomeChange,
  drumPattern, onDrumPatternChange,
  guitarEnabled, onGuitarChange,
  drumsEnabled, onDrumsChange,
  bassPattern, onBassPatternChange,
  bassEnabled, onBassChange,
  pianoPattern, onPianoPatternChange,
  pianoEnabled, onPianoChange,
  sampleSet, onSampleSetChange,
  drumKit, onDrumKitChange,
  bassSound, onBassSoundChange,
  pianoSound, onPianoSoundChange,
  volumes, onVolumeChange,
  hidePatterns = false,
  onExport, onImport,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { status, set: loadedSet } = useSamplerStatus();

  const statusLabel = status === 'loading'
    ? '⏳ Гитара загружается…'
    : status === 'error'
      ? '⚠ Сэмплы гитары не найдены'
      : `✓ ${loadedSet === 'steel' ? 'Сталь' : 'Нейлон'} готова`;

  const soundSelect = (inst: InstrumentName) => {
    if (inst === 'guitar') {
      return { value: sampleSet, options: SAMPLE_SETS, change: (v: string) => onSampleSetChange(v as SampleSetName) };
    }
    if (inst === 'drums') {
      return { value: drumKit, options: DRUM_KITS, change: (v: string) => onDrumKitChange(v as DrumKitName) };
    }
    if (inst === 'bass') {
      return { value: bassSound, options: BASS_SOUNDS, change: (v: string) => onBassSoundChange(v as BassSoundName) };
    }
    if (inst === 'piano') {
      return { value: pianoSound, options: PIANO_SOUNDS, change: (v: string) => onPianoSoundChange(v as PianoSoundName) };
    }
    return null;
  };

  return (
    <div className="play-bar">

      {/* ВЕРХНИЙ РЯД */}
      <div className="player-top-row">
        <button className={'play-btn' + (isPlaying ? ' playing' : '')} onClick={onToggle}>
          {isPlaying ? '■ Stop' : '▶ Play'}
        </button>

        <div className="tempo-control compact">
          <span>Темп: <b>{bpm}</b> BPM</span>
          <div className="tempo-line">
            <input type="range" min={50} max={180} value={bpm} onChange={(e) => onBpmChange(+e.target.value)} />
            <button className="mini-btn tap-btn" onClick={onTapTempo} title="Нажмите в такт">Tap</button>
          </div>
        </div>

        <div className="tempo-control compact">
          <span>Жёсткость: <b>{hardnessLabel(hardness)}</b></span>
          <input type="range" min={0} max={100} value={hardness} onChange={(e) => onHardnessChange(+e.target.value)} />
        </div>

        <div className="tempo-control compact">
          <span>Свинг: <b>{swing}%</b></span>
          <input type="range" min={0} max={50} value={swing} onChange={(e) => onSwingChange(+e.target.value)} />
        </div>

        <div className="tempo-control compact transpose-control" title="Транспонирует всю прогрессию и звук">
          <span>Тон: <b>{formatTranspose(transpose)}</b></span>
          <div className="tempo-line">
            <button
              className="mini-btn"
              disabled={transpose <= -12}
              onClick={() => onTransposeChange(clampTranspose(transpose - 1))}
            >−</button>
            <select value={transpose} onChange={(e) => onTransposeChange(+e.target.value)}>
              {TRANSPOSE_VALUES.map(v => (
                <option key={v} value={v}>{formatTranspose(v)}</option>
              ))}
            </select>
            <button
              className="mini-btn"
              disabled={transpose >= 12}
              onClick={() => onTransposeChange(clampTranspose(transpose + 1))}
            >+</button>
          </div>
        </div>

        <label className="loop-label">
          <input type="checkbox" checked={metronomeEnabled} onChange={(e) => onMetronomeChange(e.target.checked)} /> Метроном
        </label>
        <label className="loop-label">
          <input type="checkbox" checked={countIn} onChange={(e) => onCountInChange(e.target.checked)} /> Count-in
        </label>
        <label className="loop-label">
          <input type="checkbox" checked={loop} onChange={(e) => onLoopChange(e.target.checked)} /> 🔁 Повтор
        </label>
      </div>

      {/* СРЕДНИЙ РЯД */}
      {!hidePatterns && (
        <div className="player-patterns-row">
          <div className="tempo-control">
            <span>Барабаны</span>
            <select value={drumPattern} onChange={(e) => onDrumPatternChange(e.target.value)}>
              {Object.keys(DRUM_PATTERNS).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="tempo-control">
            <span>Бас</span>
            <select value={bassPattern} onChange={(e) => onBassPatternChange(e.target.value)}>
              {Object.keys(BASS_PATTERNS).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="tempo-control">
            <span>Пианино</span>
            <select value={pianoPattern} onChange={(e) => onPianoPatternChange(e.target.value)}>
              {Object.keys(PIANO_PATTERNS).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>
      )}

      {/* НИЖНИЙ РЯД: Микшер */}
      <div className="mixer-grid">
        <div className="mixer-channels">
          {[
            { id: 'guitar', label: '🎸 Гитара', color: '#ffb020' },
            { id: 'bass', label: '🎸 Бас', color: '#3498db' },
            { id: 'drums', label: '🥁 Барабаны', color: '#e74c3c' },
            { id: 'piano', label: '🎹 Пианино', color: '#2ecc71' },
          ].map(inst => {
            const sound = soundSelect(inst.id as InstrumentName);
            return (
              <div key={inst.id} className="mixer-channel">
                <label className="mixer-channel__label">
                  <input
                    type="checkbox"
                    checked={inst.id === 'guitar' ? guitarEnabled : inst.id === 'bass' ? bassEnabled : inst.id === 'drums' ? drumsEnabled : pianoEnabled}
                    onChange={(e) => {
                      const fn = inst.id === 'guitar' ? onGuitarChange : inst.id === 'bass' ? onBassChange : inst.id === 'drums' ? onDrumsChange : onPianoChange;
                      fn(e.target.checked);
                    }}
                  />
                  {inst.label}
                </label>
                <input
                  type="range" min="0" max="100"
                  value={volumes[inst.id as InstrumentName]}
                  onChange={(e) => onVolumeChange(inst.id as InstrumentName, +e.target.value)}
                  style={{ accentColor: inst.color }}
                />
                {sound && (
                  <select
                    className="mixer-sound-select"
                    title={inst.id === 'guitar' ? 'Звук гитары' : 'Тембр'}
                    value={sound.value}
                    onChange={(e) => sound.change(e.target.value)}
                  >
                    {sound.options.map(option => (
                      <option key={option.id} value={option.id}>{option.label}</option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Файлы и состояние сэмплов */}
      <div className="file-row">
        <button className="sound-btn" onClick={onExport}>⬆ Экспорт</button>
        <button className="sound-btn" onClick={() => fileRef.current?.click()}>⬇ Импорт</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImport(file);
            e.target.value = '';
          }}
        />
        <span className={'sampler-badge ' + status}>{statusLabel}</span>
      </div>
    </div>
  );
}
