import { useCallback } from 'react';
import type { ProfileSession } from '../api';
import { useProfile } from '../profile';
import { rooms } from '../rooms';
import { useRoomActions } from '../components/OpenRooms';
import { FeedEnd, useInfiniteList } from '../components/InfiniteList';
import { Alert } from '../components/ui';
import { ResultMetrics } from '../components/ResultMetrics';
import { ProgressSummary } from './ProgressSummary';
import { Icon, SubjectIcon } from '../components/Icon';
import { activeRoomCode } from '../session';
import { href } from '../router';

export function History() {
  const { profile } = useProfile();
  return <HistoryForProfile key={profile?.profile.id ?? 'guest'} profile={profile} />;
}

function HistoryForProfile({ profile }: { profile: ProfileSession | null }) {
  const actions = useRoomActions();
  const active = activeRoomCode();
  const load = useCallback(async (offset: number) => {
    if (!profile) return { items: [], next: null };
    const client = await rooms();
    if (!client.historyPage) return { items: await client.history(profile), next: null };
    const { entries, next } = await client.historyPage(profile, offset);
    return { items: entries, next };
  }, [profile]);
  const feed = useInfiniteList(load);
  const history = [...new Map(feed.items?.map(entry => [entry.code, entry])).values()];

  return <div className="progress-layout">
    <ProgressSummary profile={profile} />
    <section className="card home-tile history-bento" aria-labelledby="history-title">
      <div className="spread">
        <h1 id="history-title" className="home-tile-title">Quiz history</h1>
        {history.length > 0 && <p className="small">{history.length} shown</p>}
      </div>
      {active && <div className="history-resume">
        <p className="small">In progress · Room {active}</p>
        <a className="btn btn--secondary btn--sm" href={href.room(active)}>Resume <Icon name="arrowRight" /></a>
      </div>}
      <div ref={feed.viewport} className="history-panel panel-scroll" role="region" aria-label="Completed quizzes" tabIndex={0} aria-busy={feed.pending}>
        {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
        {history.length > 0 ? <ul className="library-list">
          {history.map(entry => <li className="history-entry" key={entry.code}>
            <span className="library-quiz__icon" aria-hidden="true"><SubjectIcon {...entry.quiz} /></span>
            <div className="library-quiz__text">
              <strong>{entry.quiz.title}</strong>
              <time className="small" dateTime={new Date(entry.finishedAt).toISOString()}>
                {new Date(entry.finishedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}
              </time>
              <ResultMetrics score={entry.score} total={entry.quiz.questionCount} accuracy={entry.accuracy}
                placement={entry.placement} answered={entry.answeredCount} />
            </div>
            <button className="btn btn--secondary" disabled={actions.busy !== null} onClick={() => actions.join(entry.code)}
              aria-label={`View results for ${entry.quiz.title}`}>{actions.busy === entry.code ? 'Opening…' : 'Results'}</button>
          </li>)}
        </ul> : feed.items && !feed.pending && !feed.error && <section className="history-empty quiz-state">
          <h2 className="card__title">No completed quizzes yet</h2>
          <p className="sub">Finish a quiz to see your score and answer explanations here.</p>
          <a className="btn btn--accent" href={href.browse('library')}>Browse quizzes <Icon name="arrowRight" /></a>
        </section>}
        {feed.error && <div className="library-error"><Alert>{feed.error}</Alert>
          <button className="btn btn--secondary" onClick={feed.retry}>Try again</button></div>}
        <FeedEnd feed={feed} />
      </div>
    </section>
  </div>;
}
