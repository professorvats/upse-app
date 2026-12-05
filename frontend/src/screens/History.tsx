import { useState, useEffect } from 'react';
import { useProfile } from '../profile';
import { rooms, type HistoryEntry } from '../rooms';
import { href } from '../router';
import { useRoomActions } from '../components/OpenRooms';
import { AppBar, Alert } from '../components/ui';

export function History() {
  const { profile } = useProfile();
  const actions = useRoomActions();
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  useEffect(() => {
    let active = true;
    setHistory(profile ? null : []);
    setHistoryError('');
    if (profile) rooms().then(client => client.history(profile))
      .then(data => { if (active) setHistory(data); })
      .catch(err => { if (active) setHistoryError(err.message); });
    return () => { active = false; };
  }, [profile?.token]);

  return <div className="container">
    <AppBar><a className="btn btn--secondary" href={href.home()}>Home</a></AppBar>
    <section className="card">
      <h1 className="hero__title">Quiz results</h1>
      {(historyError || actions.error) && <Alert>{historyError || actions.error}</Alert>}
      {!historyError && !history && <p className="small">Loading results…</p>}
      {history?.length === 0 && <p className="small">Your finished quizzes will appear here.</p>}
      <ul className="list">{history?.map(entry => <li className="li" key={entry.code}>
        <div className="li__name">{entry.quiz.title}<div className="small">{entry.score}/{entry.quiz.questionCount} · {new Date(entry.finishedAt).toLocaleDateString()}</div></div>
        <button className="btn btn--secondary btn--sm" disabled={actions.busy !== null} onClick={() => actions.join(entry.code)}>View results</button>
      </li>)}</ul>
    </section>
  </div>;
}
