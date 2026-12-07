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
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; entries?: LeaderboardEntry[]; error?: string }>();
  const profileId = loadProfile()?.profile.id;
  const key = JSON.stringify([subjectId, topicId, quizId, periodToggle, period, attempt]);
  const current = result?.key === key ? result : undefined;
  const entries = current?.entries;
  const visibleEntries = periodToggle && !expanded ? entries?.slice(0, 5) : entries;
  const error = current?.error;

  useEffect(() => {
    let current = true;
    api.leaderboard({ subjectId, topicId, quizId, period: periodToggle ? period : undefined })
      .then(entries => { if (current) setResult({ key, entries }); })
      .catch((err: Error) => { if (current) setResult({ key, error: err.message }); });
    return () => { current = false; };
  }, [key, subjectId, topicId, quizId, period, periodToggle]);

  return (
    <section className={`card leaderboard${periodToggle ? ' home-tile leaderboard--periods' : ''}`} aria-label="Leaderboard" aria-busy={!current}>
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
        role="region" aria-label="Leaderboard rankings" tabIndex={!periodToggle && (entries?.length ?? 0) > 5 ? 0 : undefined}>
        {error ? (
          <>
            <Alert>{error}</Alert>
            <div><button type="button" className="btn btn--secondary btn--sm" onClick={() => setAttempt(value => value + 1)}>Retry</button></div>
          </>
        ) : !entries ? (
          <>
            <p className="sr-only" role="status">Loading leaderboard…</p>
            <div className="list" aria-hidden="true">
              {[0, 1, 2, 3, 4].map(index => <div className="skeleton ranking-placeholder" key={index} />)}
            </div>
          </>
        ) : entries.length === 0 ? (
          <p className="small">{periodToggle ? `No scores in the last ${period === 'weekly' ? 7 : 30} days.` : 'No scores yet.'}</p>
        ) : (
          <ol className="list">
            {visibleEntries?.map(entry => (
              <li className="li" data-current-player={entry.playerId === profileId || undefined} key={entry.playerId}>
                <span className="rank-chip" data-rank={entry.rank} aria-label={`Rank ${entry.rank}`}>{entry.rank}</span>
                <Avatar id={entry.playerId} name={entry.name} photo={entry.isDemo ? practicePhotos[entry.playerId] : undefined} />
                <PlayerName name={entry.name} you={entry.playerId === profileId} />
                <span className="score" aria-label={`${entry.score} points`}>{entry.score}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {periodToggle && (entries?.length ?? 0) > 5 && <button type="button" className="btn btn--secondary"
        aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
        {expanded ? 'Show top five' : 'Show all rankings'}
      </button>}
      {(periodToggle || entries?.some(entry => entry.isDemo)) && <div className="ranking-note small">
        {entries?.some(entry => entry.isDemo) && 'Rankings include practice profiles with stock portraits.'}
      </div>}
    </section>
  );
}
