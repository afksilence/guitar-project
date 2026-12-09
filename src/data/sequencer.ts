/** Ячейка 16-шаговой сетки секвенсора. */
export interface GridStep {
  chord: string;
  guitar: boolean;
  bass: boolean;
  piano: boolean;
  kick: boolean;
  snare: boolean;
  hihat: boolean;
  tom: boolean;
  clap: boolean;
  crash: boolean;
}

export const EMPTY_STEP: GridStep = {
  chord: 'C',
  guitar: false,
  bass: false,
  piano: false,
  kick: false,
  snare: false,
  hihat: false,
  tom: false,
  clap: false,
  crash: false,
};

export const GRID_LENGTHS = [8, 16, 32] as const;

export function createEmptyGrid(length = 32): GridStep[] {
  return Array.from({ length }, () => ({ ...EMPTY_STEP }));
}

export function isGridLength(value: unknown): value is (typeof GRID_LENGTHS)[number] {
  return typeof value === 'number' && (GRID_LENGTHS as readonly number[]).includes(value);
}
