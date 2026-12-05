import { GlobalLobby } from '../components/GlobalInvites';
import { useEffect, useState, type FormEvent } from 'react';
import { api, type QuizSummary, type Subject, type Topic } from '../api';
import { ROOM_CODE } from '../rooms';
import { href } from '../router';
import { Icon } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';
import { OpenRoomList, usePublicRooms, useRoomActions } from '../components/OpenRooms';

export function Home() {
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const open = usePublicRooms({ limit: 6 });
  const actions = useRoomActions();

  useEffect(() => {
    let live = true;
    setLoadError(null);
    Promise.all([api.subjects(), api.quizzes()])
      .then(([s, q]) => { if (live) { setSubjects(s); setQuizzes(q); } })
      .catch((e: Error) => { if (live) setLoadError(e.message); });
    return () => { live = false; };
  }, [attempt]);

  useEffect(() => {
    if (!subject) return;
    let live = true;
    api.topics(subject).then(t => { if (live) setTopics(t); }).catch(() => { if (live) setTopics([]); });
    return () => { live = false; };
  }, [subject]);

  const shown = (quizzes ?? []).filter(q => (!subject || q.subjectId === subject) && (!topic || q.topicId === topic));

  return (
    <div className="container container--fit">
      <AppBar />

      <section className="page-head">
        <h1 className="display">Practise for UPSC, together</h1>
        <p className="sub">Play any quiz at your own pace. Invite friends with a code, or join an open room with players from anywhere.</p>
      </section>

      {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}

      <div className="row">
        <div className="col-main">
          <section className="card card--hero">
            <div className="spread">
              <div>
                <h2 className="hero__title">Open rooms</h2>
                <p className="sub" style={{ marginTop: 4 }}>Join anyone’s room and compare scores when you finish.</p>
              </div>
              {open.demo && <span className="badge badge--neutral" title="Sample rooms until the backend supports open rooms">Demo rooms</span>}
            </div>
            <OpenRoomList list={open.list} error={open.error} showQuiz busy={actions.busy} onJoin={actions.join}
              empty="No open rooms right now. Pick a quiz below and open your room to everyone." />
          </section>

          <section className="card grow">
            <div className="spread">
              <h2 className="card__title">Quizzes</h2>
              <div className="tabs" role="tablist" aria-label="Filter by subject">
                <button className="tab" role="tab" aria-selected={!subject} onClick={() => { setSubject(''); setTopic(''); }}>All</button>
                {subjects.map(s => (
                  <button key={s.id} className="tab" role="tab" aria-selected={subject === s.id}
                    onClick={() => { setSubject(s.id); setTopic(''); setTopics([]); }}>{s.title}</button>
                ))}
              </div>
            </div>
            {subject && topics.length > 1 && (
              <div className="inline" aria-label="Filter by topic">
                <button className={`pill${!topic ? ' pill--on' : ''}`} onClick={() => setTopic('')}>All topics</button>
                {topics.map(t => (
                  <button key={t.id} className={`pill${topic === t.id ? ' pill--on' : ''}`} onClick={() => setTopic(t.id)}>{t.title}</button>
                ))}
              </div>
            )}
            {loadError ? (
              <>
                <Alert>{loadError}</Alert>
                <div><button className="btn btn--secondary btn--sm" onClick={() => setAttempt(a => a + 1)}>Try again</button></div>
              </>
            ) : (
              <ul className="list scroll-y">
                {!quizzes && [0, 1, 2].map(i => <li key={i} className="skeleton" />)}
                {quizzes && shown.length === 0 && <li className="empty">No quizzes here yet.</li>}
                {shown.map(q => (
                  <li key={q.id}>
                    <a className="li li--lg li--link" href={href.quiz(q.id)}>
                      <span className="well" aria-hidden="true">{q.subject.slice(0, 2)}</span>
                      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                        <div className="li__title">{q.title}</div>
                        <div className="small">{q.subject} · {q.questionCount} questions</div>
                      </div>
                      <span className="btn btn--secondary btn--sm" aria-hidden="true">Play<Icon name="arrowRight" /></span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="col-side">
          <GlobalLobby />
          <JoinCard busy={actions.busy} onJoin={actions.join} />
          <Leaderboard subjectId={subject || undefined} topicId={topic || undefined} />
        </aside>
      </div>
    </div>
  );
}

function JoinCard({ busy, onJoin }: { busy: string | null; onJoin: (code: string) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!ROOM_CODE.test(clean)) return setError('Room codes are 6 letters and numbers.');
    setError(null);
    onJoin(clean);
  }

  return (
    <form id="join" className="card" onSubmit={submit} noValidate>
      <div>
        <h2 className="card__title">Have a code?</h2>
        <p className="small" style={{ marginTop: 4 }}>Join a friend’s room with its 6-character code.</p>
      </div>
      <label className="field">Room code
        <input className="input input--code" value={code} maxLength={6} autoComplete="off" autoCapitalize="characters"
          spellCheck={false} placeholder="e.g. K7QM4P" onChange={e => setCode(e.target.value.replace(/\s/g, ''))} />
      </label>
      {error && <Alert>{error}</Alert>}
      <button className="btn btn--accent btn--lg btn--block" disabled={busy !== null}>
        {busy && busy !== 'create' ? 'Joining…' : <>Join room<Icon name="arrowRight" /></>}
      </button>
    </form>
  );
}
