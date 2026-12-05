import { useEffect, useState } from 'react';
import { api, type QuizSummary } from '../api';
import { DURATIONS, type DurationHours, type Visibility } from '../rooms';
import { href } from '../router';
import { Icon } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';
import { OpenRoomList, usePublicRooms, useRoomActions } from '../components/OpenRooms';

const durationLabel: Record<DurationHours, string> = { 1: '1 hour', 24: '24 hours', 72: '3 days', 168: '7 days' };

export function QuizPage({ quizId }: { quizId: string }) {
  const [quiz, setQuiz] = useState<QuizSummary | null | undefined>(undefined);
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [demos, setDemos] = useState(true);
  const [hours, setHours] = useState<DurationHours>(24);
  const open = usePublicRooms({ quizId });
  const actions = useRoomActions();

  useEffect(() => {
    let live = true;
    api.quiz(quizId).then(q => { if (live) setQuiz(q); }).catch(() => { if (live) setQuiz(null); });
    return () => { live = false; };
  }, [quizId]);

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
    <div className="container container--fit">
      <AppBar>
        <a className="btn btn--secondary" href={href.home()}><Icon name="arrowLeft" />All quizzes</a>
      </AppBar>

      <section className="page-head">
        <h1 className="display">{quiz?.title ?? 'Loading quiz…'}</h1>
        <p className="sub">{quiz ? `${quiz.subject} · ${quiz.questionCount} questions · 30 seconds each · play at your own pace` : ' '}</p>
      </section>

      {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}

      <div className="row">
        <div className="col-main">
          <section className="card">
            <div className="spread">
              <h2 className="card__title">Open rooms for this quiz</h2>
              {open.demo && <span className="badge badge--neutral">Demo rooms</span>}
            </div>
            <OpenRoomList list={open.list} error={open.error} showQuiz={false} busy={actions.busy} onJoin={actions.join}
              empty="Nobody has an open room for this quiz yet. Start one and let anyone join." />
          </section>
          <Leaderboard quizId={quizId} />
        </div>

        <aside className="col-side">
          <section className="card card--hero grow" style={{ gap: 20 }}>
            <div>
              <h2 className="hero__title">Start a room</h2>
              <p className="sub" style={{ marginTop: 4 }}>Play right away. Others can join and play it until the room closes.</p>
            </div>

            <fieldset className="fieldset">
              <legend className="field">Who can join</legend>
              <div className="list">
                <Choice on={visibility === 'private'} onClick={() => setVisibility('private')} title="Invite only"
                  desc="People join with your code or link. Keep it to yourself to practise alone." />
                <Choice on={visibility === 'public'} onClick={() => setVisibility('public')} title="Open to everyone"
                  desc="Listed in open rooms, so anyone can join and compete." />
              </div>
            </fieldset>

            <fieldset className="fieldset">
              <legend className="field">Room stays open for</legend>
              <div className="tabs" role="radiogroup" style={{ display: 'flex' }}>
                {DURATIONS.map(h => (
                  <button key={h} type="button" className="tab" role="radio" aria-checked={hours === h} aria-selected={hours === h}
                    style={{ flex: 1 }} onClick={() => setHours(h)}>{durationLabel[h]}</button>
                ))}
              </div>
            </fieldset>

            <label><input type="checkbox" checked={demos} onChange={e => setDemos(e.target.checked)} /> Include Riya and Arjun as practice opponents</label>
            <button className="btn btn--primary btn--lg btn--block push-bottom" disabled={!quiz || actions.busy !== null}
              onClick={() => actions.create(quizId, hours, visibility, demos)}>
              {actions.busy === 'create' ? 'Creating…' : <>Create room<Icon name="arrowRight" /></>}
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Choice({ on, onClick, title, desc }: { on: boolean; onClick: () => void; title: string; desc: string }) {
  return (
    <button type="button" className="choice choice--compact" aria-pressed={on} onClick={onClick}>
      <span className="choice__title">{title}<span className="radio">{on && <Icon name="check" size={14} strokeWidth={2.5} />}</span></span>
      <span className="choice__desc">{desc}</span>
    </button>
  );
}
