import { CHORDS, getBassFreq, transposeChord } from '../data/chords';
import { useAudio } from '../audio/useAudio';
import { PIANO_SOUNDS } from '../audio/sounds';
import type { PianoSoundName } from '../audio/engine';

interface Props {
  displayChord: string;
  setDisplayChord: (val: string) => void;
  transpose: number;
  audio: ReturnType<typeof useAudio>;
}

export function PianoTab({ displayChord, setDisplayChord, transpose, audio }: Props) {
  const handleClick = (name: string) => {
    setDisplayChord(name);
    const freq = getBassFreq(transposeChord(name, transpose)) * 2;
    audio.playPiano(freq, 1.2);
  };

  return (
    <div className="instrument-tab">
      <h2 style={{ textAlign: 'center', color: 'var(--muted)', marginBottom: '10px' }}>
        🎹 Пианино / Синтезатор
      </h2>
      <label className="tempo-control compact tab-sound-select">
        <span>Звук пианино</span>
        <select
          value={audio.pianoSound}
          onChange={(e) => audio.setPianoSound(e.target.value as PianoSoundName)}
        >
          {PIANO_SOUNDS.map(sound => <option key={sound.id} value={sound.id}>{sound.label}</option>)}
        </select>
      </label>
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