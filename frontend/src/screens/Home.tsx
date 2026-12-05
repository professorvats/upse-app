import { Dropdown } from '../components/Dropdown';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useProfile } from '../profile';
import { api, type QuizSummary, type Subject, type Topic } from '../api';
import { ROOM_CODE } from '../rooms';
import { href } from '../router';
import { Icon } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';
import { OpenRoomList, usePublicRooms, useRoomActions } from '../components/OpenRooms';

const quizTabs = [
  { id: 'global', label: 'Global' },
  { id: 'mine', label: 'My rooms' },
  { id: 'library', label: 'Quiz library' },
] as const;
type QuizTab = typeof quizTabs[number]['id'];

const quickSubjects = ['polity', 'geography', 'history', 'economy'];

export function Home() {
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<QuizTab>('global');
  const actions = useRoomActions();
  const { profile } = useProfile();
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
    <div className="container">
      <AppBar>{profile && <a className="btn btn--secondary" href={href.history()}>Results</a>}</AppBar>

      <section className="page-head">
        <h1 className="display">Practise for UPSC, together</h1>
        <p className="sub">Play any quiz at your own pace. Invite friends with a code, or join an open room with players from anywhere.</p>
      </section>

      {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}

      <div className="row">
        <div className="col-main">
          <section className="card card--hero">
            <h2 className="hero__title">Start a quiz</h2>
            <div className="inline">
              <button className="btn btn--primary" disabled={actions.busy !== null}
                onClick={() => actions.create('', 24, 'private', false)}>
                {actions.busy === 'create' ? 'Creating…' : 'Create room'}<Icon name="arrowRight" />
              </button>
              <a className="btn btn--secondary" href={href.soloQuiz()}>Solo quiz</a>
            </div>
          </section>

          <section className="card quiz-browser" aria-labelledby="quiz-heading">
            <div className="spread">
              <h2 className="card__title" id="quiz-heading">{tab === 'library' ? 'Quiz library' : 'Active quizzes'}</h2>
              <Dropdown compact label="Filter by subject" value={subject}
                options={[{ value: '', label: 'All subjects' }, ...subjects.filter(s => quickSubjects.includes(s.id)).map(s => ({ value: s.id, label: s.title }))]}
                onChange={next => { setSubject(next); setTopic(''); setTopics([]); }} />
            </div>
            <div className="quiz-tabs" role="tablist" aria-label="Browse quizzes">
              {quizTabs.map((item, i) => (
                <button key={item.id} type="button" role="tab" id={`tab-${item.id}`} aria-controls="quiz-panel"
                  aria-selected={tab === item.id} tabIndex={tab === item.id ? 0 : -1}
                  onClick={() => setTab(item.id)}
                  onKeyDown={e => {
                    const next = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[e.key];
                    if (next === undefined) return;
                    e.preventDefault();
                    setTab(quizTabs[next].id);
                    document.getElementById(`tab-${quizTabs[next].id}`)?.focus();
                  }}>{item.label}</button>
              ))}
            </div>
            <div className="quiz-panel" role="tabpanel" id="quiz-panel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
            {subject && topics.length > 1 && (
              <div className="inline" aria-label="Filter by topic">
                <button className={`pill${!topic ? ' pill--on' : ''}`} onClick={() => setTopic('')}>All topics</button>
                {topics.map(t => (
                  <button key={t.id} className={`pill${topic === t.id ? ' pill--on' : ''}`} onClick={() => setTopic(t.id)}>{t.title}</button>
                ))}
              </div>
            )}
            {tab !== 'library' && <ActiveRooms key={JSON.stringify([tab, subject, topic, profile?.profile.id])}
              mine={tab === 'mine'} subject={subject} topic={topic} actions={actions} />}
            {tab === 'library' && (loadError ? (
              <>
                <Alert>{loadError}</Alert>
                <div><button className="btn btn--secondary btn--sm" onClick={() => setAttempt(a => a + 1)}>Try again</button></div>
              </>
            ) : (
              <QuizPages key={subject + '/' + topic} items={shown}>{page => (
              <ul className="list">
                {!quizzes && [0, 1, 2].map(i => <li key={i} className="skeleton" />)}
                {quizzes && shown.length === 0 && <li className="empty">No quizzes here yet.</li>}
                {page.map(q => (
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
              )}</QuizPages>
            ))}
            </div>
          </section>
        </div>

        <aside className="col-side">
          <Leaderboard />
          <JoinCard busy={actions.busy} onJoin={actions.join} />
        </aside>
      </div>
    </div>
  );
}

function ActiveRooms({ mine, subject, topic, actions }: {
  mine: boolean; subject: string; topic: string; actions: ReturnType<typeof useRoomActions>;
}) {
  const { list, error } = usePublicRooms({ subjectId: subject || undefined }, mine);
  const filtered = list && (topic ? list.filter(r => r.quiz.topicId === topic) : list);
  const empty = subject ? 'No active rooms match this filter.' : mine ? 'Rooms you create will appear here while your quiz is active.' : 'No public rooms are open right now.';
  return <QuizPages items={filtered ?? []}>{page => (
    <OpenRoomList list={filtered ? page : null} error={error} showQuiz own={mine}
      busy={actions.busy} onJoin={actions.join} empty={empty} />
  )}</QuizPages>;
}

function QuizPages<T>({ items, children }: { items: T[]; children: (items: T[]) => ReactNode }) {
  const pageSize = 3;
  const [selected, setSelected] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(selected, pages - 1);
  return <>
    <div>{children(items.slice(current * pageSize, (current + 1) * pageSize))}</div>
    {pages > 1 && <nav className="quiz-pager" aria-label="Quiz pages">
      <button className="btn btn--secondary btn--sm" disabled={!current} onClick={() => setSelected(current - 1)}>Previous</button>
      <span className="small" aria-live="polite">{current + 1} of {pages}</span>
      <button className="btn btn--secondary btn--sm" disabled={current + 1 === pages} onClick={() => setSelected(current + 1)}>Next</button>
    </nav>}
  </>;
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
