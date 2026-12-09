/**
 * Безопасное имя файла из произвольной строки (например, названия проекта).
 * Сохраняет буквы (включая кириллицу), цифры, `_` и `-`, остальное — дефис.
 */
export function safeFilename(name: string, fallback = 'project', maxLength = 60): string {
  const cleaned = name.trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength);
  return cleaned || fallback;
}
