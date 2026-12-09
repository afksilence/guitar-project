import type { ChordShape } from '../data/types';

const FRETS = 5;
const STRINGS = 6;
const PAD_TOP = 48;
const PAD_LEFT = 36;
const PAD_RIGHT = 36;
const PAD_BOT = 34;
const STR_GAP = 34;
const FRET_GAP = 46;

const BOARD_W = (STRINGS - 1) * STR_GAP;
const W = PAD_LEFT + BOARD_W + PAD_RIGHT;
const H = PAD_TOP + FRETS * FRET_GAP + PAD_BOT;

const xOf = (i: number) => PAD_LEFT + i * STR_GAP;
const stringLetters = ['E', 'A', 'D', 'G', 'B', 'E'];
const stringIndexes = Array.from({ length: STRINGS }, (_, i) => i);

export function ChordDiagram({ frets, name }: { frets: ChordShape; name: string }) {
  const playedFrets = frets.filter((f): f is number => f !== null && f > 0);
  const firstFret = playedFrets.length ? Math.min(...playedFrets) : 1;
  const fretNumbers = Array.from({ length: FRETS }, (_, i) => firstFret + i);
  const yLine = (f: number) => PAD_TOP + (f - firstFret + 1) * FRET_GAP;
  const yDot = (f: number) => PAD_TOP + (f - firstFret + 0.5) * FRET_GAP;
  const boardBottom = PAD_TOP + FRETS * FRET_GAP;

  return (
    <div className="chord-diagram">
      <div className="chord-diagram__name">{name}</div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
        {fretNumbers.map(f => (
          <text
            key={`num-${f}`}
            x={PAD_LEFT - 14}
            y={yDot(f) + 4}
            textAnchor="middle"
            fill="#6b7484"
            fontSize={12}
            fontFamily="system-ui"
          >
            {f}
          </text>
        ))}

        {fretNumbers.map(f => (
          <line
            key={`fret-${f}`}
            x1={PAD_LEFT}
            y1={yLine(f)}
            x2={PAD_LEFT + BOARD_W}
            y2={yLine(f)}
            stroke="#7a8494"
            strokeWidth={1.5}
          />
        ))}

        {firstFret === 1 ? (
          <line
            x1={PAD_LEFT}
            y1={PAD_TOP}
            x2={PAD_LEFT + BOARD_W}
            y2={PAD_TOP}
            stroke="#cfd6e0"
            strokeWidth={5}
            strokeLinecap="round"
          />
        ) : (
          <line
            x1={PAD_LEFT}
            y1={PAD_TOP}
            x2={PAD_LEFT + BOARD_W}
            y2={PAD_TOP}
            stroke="#7a8494"
            strokeWidth={1.5}
          />
        )}

        {stringIndexes.map(i => (
          <line
            key={`string-${i}`}
            x1={xOf(i)}
            y1={PAD_TOP}
            x2={xOf(i)}
            y2={boardBottom}
            stroke="#7a8494"
            strokeWidth={1.5}
          />
        ))}

        {stringLetters.map((letter, i) => (
          <text
            key={`letter-${i}`}
            x={xOf(i)}
            y={boardBottom + 20}
            textAnchor="middle"
            fill="#5f6877"
            fontSize={12}
            fontFamily="system-ui"
          >
            {letter}
          </text>
        ))}

        {frets.map((value, i) => {
          if (value === null) {
            return (
              <text
                key={`fret-value-${i}`}
                x={xOf(i)}
                y={PAD_TOP - 17}
                textAnchor="middle"
                fill="#8b93a1"
                fontSize={17}
                fontWeight={600}
                fontFamily="system-ui"
              >
                ×
              </text>
            );
          }
          if (value === 0) {
            return (
              <circle
                key={`fret-value-${i}`}
                cx={xOf(i)}
                cy={PAD_TOP - 22}
                r={6}
                fill="none"
                stroke="#cfd6e0"
                strokeWidth={2}
              />
            );
          }
          return (
            <circle
              key={`fret-value-${i}`}
              cx={xOf(i)}
              cy={yDot(Math.min(value, firstFret + FRETS - 1))}
              r={13}
              fill="#ffb020"
            />
          );
        })}
      </svg>
    </div>
  );
}
