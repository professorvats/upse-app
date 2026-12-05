import { useEffect, useState } from 'react';
import { api, type QuizSummary } from '../api';
import { QuizPicker } from '../components/QuizPicker';
import { Icon } from '../components/Icon';
import { useRoomActions } from '../components/OpenRooms';
import { Alert, AppBar } from '../components/ui';
import { href } from '../router';

export function SoloQuiz() {
  const actions = useRoomActions();
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [quizId, setQuizId] = useState('');
  const selected = quizzes.find(q => q.id === quizId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.quizzes()
      .then(list => { if (active) setQuizzes(list); })
      .catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <div className="container">
      <AppBar><a className="btn btn--secondary" href={href.home()}>Home</a></AppBar>
      <main className="card room-setup solo-setup">
        <h1 className="hero__title">Solo quiz</h1>
        {(error || actions.error) && <Alert>{error || actions.error}</Alert>}
        <QuizPicker catalog={quizzes} value={quizId} onChange={setQuizId} disabled={loading || actions.busy !== null} />
        <p className="small quiz-info" role="status">{loading ? 'Loading quizzes…' : selected && `${selected.questionCount} questions · 30 seconds each`}</p>
        <div><button className="btn btn--accent btn--lg" disabled={!selected || actions.busy !== null}
          onClick={() => actions.startSolo(quizId)}>{actions.busy ? 'Starting…' : 'Start quiz'}<Icon name="arrowRight" /></button></div>
      </main>
    </div>
  );
}
