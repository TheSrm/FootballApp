/** Serializa guardados por partido y descarta trabajos o respuestas obsoletos. */
export function createPredictionSaveQueue() {
  const queues = new Map<string, Promise<void>>();

  return function enqueue<T>(
    fixtureId: string,
    isCurrent: () => boolean,
    save: () => Promise<T>,
    onResult: (result: T) => void,
    onError: () => void,
    onSettled?: (result: T) => void,
  ): Promise<void> {
    const previous = queues.get(fixtureId) ?? Promise.resolve();
    const task = previous.then(async () => {
      const current = () => {
        try { return isCurrent(); } catch { return false; }
      };
      if (!current()) return;
      let result: T;
      try {
        result = await save();
      } catch {
        if (current()) {
          try { onError(); } catch { /* No bloquear la cola por errores de presentación. */ }
        }
        return;
      }
      try { onSettled?.(result); } catch { /* La notificación no debe bloquear la cola. */ }
      if (current()) {
        try { onResult(result); } catch { /* No bloquear la cola por errores de presentación. */ }
      }
    });
    queues.set(fixtureId, task);
    void task.then(() => {
      if (queues.get(fixtureId) === task) queues.delete(fixtureId);
    });
    return task;
  };
}

// Compartida entre montajes de la tarjeta dentro de esta instancia de la app.
export const enqueuePredictionSave = createPredictionSaveQueue();
