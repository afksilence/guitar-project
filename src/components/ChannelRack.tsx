import { useState } from 'react';
import type { Pattern, Track, TrackKind } from '../core/model';
import { TRACK_DEFAULTS } from '../core/model';
import type { TrackPatch } from '../state/appState';

interface Props {
  tracks: Track[];
  patterns: Pattern[];
  selectedPatternId: string | null;
  selectedTrackId: string | null;
  onSelectPattern: (id: string) => void;
  onAddPattern: () => void;
  onRemovePattern: (id: string) => void;
  onSelectTrack: (id: string) => void;
  onAddTrack: (kind: TrackKind) => void;
  onRemoveTrack: (id: string) => void;
  onPatchTrack: (id: string, patch: TrackPatch) => void;
  onVolume: (id: string, value: number) => void;
}

const TRACK_KINDS: TrackKind[] = ['guitar', 'drums', 'bass', 'piano'];

const KIND_LABELS: Record<TrackKind, string> = {
  guitar: '🎸 Гитара',
  drums: '🥁 Ударные',
  bass: '🎸 Бас',
  piano: '🎹 Пианино',
};

/** Channel Rack: динамический список дорожек и паттернов. */
export function ChannelRack({
  tracks, patterns, selectedPatternId, selectedTrackId,
  onSelectPattern, onAddPattern, onRemovePattern, onSelectTrack,
  onAddTrack, onRemoveTrack, onPatchTrack, onVolume,
}: Props) {
  const [newKind, setNewKind] = useState<TrackKind>('piano');

  return (
    <div className="rack">
      <div className="rack-head">
        <strong>Channel Rack</strong>
        <span className="rack-hint">дорожки и паттерны</span>
      </div>

      <div className="rack-patterns">
        <label>
          Паттерн
          <select
            value={selectedPatternId ?? ''}
            onChange={(e) => onSelectPattern(e.target.value)}
          >
            {patterns.length === 0 && <option value="">Нет паттернов</option>}
            {patterns.map(pattern => (
              <option key={pattern.id} value={pattern.id}>{pattern.name}</option>
            ))}
          </select>
        </label>
        <button className="rack-add" onClick={onAddPattern}>+ Паттерн</button>
        <button
          className="rack-add danger"
          disabled={!selectedPatternId}
          onClick={() => selectedPatternId && onRemovePattern(selectedPatternId)}
        >
          × Удалить
        </button>
      </div>

      <div className="rack-tracks">
        {tracks.map(track => {
          const active = track.id === selectedTrackId;
          return (
            <div key={track.id} className={'rack-channel' + (active ? ' selected' : '')}>
              <button
                className="rack-swatch"
                title="Редактировать в piano roll"
                style={{ background: track.color }}
                onClick={() => onSelectTrack(track.id)}
              />
              <input
                className="rack-name"
                value={track.name}
                title="Имя дорожки"
                onChange={(e) => onPatchTrack(track.id, { name: e.target.value })}
              />
              <span className="rack-kind">{KIND_LABELS[track.kind]}</span>
              <button
                className={'rack-flag' + (track.muted ? ' on mute' : '')}
                title="Mute"
                onClick={() => onPatchTrack(track.id, { muted: !track.muted })}
              >M</button>
              <button
                className={'rack-flag' + (track.solo ? ' on solo' : '')}
                title="Solo"
                onClick={() => onPatchTrack(track.id, { solo: !track.solo })}
              >S</button>
              <input
                className="rack-volume"
                type="range"
                min={0}
                max={100}
                value={track.volume}
                style={{ accentColor: track.color }}
                onChange={(e) => onVolume(track.id, +e.target.value)}
              />
              <button
                className="rack-remove"
                title="Удалить дорожку"
                onClick={() => onRemoveTrack(track.id)}
              >×</button>
            </div>
          );
        })}
        {tracks.length === 0 && <div className="rack-empty">Дорожек нет — добавьте первую.</div>}
      </div>

      <div className="rack-add-row">
        <select value={newKind} onChange={(e) => setNewKind(e.target.value as TrackKind)}>
          {TRACK_KINDS.map(kind => (
            <option key={kind} value={kind}>{KIND_LABELS[kind]} — {TRACK_DEFAULTS[kind].name}</option>
          ))}
        </select>
        <button className="rack-add" onClick={() => onAddTrack(newKind)}>+ Дорожка</button>
      </div>
    </div>
  );
}
