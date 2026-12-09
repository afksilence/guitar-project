import type { CSSProperties } from 'react';
import { CHORDS, transposeChord } from '../data/chords';
import type { GridStep } from '../data/sequencer';

export type { GridStep } from '../data/sequencer';

interface Props {
  grid: GridStep[];
  onChange: (grid: GridStep[]) => void;
  currentStep: number;
  isPlaying: boolean;
  gridLength: number;
  onLengthChange: (len: number) => void;
  transpose: number;
}

export function SequencerGrid({ grid, onChange, currentStep, isPlaying, gridLength, onLengthChange, transpose }: Props) {
  // Берем только активные шаги для отрисовки
  const activeGrid = grid.slice(0, gridLength);

  const toggle = (idx: number, field: keyof GridStep) => {
    const next = grid.map((step, i) => 
      i === idx ? { ...step, [field]: !step[field] } : step
    );
    onChange(next);
  };

  const changeChord = (idx: number, chord: string) => {
    const next = grid.map((step, i) => i === idx ? { ...step, chord } : step);
    onChange(next);
  };

  const instruments = [
    { key: 'guitar', label: '🎸 Гитара', color: '#ffb020' },
    { key: 'bass', label: '🎸 Бас', color: '#3498db' },
    { key: 'piano', label: '🎹 Пианино', color: '#2ecc71' },
    { key: 'kick', label: '🥁 Бочка', color: '#e74c3c' },
    { key: 'snare', label: '🥁 Снейр', color: '#f39c12' },
    { key: 'hihat', label: '🥁 Хэт', color: '#9b59b6' },
    { key: 'tom', label: '🥁 Том', color: '#8e44ad' },
    { key: 'clap', label: '👏 Клэп', color: '#f1c40f' },
    { key: 'crash', label: '💥 Крэш', color: '#1abc9c' },
  ] as const;

  return (
    <div className="sequencer-container">
      {/* Панель управления сеткой */}
      <div className="sequencer-controls">
        <span>Длина сетки:</span>
        <select value={gridLength} onChange={(e) => onLengthChange(+e.target.value)}>
          <option value={8}>8 шагов (1 такт)</option>
          <option value={16}>16 шагов (2 такта)</option>
          <option value={32}>32 шага (4 такта)</option>
        </select>
      </div>

      <div className="sequencer-wrap">
        <div
          className="sequencer-inner"
          style={{ '--seq-columns': activeGrid.length } as CSSProperties}
        >
          
          <div className="sequencer-header">
            <div className="seq-row-label"></div>
            {activeGrid.map((_, i) => (
              <div key={i} className={'seq-step-num' + (isPlaying && currentStep === i ? ' active' : '')}>
                {i + 1}
              </div>
            ))}
          </div>

          <div className="seq-row">
            <div className="seq-row-label">Аккорд</div>
            {activeGrid.map((step, i) => (
              <select 
                key={i} 
                value={step.chord} 
                onChange={(e) => changeChord(i, e.target.value)}
                className="seq-chord-select"
              >
                {Object.keys(CHORDS).map(c => (
                  <option key={c} value={c}>{transposeChord(c, transpose)}</option>
                ))}
              </select>
            ))}
          </div>

          {instruments.map((inst) => (
            <div key={inst.key} className="seq-row">
              <div className="seq-row-label">{inst.label}</div>
              {activeGrid.map((step, i) => {
                const isActive = step[inst.key] as boolean;
                const isCurrent = isPlaying && currentStep === i;
                return (
                  <button
                    key={i}
                    className={`seq-pad ${isActive ? 'on' : ''} ${isCurrent ? 'current' : ''}`}
                    style={isActive ? { backgroundColor: inst.color, borderColor: inst.color } : {}}
                    onClick={() => toggle(i, inst.key)}
                  />
                );
              })}
            </div>
          ))}

        </div>
      </div>
    </div>
  );
}