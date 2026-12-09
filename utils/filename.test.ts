import { describe, expect, it } from 'vitest';
import { safeFilename } from './filename';

describe('safeFilename', () => {
  it('оставляет буквы и цифры, заменяет опасные символы', () => {
    expect(safeFilename('Мой проект №1')).toBe('Мой-проект-1');
    expect(safeFilename('  a/b\\c:d*e?  ')).toBe('a-b-c-d-e');
    expect(safeFilename('---')).toBe('project');
    expect(safeFilename('', 'song')).toBe('song');
  });

  it('ограничивает длину', () => {
    expect(safeFilename('abcdefghij', 'x', 4)).toBe('abcd');
  });
});
