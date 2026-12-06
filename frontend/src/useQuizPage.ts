import { useEffect, useState } from 'react';
import { api, type QuizPage, type QuizPageQuery } from './api';

export function useQuizPage({ limit, offset, subjectId, topicId, search }: QuizPageQuery, enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; scope: string; data?: QuizPage; error?: string }>();
  const scope = JSON.stringify([subjectId, topicId, search]);
  const key = JSON.stringify([scope, limit, offset, attempt]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api.quizPage({ limit, offset, subjectId, topicId, search })
      .then(data => { if (active) setResult({ key, scope, data }); })
      .catch((error: Error) => { if (active) setResult({ key, scope, error: error.message }); });
    return () => { active = false; };
  }, [enabled, key, limit, offset, subjectId, topicId, search, scope]);

  const displayed = result?.key === key ? result : undefined;
  const total = result?.scope === scope ? result.data?.total : undefined;
  return { data: displayed?.data, error: displayed?.error, total, retry: () => setAttempt(number => number + 1) };
}
