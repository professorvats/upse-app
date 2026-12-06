import { useState } from 'react';
import type { QuizSummary } from '../api';
import { QuizPicker } from '../components/QuizPicker';
import { Icon } from '../components/Icon';
import { useRoomActions } from '../components/OpenRooms';
import { href } from '../router';
import { Alert, AppBar } from '../components/ui';

export function SoloQuiz() {
  const actions = useRoomActions();
  const [selected, setSelected] = useState<QuizSummary>();

  return (
    <div className="container">
      <AppBar />
      <main className="card room-setup solo-setup" id="main-content" tabIndex={-1}>
        <a className="back-link" href={href.browse('library')}><Icon name="arrowLeft" />Quiz library</a>
        <h1 className="hero__title">Solo quiz</h1>
        {actions.error && <Alert>{actions.error}</Alert>}
        <QuizPicker selected={selected} onChange={setSelected} disabled={actions.busy !== null}
          onSubjectChange={id => { if (id && id !== selected?.subjectId) setSelected(undefined); }} />
        {selected && <p className="small quiz-info" role="status">{selected.questionCount} questions · 30 seconds each</p>}
        <div><button className="btn btn--accent btn--lg" disabled={!selected || actions.busy !== null}
          onClick={() => selected && actions.startSolo(selected.id)}>{actions.busy ? 'Starting…' : 'Start quiz'}<Icon name="arrowRight" /></button></div>
      </main>
    </div>
  );
}
