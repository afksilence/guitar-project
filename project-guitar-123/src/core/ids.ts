/**
 * Короткие уникальные идентификаторы для объектов проекта.
 * Детерминированный счётчик вместо randomUUID: стабильно в тестах и SSR.
 */

let counter = 0;

export function createId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter.toString(36)}`;
}

/** Сбрасывает счётчик — нужно только в тестах. */
export function resetIdCounter(): void {
  counter = 0;
}
