import { CHORDS, formatTranspose, transposeChord } from '../data/chords';
import { STRUM_PATTERNS } from '../data/patterns';

interface Props {
  progression: string[];
  rowPatterns: string[];
  transpose: number;
  onChange: (progression: string[], rowPatterns: string[]) => void;
  highlightRowIdx: number;
  isPlaying: boolean;
  onRowClick: (idx: number) => void;
}

export function ProgressionTable({
  progression, rowPatterns, transpose, onChange,
  highlightRowIdx, isPlaying, onRowClick,
}: Props) {
  const commit = (chords: string[], patterns: string[]) => {
    onChange(chords, patterns.slice(0, chords.length));
  };

  const updateChord = (idx: number, value: string) => {
    commit(progression.map((c, i) => (i === idx ? value : c)), rowPatterns);
  };

  const updatePattern = (idx: number, value: string) => {
    commit(progression, rowPatterns.map((p, i) => (i === idx ? value : p)));
  };

  const moveUp = (idx: number) => {
    if (idx === 0) return;
    const chords = [...progression];
    const patterns = [...rowPatterns];
    [chords[idx - 1], chords[idx]] = [chords[idx], chords[idx - 1]];
    [patterns[idx - 1], patterns[idx]] = [patterns[idx], patterns[idx - 1]];
    commit(chords, patterns);
  };

  const moveDown = (idx: number) => {
    if (idx === progression.length - 1) return;
    const chords = [...progression];
    const patterns = [...rowPatterns];
    [chords[idx + 1], chords[idx]] = [chords[idx], chords[idx + 1]];
    [patterns[idx + 1], patterns[idx]] = [patterns[idx], patterns[idx + 1]];
    commit(chords, patterns);
  };

  const remove = (idx: number) => {
    commit(
      progression.filter((_, i) => i !== idx),
      rowPatterns.filter((_, i) => i !== idx)
    );
  };

  const addRow = () => {
    const first = Object.keys(CHORDS)[0];
    commit([...progression, first], [...rowPatterns, rowPatterns[0] ?? 'Четвёрка+']);
  };

  const templates: { name: string; chords: string[] }[] = [
    { name: 'Поп: C–G–Am–F', chords: ['C', 'G', 'Am', 'F'] },
    { name: 'Минор: Am–F–C–G', chords: ['Am', 'F', 'C', 'G'] },
    {
      name: '12-барзовый блюз',
      chords: ['C7', 'C7', 'C7', 'C7', 'F', 'F', 'C', 'C', 'G', 'F', 'C', 'G'],
    },
  ];

  const applyTemplate = (chords: string[]) => {
    commit([...chords], chords.map(() => rowPatterns[0] ?? 'Четвёрка+'));
  };

  return (
    <div className="prog-wrap">
      <h2>
        Прогрессия
        {transpose !== 0 && <small className="transpose-hint"> · тон {formatTranspose(transpose)}</small>}
      </h2>
      <table className="prog-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Аккорд</th>
            <th>Бой</th>
            <th style={{ textAlign: 'right' }}>Действия</th>
          </tr>
        </thead>
        <tbody>
          {progression.map((chord, idx) => (
            <tr
              key={idx}
              className={idx === highlightRowIdx ? 'row-current' : ''}
              onClick={(e) => {
                if (e.target instanceof HTMLElement && e.target.closest('select, button')) return;
                onRowClick(idx);
              }}
            >
              <td className="num" data-label="#">{idx + 1}</td>
              <td data-label="Аккорд">
                <select
                  value={chord}
                  disabled={isPlaying}
                  onChange={(e) => updateChord(idx, e.target.value)}
                >
                  {Object.keys(CHORDS).map((n) => (
                    <option key={n} value={n}>{transposeChord(n, transpose)}</option>
                  ))}
                </select>
              </td>
              <td data-label="Бой">
                <select
                  value={rowPatterns[idx] ?? 'Четвёрка+'}
                  onChange={(e) => updatePattern(idx, e.target.value)}
                >
                  {Object.keys(STRUM_PATTERNS).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </td>
              <td className="ctrl-cell" data-label="Действия">
                <button
                  className="mini-btn"
                  disabled={isPlaying || idx === 0}
                  onClick={() => moveUp(idx)}
                >↑</button>
                <button
                  className="mini-btn"
                  disabled={isPlaying || idx === progression.length - 1}
                  onClick={() => moveDown(idx)}
                >↓</button>
                <button
                  className="mini-btn del"
                  disabled={isPlaying}
                  onClick={() => remove(idx)}
                >×</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="add-row">
        <button className="add-btn" disabled={isPlaying} onClick={addRow}>
          + Добавить строку
        </button>
        <select
          className="template-select"
          value=""
          disabled={isPlaying}
          onChange={(e) => {
            const template = templates.find(t => t.name === e.target.value);
            if (template) applyTemplate(template.chords);
          }}
        >
          <option value="">Шаблон прогрессии…</option>
          {templates.map(template => (
            <option key={template.name} value={template.name}>{template.name}</option>
          ))}
        </select>
      </div>
    </div>
  );
}