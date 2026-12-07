import { useState, useEffect } from 'react';
import type { ProfileSession } from '../api';
import { useProfile } from '../profile';
import { rooms, type HistoryEntry } from '../rooms';
import { useRoomActions } from '../components/OpenRooms';
import { Alert } from '../components/ui';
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
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');

  async function loadPage(offset: number) {
    if (!profile) return { entries: [], next: null };
    const client = await rooms();
    return client.historyPage ? client.historyPage(profile, offset) : { entries: await client.history(profile), next: null };
  }

  async function more() {
    if (next === null || loadingMore) return;
    setLoadingMore(true);
    setMoreError('');
    try {
      const page = await loadPage(next);
      setHistory(previous => [...(previous ?? []), ...page.entries.filter(entry => !previous?.some(row => row.code === entry.code))]);
      setNext(page.next);
    } catch (error) {
      setMoreError(error instanceof Error ? error.message : 'Could not load more results.');
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    let active = true;
    setHistory(profile ? null : []);
    setHistoryError('');
    setNext(null);
    setMoreError('');
    if (profile) loadPage(0)
      .then(page => { if (active) { setHistory(page.entries); setNext(page.next); } })
      .catch(err => { if (active) setHistoryError(err.message); });
    return () => { active = false; };
  }, [profile, attempt]);

  return <>
      <section className="page-head">
        <h1 className="display">Quiz history</h1>
      </section>
      {active && <section className="card spread">
        <div><h2 className="card__title">Quiz in progress</h2><p className="small">Room {active}</p></div>
        <a className="btn btn--primary" href={href.room(active)}>Resume quiz <Icon name="arrowRight" /></a>
      </section>}
      {history && history.length > 0 && <div className="progress-overview"><div><strong>{history.length}</strong><span>Quizzes shown</span></div><div><strong>{Math.round(100 * history.reduce((n,e)=>n+e.score,0) / history.reduce((n,e)=>n+e.quiz.questionCount,0))}%</strong><span>Accuracy across these quizzes</span></div></div>}
      {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
      {historyError ? <div className="card">
        <Alert>{historyError}</Alert>
        <div><button className="btn btn--secondary" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>
      </div> : !history ? <p className="small" role="status">Loading results…</p>
        : !history.length ? <section className="card quiz-state">
          <span className="library-quiz__icon"><Icon name="target" size={24} /></span>
          <h2 className="card__title">No completed quizzes yet</h2>
          <p className="sub">Finish a quiz to see your score and answer explanations here.</p>
          <div><a className="btn btn--accent" href={href.browse('library')}>Browse quizzes<Icon name="arrowRight" /></a></div>
        </section> : <ul className="library-list card">
          {history.map(entry => <li className="history-entry" key={entry.code}>
            <span className="library-quiz__icon" aria-hidden="true"><SubjectIcon {...entry.quiz} /></span>
            <div className="library-quiz__text">
              <strong>{entry.quiz.title}</strong>
              <span className="small">{entry.score} of {entry.quiz.questionCount} correct · {new Date(entry.finishedAt).toLocaleDateString()}</span>
            </div>
            <button className="btn btn--secondary" disabled={actions.busy !== null} onClick={() => actions.join(entry.code)}
              aria-label={`View results for ${entry.quiz.title}`}>{actions.busy === entry.code ? 'Opening…' : 'View results'}</button>
          </li>)}
        </ul>}
      {moreError && <Alert>{moreError}</Alert>}
      {next !== null && <div><button className="btn btn--secondary" disabled={loadingMore} onClick={more}>
        {loadingMore ? 'Loading…' : 'Load more results'}
      </button></div>}
  </>;
}
