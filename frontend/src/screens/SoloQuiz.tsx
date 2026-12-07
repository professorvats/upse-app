import { useState } from 'react';
import type { QuizSummary } from '../api';
import { QuizPicker } from '../components/QuizPicker';
import { QuestionCount } from '../components/QuestionCount';
import { Icon } from '../components/Icon';
import { useRoomActions } from '../components/OpenRooms';
import { href } from '../router';
import { Alert, AppBar } from '../components/ui';

export function SoloQuiz() {
  const actions = useRoomActions();
  const [selected, setSelected] = useState<QuizSummary>();
  const [mixed, setMixed] = useState(true);
  const [count, setCount] = useState(-1);
  const busy = actions.busy !== null;

  return (
    <div className="container">
      <AppBar />
      <main className="card room-setup solo-setup" id="main-content" tabIndex={-1}>
        <a className="back-link" href={href.browse('library')}><Icon name="arrowLeft" />Quiz library</a>
        <h1 className="hero__title">Solo quiz</h1>
        {actions.error && <Alert>{actions.error}</Alert>}
        <div className="inline" aria-label="Practice mode" role="group">
          <button type="button" className={mixed ? 'btn btn--primary' : 'btn btn--secondary'}
            aria-pressed={mixed} onClick={() => setMixed(true)}>Mixed General Studies</button>
          <button type="button" className={mixed ? 'btn btn--secondary' : 'btn btn--primary'}
            aria-pressed={!mixed} onClick={() => setMixed(false)}>Choose a topic</button>
        </div>
        {!mixed && <QuizPicker selected={selected} onChange={setSelected} disabled={busy}
          onSubjectChange={id => { if (id && id !== selected?.subjectId) setSelected(undefined); }} />}
        <form className="practice-form" onSubmit={event => {
          event.preventDefault();
          if (busy) return;
          if (mixed) void actions.startSolo('', Math.max(0, count));
          else if (selected) void actions.startSolo(selected.id, count < 0 ? undefined : count);
        }}>
          <QuestionCount publishedCount={mixed ? undefined : selected?.questionCount} value={mixed ? Math.max(0, count) : count} onChange={setCount} disabled={busy} />
          <p className="small">{mixed ? 'The timer gives you 72 seconds per question on average.'
            : count < 0 ? 'Play the published quiz with 30 seconds per question.' : selected?.subjectId === 'school-maths' ? 'Questions stay in your selected class.'
            : 'Starts with your selected topic and stays within its subject.'}</p>
          <button className="btn btn--accent btn--lg" disabled={busy || (!mixed && !selected)}>
            {busy ? 'Starting…' : 'Start quiz'}<Icon name="arrowRight" /></button>
        </form>
      </main>
    </div>
  );
}
