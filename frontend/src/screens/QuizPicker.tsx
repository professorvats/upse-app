import { GlobalLobby } from '../components/GlobalInvites';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ROOM_CODE, type QuizSummary, type Subject, type Topic } from '../api';
import { href, navigate } from '../router';
import { loadName, saveName, saveToken } from '../session';
import { Icon } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';
import { LeaderboardOptIn, useLeaderboardProfile } from '../components/LeaderboardOptIn';

export function QuizPicker() {
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [topicQuizzes, setTopicQuizzes] = useState<QuizSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setLoadError(null);
    Promise.all([api.subjects(), api.quizzes()])
      .then(([groups, list]) => {
        if (!live) return;
        setSubjects(groups);
        setQuizzes(list);
      })
      .catch((e: Error) => { if (live) setLoadError(e.message); });
    return () => { live = false; };
  }, [attempt]);

  useEffect(() => {
    if (!subject) return;
    let live = true;
    api.topics(subject)
      .then(list => { if (live) setTopics(list); })
      .catch((e: Error) => { if (live) setBrowseError(e.message); });
    return () => { live = false; };
  }, [subject, attempt]);

  useEffect(() => {
    if (!topic) return;
    let live = true;
    api.topicQuizzes(topic)
      .then(list => { if (live) setTopicQuizzes(list); })
      .catch((e: Error) => { if (live) setBrowseError(e.message); });
    return () => { live = false; };
  }, [topic, attempt]);

  function selectSubject(id: string) {
    setSubject(id);
    setTopic('');
    setTopics([]);
    setBrowseError(null);
  }

  function selectTopic(id: string) {
    setTopic(id);
    setTopicQuizzes(null);
    setBrowseError(null);
  }

  const shown = topic ? topicQuizzes : quizzes?.filter(q => !subject || q.subjectId === subject);
  const featured = quizzes?.[0];

  return (
    <div className="container">
      <AppBar>
        <a className="btn btn--secondary" href="#join" onClick={e => { e.preventDefault(); document.getElementById('room-code')?.focus(); }}>
          <Icon name="link" />Join with code
        </a>
      </AppBar>

      <section className="page-head">
        <h1 className="display">Pick a quiz</h1>
        <p className="sub">Practise on your own, or host a room for up to 8 players. Every question has a 30-second timer.</p>
      </section>

      <div className="row">
        <div className="col-main">
          {loadError ? (
            <section className="card grow">
              <Alert>{loadError}</Alert>
              <div><button className="btn btn--secondary" onClick={() => setAttempt(a => a + 1)}>Try again</button></div>
            </section>
          ) : (
            <>
              <section className="card card--hero" aria-busy={!featured}>
                {featured ? (
                  <>
                    <div className="inline">
                      <span className="badge badge--neutral">Featured · {featured.subject}</span>
                      <span className="badge badge--neutral">{featured.questionCount} questions</span>
                    </div>
                    <h2 className="hero__title" style={{ marginTop: 8 }}>{featured.title}</h2>
                    <div className="spread" style={{ marginTop: 16 }}>
                      <div className="inline small" style={{ color: 'var(--ink-muted)', gap: 16 }}>
                        <span className="inline" style={{ gap: 6 }}><Icon name="clock" size={14} />30 seconds a question</span>
                        <span className="inline" style={{ gap: 6 }}><Icon name="users" size={14} />1 to 8 players</span>
                      </div>
                      <div className="inline">
                        <a className="btn btn--secondary" href={href.setup(featured.id, 'solo')}>Practise solo</a>
                        <a className="btn btn--primary" href={href.setup(featured.id, 'multiplayer')}><Icon name="plus" />Host a room</a>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="skeleton" style={{ minHeight: 150, background: 'rgba(255,255,255,.5)' }} />
                )}
              </section>

              <section className="card grow">
                <div className="spread">
                  <h2 className="card__title">All quizzes</h2>
                  <div className="inline catalog-filters">
                    <label className="field">Subject
                      <select className="input" value={subject} onChange={e => selectSubject(e.target.value)}>
                        <option value="">All subjects</option>
                        {subjects.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                      </select>
                    </label>
                    {subject && (
                      <label className="field">Topic
                        <select className="input" value={topic} onChange={e => selectTopic(e.target.value)}>
                          <option value="">All topics</option>
                          {topics.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                </div>
                {browseError && (
                  <>
                    <Alert>{browseError}</Alert>
                    <div><button className="btn btn--secondary btn--sm" onClick={() => { setBrowseError(null); setAttempt(a => a + 1); }}>Retry</button></div>
                  </>
                )}
                <ul className="list" aria-busy={!shown && !browseError}>
                  {!shown && !browseError && [0, 1].map(i => <li key={i} className="skeleton" />)}
                  {shown?.length === 0 && <li className="small">No quizzes in this selection.</li>}
                  {shown?.map(q => (
                    <li key={q.id} className="li li--lg">
                      <span className="well" aria-hidden="true">{q.subject.slice(0, 2)}</span>
                      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                        <div className="li__title">{q.title}</div>
                        <div className="small">{q.subject} · {q.questionCount} questions</div>
                      </div>
                      <div className="inline">
                        <a className="btn btn--secondary btn--sm" href={href.setup(q.id, 'solo')} aria-label={`Practise ${q.title} solo`}>Solo</a>
                        <a className="btn btn--primary btn--sm" href={href.setup(q.id, 'multiplayer')} aria-label={`Host a room for ${q.title}`}>Host</a>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </div>

        <aside className="col-side">
          <GlobalLobby />
          <JoinCard />
          <Leaderboard subjectId={subject || undefined} topicId={topic || undefined} />
          <section className="card grow">
            <h2 className="card__title">How a round works</h2>
            <ol className="list" style={{ gap: 12 }}>
              <li className="step"><span className="step__n">1</span>Everyone gets the same question at the same time.</li>
              <li className="step"><span className="step__n">2</span>Your first tap locks your answer. No changes after that.</li>
              <li className="step"><span className="step__n">3</span>When everyone answers or time runs out, the right answer and explanation appear. One point per correct answer.</li>
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}

function JoinCard() {
  const [code, setCode] = useState('');
  const [name, setName] = useState(loadName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const leaderboard = useLeaderboardProfile();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!ROOM_CODE.test(clean)) return setError('Room codes are 6 letters and numbers.');
    if (!name.trim()) return setError('Enter the name other players will see.');
    setBusy(true);
    setError(null);
    try {
      const profileToken = await leaderboard.tokenFor(name.trim());
      const { token, room } = await api.joinRoom(clean, name.trim(), profileToken);
      saveToken(room.code, token);
      saveName(name.trim());
      navigate(href.room(room.code));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join the room.');
      setBusy(false);
    }
  }

  return (
    <form id="join" className="card" onSubmit={submit} noValidate>
      <div>
        <h2 className="card__title">Join a room</h2>
        <p className="small" style={{ marginTop: 4 }}>Ask the host for the 6-character room code.</p>
      </div>
      <label className="field">Room code
        <input id="room-code" className="input input--code" value={code} maxLength={6} autoComplete="off" autoCapitalize="characters"
          spellCheck={false} placeholder="e.g. K7QM4P" onChange={e => setCode(e.target.value.replace(/\s/g, ''))} />
      </label>
      <label className="field">Your name
        <input className="input" value={name} maxLength={32} placeholder="Shown to other players" onChange={e => setName(e.target.value)} />
      </label>
      <LeaderboardOptIn profile={leaderboard} />
      {error && <Alert>{error}</Alert>}
      <button className="btn btn--accent btn--lg btn--block" disabled={busy}>
        {busy ? 'Joining…' : <>Join room<Icon name="arrowRight" /></>}
      </button>
    </form>
  );
}
