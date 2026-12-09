import { describe, expect, it } from 'vitest';
import { encodeWav } from './wav';

function text(view: DataView, offset: number, length: number): string {
  let result = '';
  for (let i = 0; i < length; i++) result += String.fromCharCode(view.getUint8(offset + i));
  return result;
}

describe('encodeWav', () => {
  it('пишет корректный заголовок WAV для стерео', () => {
    const left = new Float32Array([0, 0.5, -0.5]);
    const right = new Float32Array([1, -1, 0]);
    const buffer = encodeWav([left, right], 44100);
    const view = new DataView(buffer);

    expect(text(view, 0, 4)).toBe('RIFF');
    expect(text(view, 8, 4)).toBe('WAVE');
    expect(text(view, 12, 4)).toBe('fmt ');
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(28, true)).toBe(44100 * 4);
    expect(view.getUint16(32, true)).toBe(4);
    expect(view.getUint16(34, true)).toBe(16);
    expect(text(view, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(3 * 4);
    expect(buffer.byteLength).toBe(44 + 12);
  });

  it('упаковывает сэмплы и ограничивает диапазон', () => {
    const samples = new Float32Array([0, 0.25, -0.25, 2, -2]);
    const view = new DataView(encodeWav([samples], 48000));

    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(Math.round(0.25 * 0x7fff));
    expect(view.getInt16(48, true)).toBe(Math.round(-0.25 * 0x8000));
    expect(view.getInt16(50, true)).toBe(0x7fff);
    expect(view.getInt16(52, true)).toBe(-0x8000);
  });
});
