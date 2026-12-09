import { useEffect, useState } from 'react';
import type { Track } from '../core/model';
import { TRACK_DEFAULTS } from '../core/model';
import type { useAudio } from '../audio/useAudio';
import type { ChannelEffects, ChannelEq, ChannelSends, InstrumentName } from '../audio/types';

type AudioApi = ReturnType<typeof useAudio>;

interface Props {
  tracks: Track[];
  audio: AudioApi;
  isPlaying: boolean;
  onVolume: (kind: InstrumentName, value: number) => void;
  onPan: (kind: InstrumentName, value: number) => void;
  onToggleMute: (kind: InstrumentName, muted: boolean) => void;
  onToggleSolo: (kind: InstrumentName, solo: boolean) => void;
}

const BUSES: InstrumentName[] = ['guitar', 'drums', 'bass', 'piano'];
const EQ_BANDS: Array<{ id: keyof ChannelEq; label: string }> = [
  { id: 'low', label: 'НЧ' },
  { id: 'mid', label: 'СЧ' },
  { id: 'high', label: 'ВЧ' },
];
const SENDS: Array<{ id: keyof ChannelSends; label: string }> = [
  { id: 'reverb', label: 'Reverb' },
  { id: 'delay', label: 'Delay' },
];
const EFFECTS: Array<{ id: keyof ChannelEffects; label: string }> = [
  { id: 'drive', label: 'Drive' },
  { id: 'chorus', label: 'Chorus' },
  { id: 'filter', label: 'Filter' },
];

const EMPTY_LEVELS: Record<InstrumentName, number> = {
  guitar: 0,
  drums: 0,
  bass: 0,
  piano: 0,
};

function panLabel(pan: number): string {
  if (Math.abs(pan) < 0.02) return 'C';
  return pan < 0 ? `L${Math.round(-pan * 100)}` : `R${Math.round(pan * 100)}`;
}

