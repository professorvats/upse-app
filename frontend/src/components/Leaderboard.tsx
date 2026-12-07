import { useEffect, useId, useState, type ReactNode } from 'react';
import { api, type LeaderboardEntry, type LeaderboardScope, type LeaderboardPeriod } from '../api';
import { useSubjects } from '../useSubjects';
import { Dropdown } from './Dropdown';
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

export function Leaderboard({ subjectFilter, ...props }: LeaderboardProps & { subjectFilter?: boolean }) {
  if (subjectFilter) return <SubjectRankings {...props} />;
  return <Rankings {...props} />;
}

type LeaderboardProps = LeaderboardScope & { periodToggle?: boolean };

function SubjectRankings(props: LeaderboardProps) {
  const [subjectId, setSubjectId] = useState('');
  const { subjects, loading, error, retry } = useSubjects();
  const id = useId();
  return <Rankings {...props} subjectId={subjectId || undefined} selector={
    error ? <button className="btn btn--secondary" onClick={retry}>Reload subjects</button> :
    <Dropdown id={id} label="Leaderboard subject" value={subjectId} onChange={setSubjectId} disabled={loading}
      options={[{ value: '', label: 'All subjects' }, ...subjects.map(subject => ({ value: subject.id, label: subject.title }))]} />
  } />;
}

function Rankings({ subjectId, topicId, quizId, periodToggle = false, selector }: LeaderboardProps & { selector?: ReactNode }) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('weekly');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; entries?: LeaderboardEntry[]; error?: string }>();
  const profileId = loadProfile()?.profile.id;
  const key = JSON.stringify([subjectId, topicId, quizId, periodToggle, period, attempt]);
  const current = result?.key === key ? result : undefined;
  const entries = current?.entries;
  const error = current?.error;

  useEffect(() => {
    let current = true;
    let timer: number;
    async function refresh() {
      try {
        const entries = await api.leaderboard({ subjectId, topicId, quizId, period: periodToggle ? period : undefined });
        if (current) setResult({ key, entries });
      } catch (err) {
        if (current) setResult(previous => previous?.key === key && previous.entries ? previous
          : { key, error: err instanceof Error ? err.message : 'Could not load rankings.' });
      }
      if (current) timer = window.setTimeout(refresh, 15000);
    }
    void refresh();
    return () => { current = false; window.clearTimeout(timer); };
  }, [key, subjectId, topicId, quizId, period, periodToggle]);

  return (
    <section className={`card leaderboard${periodToggle ? ' home-tile leaderboard--periods' : ''}`} aria-label="Leaderboard" aria-busy={!current}>
      <div className="spread leaderboard-heading">
        <h2 className="card__title">
          {quizId ? 'Quiz leaderboard' : topicId ? 'Topic leaderboard' : subjectId && !selector ? 'Subject leaderboard' : 'Leaderboard'}
        </h2>
        {periodToggle && <div className="inline leaderboard-period" role="group" aria-label="Leaderboard period">
          <button type="button" className={`pill${period === 'weekly' ? ' pill--on' : ''}`}
            aria-pressed={period === 'weekly'} onClick={() => setPeriod('weekly')}>Weekly</button>
          <button type="button" className={`pill${period === 'monthly' ? ' pill--on' : ''}`}
            aria-pressed={period === 'monthly'} onClick={() => setPeriod('monthly')}>Monthly</button>
        </div>}
      </div>
      {selector && <div className="leaderboard-filter">{selector}</div>}
      <div className="ranking-window panel-scroll" key={JSON.stringify([subjectId, period])}
        role="region" aria-label="Leaderboard rankings" tabIndex={0}>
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
            {entries.map(entry => (
              <li className="li" data-current-player={entry.playerId === profileId || undefined} key={entry.playerId}>
                <span className="rank-chip" data-rank={entry.rank} aria-label={`Rank ${entry.rank}`}>{entry.rank}</span>
                <Avatar id={entry.playerId} name={entry.name} photo={entry.isDemo ? practicePhotos[entry.playerId] : undefined} />
                <PlayerName name={entry.name} practice={entry.isDemo} you={entry.playerId === profileId} />
                <span className="score" aria-label={`${entry.score} points`}>{entry.score}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {entries?.some(entry => entry.isDemo) && <div className="ranking-note small">Rankings include practice profiles with stock portraits.</div>}
    </section>
  );
}
