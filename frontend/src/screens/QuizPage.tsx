import { useEffect, useState } from 'react';
import { api, ApiError, type QuizSummary } from '../api';
import { QuizSetup } from '../components/CreateRoomForm';
import { href } from '../router';
import { Alert, AppBar } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';
import { OpenRoomList, usePublicRooms, useRoomActions } from '../components/OpenRooms';

export function QuizPage({ quizId }: { quizId: string }) {
  const [quiz, setQuiz] = useState<QuizSummary>();
  const [error, setError] = useState<'missing' | 'connection'>();
  const [attempt, setAttempt] = useState(0);
  const open = usePublicRooms({ quizId });
  const actions = useRoomActions();

  useEffect(() => {
    let live = true;
    api.quiz(quizId).then(q => { if (live) setQuiz(q); }).catch((err: unknown) => {
      if (live) setError(err instanceof ApiError && err.status === 404 ? 'missing' : 'connection');
    });
    return () => { live = false; };
  }, [quizId, attempt]);

  return (
    <div className="container">
      <AppBar />
      <main className="home-main" id="main-content" tabIndex={-1}>
        {!quiz ? <section className="card quiz-state">
          <h1 className="hero__title">{error === 'missing' ? 'Quiz not found' : error ? 'Couldn’t load this quiz' : 'Loading quiz…'}</h1>
          {error === 'missing' && <a href={href.browse('library')}>Browse quizzes</a>}
          {error === 'connection' && <>
            <p className="sub">Check your connection and try again.</p>
            <div><button className="btn btn--primary" onClick={() => { setError(undefined); setAttempt(value => value + 1); }}>Try again</button></div>
          </>}
        </section> : <>
          {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}

          <div className="quiz-detail-grid">
            <QuizSetup quiz={quiz} actions={actions} />
            <div className="col-main">
              <section className="card">
                <div className="spread">
                  <h2 className="card__title">Public rooms for this quiz</h2>
                  {open.demo && <span className="badge badge--neutral">Demo rooms</span>}
                </div>
                <OpenRoomList list={open.list} error={open.error} onRetry={open.retry} showQuiz={false}
                  busy={actions.busy} onJoin={actions.join} empty="No public rooms yet." />
              </section>
              <Leaderboard quizId={quizId} />
            </div>
          </div>
        </>}
      </main>
    </div>
  );
}