/** Микшер: канальные стрипы инструментов, эффекты и мастер-шина. */
export function Mixer({
  tracks, audio, isPlaying, onVolume, onPan, onToggleMute, onToggleSolo,
}: Props) {
  const [levels, setLevels] = useState<Record<InstrumentName, number>>(EMPTY_LEVELS);
  const [masterLevel, setMasterLevel] = useState(0);
  const getLevels = audio.getLevels;
  const getMasterLevel = audio.getMasterLevel;

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setLevels(getLevels());
      setMasterLevel(getMasterLevel());
    }, 90);
    return () => window.clearInterval(timer);
  }, [getLevels, getMasterLevel, isPlaying]);

  const displayLevels = isPlaying ? levels : EMPTY_LEVELS;
  const displayMaster = isPlaying ? masterLevel : 0;

  return (
    <div className="mixer">
      <div className="mixer-head">
        <strong>Микшер</strong>
        <span className="mixer-hint">
          громкость, панорама, эффекты и мастер-шина
        </span>
      </div>

      <div className="mixer-strips">
        {BUSES.map(kind => {
          const busTracks = tracks.filter(track => track.kind === kind);
          const muted = busTracks.length > 0 && busTracks.every(track => track.muted);
          const solo = busTracks.some(track => track.solo);
          const pan = audio.pans[kind];
          const defaults = TRACK_DEFAULTS[kind];
          const level = Math.round(Math.min(1, displayLevels[kind]) * 100);

          return (
            <div
              key={kind}
              className={'mix-strip' + (muted ? ' muted' : '') + (solo ? ' solo' : '')}
            >
              <div className="mix-strip-top" style={{ background: defaults.color }}>
                <span className="mix-strip-name">{defaults.name}</span>
                <span className="mix-strip-count">
                  {busTracks.length > 1 ? `${busTracks.length} дор.` : 'канал'}
                </span>
              </div>

              <div className="mix-pan">
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={Math.round(pan * 100)}
                  title="Панорама"
                  style={{ accentColor: defaults.color }}
                  onChange={(e) => onPan(kind, +e.target.value / 100)}
                />
                <span className="mix-pan-label">{panLabel(pan)}</span>
              </div>

              <div className="mix-fader-row">
                <input
                  className="mix-fader"
                  type="range"
                  min={0}
                  max={100}
                  value={audio.volumes[kind]}
                  title="Громкость"
                  style={{ accentColor: defaults.color }}
                  onChange={(e) => onVolume(kind, +e.target.value)}
                />
                <div className="mix-meter" title="Уровень сигнала">
                  <div
                    className="mix-meter-fill"
                    style={{ height: `${level}%`, background: defaults.color }}
                  />
                </div>
                <span className="mix-volume">{audio.volumes[kind]}</span>
              </div>

              <div className="mix-flags">
                <button
                  className={'mix-flag' + (muted ? ' on mute' : '')}
                  title="Mute"
                  onClick={() => onToggleMute(kind, !muted)}
                >M</button>
                <button
                  className={'mix-flag' + (solo ? ' on solo' : '')}
                  title="Solo"
                  onClick={() => onToggleSolo(kind, !solo)}
                >S</button>
              </div>

              <div className="mix-sends">
                {SENDS.map(send => (
                  <label key={send.id} className="mix-mini">
                    <span>{send.label}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={audio.sends[kind][send.id]}
                      style={{ accentColor: defaults.color }}
                      onChange={(e) => audio.setSend(kind, send.id, +e.target.value)}
                    />
                    <b>{audio.sends[kind][send.id]}</b>
                  </label>
                ))}
              </div>

              <div className="mix-eq">
                {EQ_BANDS.map(band => (
                  <label key={band.id} className="mix-mini">
                    <span>{band.label}</span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      value={audio.eq[kind][band.id]}
                      style={{ accentColor: defaults.color }}
                      onChange={(e) => audio.setEq(kind, band.id, +e.target.value)}
                    />
                    <b>{audio.eq[kind][band.id] > 0 ? '+' : ''}{audio.eq[kind][band.id]}</b>
                  </label>
                ))}
              </div>

              <div className="mix-fx">
                <span className="mix-fx-title">Инсерт</span>
                {EFFECTS.map(effect => (
                  <label key={effect.id} className="mix-mini">
                    <span>{effect.label}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={audio.effects[kind][effect.id]}
                      style={{ accentColor: defaults.color }}
                      onChange={(e) => audio.setEffect(kind, effect.id, +e.target.value)}
                    />
                    <b>{audio.effects[kind][effect.id]}</b>
                  </label>
                ))}
              </div>
            </div>
          );
        })}

        <div className="mix-strip master">
          <div className="mix-strip-top master-top">
            <span className="mix-strip-name">Мастер</span>
            <span className="mix-strip-count">limiter</span>
          </div>

          <div className="mix-pan master-pan">
            <span>общая шина</span>
          </div>

          <div className="mix-fader-row">
            <input
              className="mix-fader"
              type="range"
              min={0}
              max={100}
              value={audio.masterVolume}
              title="Мастер-громкость"
              style={{ accentColor: 'var(--accent)' }}
              onChange={(e) => audio.setMasterVolume(+e.target.value)}
            />
            <div className="mix-meter" title="Уровень мастера">
              <div
                className="mix-meter-fill"
                style={{ height: `${Math.round(displayMaster * 100)}%`, background: 'var(--accent)' }}
              />
            </div>
            <span className="mix-volume">{audio.masterVolume}</span>
          </div>

          <div className="mix-master-note">
            Компрессор и лимитер −1 дБ защищают выход от перегруза.
          </div>
        </div>
      </div>

      <div className="mixer-note">
        Каналы соответствуют инструментам: все дорожки одного типа идут в свой канал.
        Настройки эффектов и мастера сохраняются вместе с проектом.
      </div>
    </div>
  );
}
