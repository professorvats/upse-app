import { useState, useEffect } from 'react';
import { useProfile } from '../profile';
import { rooms, type HistoryEntry } from '../rooms';
import { useRoomActions } from '../components/OpenRooms';
import { Alert } from '../components/ui';
import { Icon, SubjectIcon } from '../components/Icon';
import { href } from '../router';

export function History() {
  const { profile } = useProfile();
  const actions = useRoomActions();
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setHistory(profile ? null : []);
    setHistoryError('');
    if (profile) rooms().then(client => client.history(profile))
      .then(data => { if (active) setHistory(data); })
      .catch(err => { if (active) setHistoryError(err.message); });
    return () => { active = false; };
  }, [profile, attempt]);

  return <>
      <section className="page-head">
        <h1 className="display">My progress</h1>
        <p className="sub">Revisit your scores and review the answers from completed quizzes.</p>
      </section>
      {history && history.length > 0 && <div className="progress-overview"><div><strong>{history.length}</strong><span>Recent quizzes</span></div><div><strong>{Math.round(100 * history.reduce((n,e)=>n+e.score,0) / history.reduce((n,e)=>n+e.quiz.questionCount,0))}%</strong><span>Accuracy across these quizzes</span></div></div>}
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
  </>;
}
