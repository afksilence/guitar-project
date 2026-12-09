import { useEffect, useState } from 'react';
import type { PersistedState } from './persistence';
import { savePersisted } from './persistence';

export type SaveStatus = 'saved' | 'saving' | 'error';

/**
 * Автосохранение проекта в localStorage с небольшой задержкой.
 *
 * Задержка склеивает серии быстрых правок (перетаскивание нот, ползунки)
 * в одну запись. При закрытии вкладки изменения дописываются принудительно,
 * а ошибка хранилища (приватный режим, переполнение) видна в интерфейсе.
 */
export function useAutosave(state: PersistedState, delayMs = 600): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('saved');

  useEffect(() => {
    // Статус меняем из таймеров, а не синхронно в теле эффекта.
    const markTimer = window.setTimeout(() => setStatus('saving'), 0);
    const saveTimer = window.setTimeout(() => {
      setStatus(savePersisted(state) ? 'saved' : 'error');
    }, delayMs);
    return () => {
      window.clearTimeout(markTimer);
      window.clearTimeout(saveTimer);
    };
  }, [state, delayMs]);

  // Не теряем последние правки при закрытии или перезагрузке вкладки.
  useEffect(() => {
    const flush = () => {
      savePersisted(state);
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [state]);

  return status;
}
