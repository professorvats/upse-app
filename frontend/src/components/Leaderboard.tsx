import { useEffect, useState } from 'react';
import { api, type LeaderboardEntry, type LeaderboardScope } from '../api';
import { loadProfile } from '../session';
import { Alert, Avatar, PlayerName } from './ui';

export function Leaderboard({ subjectId, topicId, quizId }: LeaderboardScope) {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const profileId = loadProfile()?.profile.id;

  useEffect(() => {
    let current = true;
    setEntries(null);
    setError(null);
    api.leaderboard({ subjectId, topicId, quizId })
      .then(data => { if (current) setEntries(data); })
      .catch((err: Error) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [attempt, subjectId, topicId, quizId]);

  return (
    <section className="card leaderboard" aria-label="Leaderboard" aria-busy={entries === null && error === null}>
      <h2 className="card__title">
        {quizId ? 'Quiz leaderboard' : topicId ? 'Topic leaderboard' : subjectId ? 'Subject leaderboard' : 'Global leaderboard'}
      </h2>
      <div className={'ranking-window scroll-window' + ((entries?.length ?? 0) >= 5 ? ' ranking-window--fade' : '')}
        role="region" aria-label="Leaderboard rankings" tabIndex={(entries?.length ?? 0) > 5 ? 0 : undefined}>
        {error ? (
          <>
            <Alert>{error}</Alert>
            <div><button type="button" className="btn btn--secondary btn--sm" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>
          </>
        ) : entries === null ? (
          <p className="small" role="status">Loading leaderboard…</p>
        ) : entries.length === 0 ? (
          <p className="small">No scores yet.</p>
        ) : (
          <ol className="list">
            {entries.map(entry => (
              <li className="li" data-current-player={entry.playerId === profileId || undefined} key={entry.playerId}>
                <span className="rank-chip" data-rank={entry.rank} aria-label={`Rank ${entry.rank}`}>{entry.rank}</span>
                <Avatar id={entry.playerId} name={entry.name} />
                <PlayerName name={entry.name} you={entry.playerId === profileId} />
                <span className="score" aria-label={`${entry.score} points`}>{entry.score}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {entries?.some(entry => entry.isDemo) && <p className="small">Rankings include practice profiles.</p>}
    </section>
  );
}
