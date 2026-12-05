import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type Mode, type QuizSummary } from '../api';
import { href, navigate } from '../router';
import { loadName, saveName, saveToken } from '../session';
import { Icon } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { LeaderboardOptIn, useLeaderboardProfile } from '../components/LeaderboardOptIn';

const modes: { id: Mode; title: string; desc: string }[] = [
  { id: 'solo', title: 'Solo practice', desc: 'Just you, at your own pace. You move to the next question when you are ready.' },
  { id: 'multiplayer', title: 'Multiplayer room', desc: 'Invite friends by link or invite global players. Everyone answers the same question against the clock.' },
];

const steps: Record<Mode, string[]> = {
  solo: [
    'Your first question appears straight away.',
    'Answer within 30 seconds. Your first tap locks it.',
    'See the answer and explanation, then move on when ready.',
  ],
  multiplayer: [
    'You get a room code to share with friends.',
    'Start immediately. Others can join during the quiz.',
    'You move everyone to the next question after each reveal.',
  ],
};

export function Setup({ quizId, initialMode }: { quizId: string; initialMode: Mode }) {
  const [quiz, setQuiz] = useState<QuizSummary | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState(loadName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listed, setListed] = useState(false);
  const [demos, setDemos] = useState(true);
  const leaderboard = useLeaderboardProfile();

  useEffect(() => {
    let live = true;
    api.quiz(quizId)
      .then(result => { if (live) setQuiz(result); })
      .catch((e: Error) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 404) setQuiz(null);
        else setError(e.message);
      });
    return () => { live = false; };
  }, [quizId]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Enter your name to continue.');
    setBusy(true);
    setError(null);
    try {
      const profileToken = await leaderboard.tokenFor(name.trim());
      const { token, room } = await api.createRoom(quizId, name.trim(), mode, profileToken,
        mode === 'multiplayer' && listed ? 'public' : 'private', mode === 'multiplayer' && demos);
      saveToken(room.code, token);
      saveName(name.trim());
      if (mode === 'solo') {
        try { await api.start(room.code, token); } catch { /* the room can retry from its lobby */ }
      }
      navigate(href.room(room.code));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the room.');
      setBusy(false);
    }
  }

  if (quiz === null) {
    return (
      <div className="container">
        <AppBar />
        <section className="card center-card">
          <h1 className="card__title">Quiz not found</h1>
          <p className="sub">It may have been removed. Pick another quiz to continue.</p>
          <div><a className="btn btn--primary" href={href.home()}>All quizzes</a></div>
        </section>
      </div>
    );
  }

  return (
    <div className="container">
      <AppBar>
        <a className="btn btn--secondary" href={href.home()}><Icon name="arrowLeft" />All quizzes</a>
      </AppBar>

      <section className="page-head">
        <h1 className="display">Set up your game</h1>
        <p className="sub">{quiz ? `${quiz.title} · ${quiz.subject} · ${quiz.questionCount} questions` : 'Loading quiz…'}</p>
      </section>

      <div className="row">
        <form className="card col-main" style={{ padding: 24, gap: 24 }} onSubmit={submit} noValidate>
          <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
            <legend className="card__title" style={{ padding: 0, marginBottom: 12 }}>How do you want to play?</legend>
            <div className="choices">
              {modes.map(m => (
                <button key={m.id} type="button" className="choice" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                  <span className="choice__title">{m.title}<span className="radio">{mode === m.id && <Icon name="check" size={14} strokeWidth={2.5} />}</span></span>
                  <span className="choice__desc">{m.desc}</span>
                </button>
              ))}
            </div>
          </fieldset>

          <label className="field" style={{ maxWidth: 420 }}>Your name
            <input className="input" value={name} maxLength={32} autoFocus={!name} onChange={e => setName(e.target.value)} />
            <span className="field__hint">{mode === 'solo' ? 'Shown on your results.' : 'Other players see this in the lobby and scoreboard.'}</span>
          </label>

          {mode === 'multiplayer' && (
            <div className="list">
              <label><input type="checkbox" checked={listed} onChange={e => setListed(e.target.checked)} /> List this room for anyone to join</label>
              <label><input type="checkbox" checked={demos} onChange={e => setDemos(e.target.checked)} /> Play with Riya and Arjun (demo players)</label>
            </div>
          )}
          <LeaderboardOptIn profile={leaderboard} />

          {error && <Alert onClose={() => setError(null)}>{error}</Alert>}

          <div className="spread push-bottom" style={{ paddingTop: 20, borderTop: '1px solid var(--hairline)' }}>
            <span className="small">No account needed.</span>
            <button className="btn btn--primary btn--lg" disabled={busy || !quiz}>
              {busy ? 'Setting up…' : <>{mode === 'solo' ? 'Start practice' : 'Create room'}<Icon name="arrowRight" /></>}
            </button>
          </div>
        </form>

        <aside className="card col-side">
          <h2 className="card__title">What happens next</h2>
          <ol className="list">
            {steps[mode].map((text, i) => (
              <li key={text} className="li step" style={{ padding: '12px 16px', alignItems: 'flex-start' }}>
                <span className="well well--sm" style={{ width: 24, height: 24, borderRadius: 999, fontSize: 12 }}>{i + 1}</span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}
