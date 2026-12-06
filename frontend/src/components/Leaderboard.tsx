import { useEffect, useState } from 'react';
import { api, type LeaderboardEntry, type LeaderboardScope, type LeaderboardPeriod } from '../api';
import { loadProfile } from '../session';
import { Alert, Avatar, PlayerName } from './ui';
import aman from '../assets/portraits/aman.webp?no-inline';
import arjun from '../assets/portraits/arjun.webp?no-inline';
import diya from '../assets/portraits/diya.webp?no-inline';
import kabir from '../assets/portraits/kabir.webp?no-inline';
import meera from '../assets/portraits/meera.webp?no-inline';
import riya from '../assets/portraits/riya.webp?no-inline';

const practicePhotos: Record<string, string> = {
  'demo-aman': aman, 'demo-arjun': arjun, 'demo-diya': diya,
  'demo-kabir': kabir, 'demo-meera': meera, 'demo-riya': riya,
};

export function Leaderboard({ subjectId, topicId, quizId, periodToggle = false }: LeaderboardScope & { periodToggle?: boolean }) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const profileId = loadProfile()?.profile.id;

  useEffect(() => {
    let current = true;
    setEntries(null);
    setError(null);
    api.leaderboard({ subjectId, topicId, quizId, period: periodToggle ? period : undefined })
      .then(data => { if (current) setEntries(data); })
      .catch((err: Error) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [attempt, subjectId, topicId, quizId, period, periodToggle]);

  return (
    <section className="card leaderboard" aria-label="Leaderboard" aria-busy={entries === null && error === null}>
      <div className="spread">
        <h2 className="card__title">
          {quizId ? 'Quiz leaderboard' : topicId ? 'Topic leaderboard' : subjectId ? 'Subject leaderboard' : 'Leaderboard'}
        </h2>
        {periodToggle && <div className="inline leaderboard-period" role="group" aria-label="Leaderboard period">
          <button type="button" className={`pill${period === 'weekly' ? ' pill--on' : ''}`}
            aria-pressed={period === 'weekly'} onClick={() => setPeriod('weekly')}>Weekly</button>
          <button type="button" className={`pill${period === 'monthly' ? ' pill--on' : ''}`}
            aria-pressed={period === 'monthly'} onClick={() => setPeriod('monthly')}>Monthly</button>
        </div>}
      </div>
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
          <p className="small">{periodToggle ? `No scores in the last ${period === 'weekly' ? 7 : 30} days.` : 'No scores yet.'}</p>
        ) : (
          <ol className="list">
            {entries.map(entry => (
              <li className="li" data-current-player={entry.playerId === profileId || undefined} key={entry.playerId}>
                <span className="rank-chip" data-rank={entry.rank} aria-label={`Rank ${entry.rank}`}>{entry.rank}</span>
                <Avatar id={entry.playerId} name={entry.name} photo={entry.isDemo ? practicePhotos[entry.playerId] : undefined} />
                <PlayerName name={entry.name} you={entry.playerId === profileId} practice={entry.isDemo} practiceLabel="Practice profile" />
                <span className="score" aria-label={`${entry.score} points`}>{entry.score}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {entries?.some(entry => entry.isDemo) && <p className="small">Practice profiles use stock portraits.</p>}
    </section>
  );
}
