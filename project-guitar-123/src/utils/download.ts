/** Скачивает Blob как файл через временную ссылку. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Даём браузеру время начать загрузку перед освобождением URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
