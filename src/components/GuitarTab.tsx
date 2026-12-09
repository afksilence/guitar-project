import { CHORDS, chordShape, formatTranspose, transposeChord } from '../data/chords';
import { ChordDiagram } from './ChordDiagram';
import { useAudio } from '../audio/useAudio';
import { useSamplerStatus } from '../audio/useSamplerStatus';
import { SAMPLE_SETS } from '../audio/sounds';
import type { SampleSetName } from '../audio/engine';

interface Props {
  displayChord: string;
  setDisplayChord: (val: string) => void;
  transpose: number;
  audio: ReturnType<typeof useAudio>;
}

export function GuitarTab({ displayChord, setDisplayChord, transpose, audio }: Props) {
  const { status } = useSamplerStatus();
  const shownName = transposeChord(displayChord, transpose);
  const sounding = transposeChord(shownName, audio.capo);

  const handleClick = (name: string) => {
    setDisplayChord(name);
    audio.playStrum(chordShape(name, transpose), 'down', 1);
  };

  return (
    <div className="instrument-tab">
      <div className="board">
        <ChordDiagram name={shownName} frets={chordShape(displayChord, transpose)} />
        {transpose !== 0 && (
          <div className="capo-caption">Тон {formatTranspose(transpose)} → {shownName}</div>
        )}
        {audio.capo > 0 && (
          <div className="capo-caption">Капо {audio.capo} → звучит {sounding}</div>
        )}
      </div>

      <div className="guitar-settings">
        <label className="tempo-control compact">
          <span>Звук гитары</span>
          <select
            value={audio.sampleSet}
            onChange={(e) => audio.setSampleSet(e.target.value as SampleSetName)}
          >
            {SAMPLE_SETS.map(set => <option key={set.id} value={set.id}>{set.label}</option>)}
          </select>
        </label>

        <label className="tempo-control compact">
          <span>Капо: <b>{audio.capo}</b></span>
          <select value={audio.capo} onChange={(e) => audio.setCapo(+e.target.value)}>
            {Array.from({ length: 8 }, (_, i) => (
              <option key={i} value={i}>{i === 0 ? 'Нет' : `${i} лад`}</option>
            ))}
          </select>
        </label>

        {status === 'loading' && <span className="sampler-badge loading">⏳ Загрузка сэмплов…</span>}
        {status === 'error' && <span className="sampler-badge error">⚠ Сэмплы не найдены</span>}
      </div>

      <div className="chords">
        {Object.keys(CHORDS).map((name) => (
          <button
            key={name}
            className={'chord-btn' + (name === displayChord ? ' active' : '')}
            onClick={() => handleClick(name)}
          >
            {transposeChord(name, transpose)}
          </button>
        ))}
      </div>
    </div>
  );
}
