import { useEffect, useState } from 'react';
import { api } from './api';

// An empty id selects mixed practice. Undefined means no published quiz is being configured.
export function usePracticeCapacity(quizId: string | undefined) {
  const [result, setResult] = useState<{ id: string; available: number }>();
  useEffect(() => {
    if (quizId === undefined) return;
    let current = true;
    void api.practiceCapacity(quizId).then(({ available }) => {
      if (current) setResult({ id: quizId, available });
    }).catch(() => {
      // Random and published play remain available when a server cannot report its capacity.
      if (current) setResult(undefined);
    });
    return () => { current = false; };
  }, [quizId]);
  return result && result.id === quizId ? result.available : undefined;
}

export function playableCount(value: number, available: number | undefined) {
  return value > 0 && (available === undefined || value > available) ? 0 : value;
}
