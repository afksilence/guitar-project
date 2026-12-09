import { useAudio } from '../audio/useAudio';
import { DRUM_KITS } from '../audio/sounds';
import type { DrumKitName } from '../audio/engine';

interface Props {
  audio: ReturnType<typeof useAudio>;
}

export function DrumsTab({ audio }: Props) {
  return (
    <div className="instrument-tab pads-layout">
      <h2 style={{ textAlign: 'center', color: 'var(--muted)', marginBottom: '20px' }}>
        🥁 Стучи по пэдам
      </h2>
      <label className="tempo-control compact tab-sound-select">
        <span>Набор ударных</span>
        <select
          value={audio.drumKit}
          onChange={(e) => audio.setDrumKit(e.target.value as DrumKitName)}
        >
          {DRUM_KITS.map(kit => <option key={kit.id} value={kit.id}>{kit.label}</option>)}
        </select>
      </label>
      <div className="pads-grid">
        <button className="drum-pad kick" onClick={() => audio.playKick(1.2)}>
          <span>Бочка</span>
          <small>Kick</small>
        </button>
        <button className="drum-pad snare" onClick={() => audio.playSnare(1.2)}>
          <span>Снейр</span>
          <small>Snare</small>
        </button>
        <button className="drum-pad hihat" onClick={() => audio.playHihat(1.0)}>
          <span>Хэт</span>
          <small>Hi-hat</small>
        </button>

        <button className="drum-pad tom" onClick={() => audio.playTom(1.2)}>
          <span>Том</span>
          <small>Tom</small>
        </button>
        <button className="drum-pad clap" onClick={() => audio.playClap(1.2)}>
          <span>Клэп</span>
          <small>Clap</small>
        </button>
        <button className="drum-pad crash" onClick={() => audio.playCrash(1.0)}>
          <span>Крэш</span>
          <small>Crash</small>
        </button>
      </div>
    </div>
  );
}