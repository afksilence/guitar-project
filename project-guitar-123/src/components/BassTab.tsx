import { ROOT_FREQS, transposeChord } from '../data/chords';
import { useAudio } from '../audio/useAudio';
import { BASS_SOUNDS } from '../audio/sounds';
import type { BassSoundName } from '../audio/engine';

interface Props {
  transpose: number;
  audio: ReturnType<typeof useAudio>;
}

export function BassTab({ transpose, audio }: Props) {
  const notes = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

  return (
    <div className="instrument-tab pads-layout">
      <h2 style={{ textAlign: 'center', color: 'var(--muted)', marginBottom: '20px' }}>
        🎸 Играй на басу
      </h2>
      <label className="tempo-control compact tab-sound-select">
        <span>Звук баса</span>
        <select
          value={audio.bassSound}
          onChange={(e) => audio.setBassSound(e.target.value as BassSoundName)}
        >
          {BASS_SOUNDS.map(sound => <option key={sound.id} value={sound.id}>{sound.label}</option>)}
        </select>
      </label>
      <div className="bass-grid">
        {notes.map((note) => (
          <button
            key={note}
            className="bass-pad"
            onClick={() => {
              const freq = ROOT_FREQS[transposeChord(note, transpose)];
              if (freq) audio.playBass(freq, 1.2);
            }}
          >
            {transposeChord(note, transpose)}
          </button>
        ))}
      </div>
    </div>
  );
}