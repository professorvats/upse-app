import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { api, type LeaderboardScope, type LeaderboardPeriod } from '../api';
import { useSubjects } from '../useSubjects';
import { Dropdown } from './Dropdown';
import { FeedEnd, useInfiniteList } from './InfiniteList';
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
  return <RankingFeed key={JSON.stringify([subjectId, topicId, quizId, periodToggle, period])}
    {...{ subjectId, topicId, quizId, periodToggle, selector, period, setPeriod }} />;
}

function RankingFeed({ subjectId, topicId, quizId, periodToggle, selector, period, setPeriod }: LeaderboardProps & {
  selector?: ReactNode; period: LeaderboardPeriod; setPeriod: (period: LeaderboardPeriod) => void;
}) {
  const profileId = loadProfile()?.profile.id;
  const load = useCallback(async (offset: number) => {
    const { entries, next } = await api.leaderboardPage({ subjectId, topicId, quizId, period: periodToggle ? period : undefined, offset });
    return { items: entries, next };
  }, [subjectId, topicId, quizId, periodToggle, period]);
  const feed = useInfiniteList(load);
  const entries = feed.items && [...new Map(feed.items.map(entry => [entry.playerId, entry])).values()];
  const { refreshFirst } = feed;
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshFirst();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [refreshFirst]);

  return (
    <section className={`card leaderboard${periodToggle ? ' home-tile leaderboard--periods' : ''}`} aria-label="Leaderboard" aria-busy={feed.pending}>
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
      <div className="ranking-window panel-scroll" ref={feed.viewport}
        role="region" aria-label="Leaderboard rankings" tabIndex={0}>
        {entries?.length ? (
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
        ) : entries && !feed.error && !feed.pending ? (
          <p className="small">{periodToggle ? `No scores in the last ${period === 'weekly' ? 7 : 30} days.` : 'No scores yet.'}</p>
        ) : null}
        {feed.error && <><Alert>{feed.error}</Alert>
          <button type="button" className="btn btn--secondary btn--sm" onClick={feed.retry}>Retry</button></>}
        <FeedEnd feed={feed} />
      </div>
      {entries?.some(entry => entry.isDemo) && <div className="ranking-note small">Rankings include practice profiles with stock portraits.</div>}
    </section>
  );
}
