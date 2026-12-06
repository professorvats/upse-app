import { useEffect, useState } from 'react';
import { api, type Subject } from './api';

export function useSubjects() {
  const [attempt, setAttempt] = useState(0);
  const [subjects, setSubjects] = useState<Subject[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let active = true;
    api.subjects()
      .then(items => { if (active) setSubjects(items); })
      .catch((error: Error) => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [attempt]);

  return {
    subjects: subjects ?? [], loading: !subjects && !error, error,
    retry: () => { setError(undefined); setAttempt(value => value + 1); },
  };
}
