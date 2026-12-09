type ToneModule = typeof import('tone');

let promise: Promise<ToneModule> | null = null;

/**
 * Динамический импорт Tone.js. Модуль грузится один раз при первом звуке,
 * поэтому основной бандл приложения остаётся лёгким.
 */
export function loadToneRuntime(): Promise<ToneModule> {
  if (!promise) {
    promise = import('tone');
  }
  return promise;
}
