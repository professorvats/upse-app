import { useEffect, useState } from 'react';
import { api, ApiError, type QuizSummary } from '../api';
import { QuizPlayDialog } from '../components/CreateRoomForm';
import { href } from '../router';
import { AppBar } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';
import { useRoomActions } from '../components/OpenRooms';
import { RoomsHub } from './Home';

export function QuizPage({ quizId }: { quizId: string }) {
  const [quiz, setQuiz] = useState<QuizSummary>();
  const [error, setError] = useState<'missing' | 'connection'>();
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<'solo' | 'friends'>();
  const [roomRevision, setRoomRevision] = useState(0);
  const actions = useRoomActions();

  useEffect(() => {
    let live = true;
    api.quiz(quizId).then(result => { if (live) setQuiz(result); }).catch((err: unknown) => {
      if (live) setError(err instanceof ApiError && err.status === 404 ? 'missing' : 'connection');
    });
    return () => { live = false; };
  }, [quizId, attempt]);

  return <div className="container">
    <AppBar />
    <main className="home-main" id="main-content" tabIndex={-1}>
      {!quiz ? <section className="card quiz-state">
        {error ? <h1 className="hero__title">{error === 'missing' ? 'Quiz not found' : 'Couldn’t open this quiz'}</h1>
          : <div className="skeleton" aria-label="Opening quiz" />}
        {error === 'missing' && <a href={href.browse('library')}>Browse quizzes</a>}
        {error === 'connection' && <button className="btn btn--primary" onClick={() => { setError(undefined); setAttempt(value => value + 1); }}>Try again</button>}
      </section> : <>
        <header className="card quiz-page-header">
          <div><h1 className="hero__title">{quiz.title}</h1><p className="small">{quiz.subject} · {quiz.questionCount} questions</p></div>
          <button className="btn btn--primary" onClick={() => { actions.clearError(); setMode('solo'); }}>Play quiz</button>
        </header>
        <div className="quiz-overview">
          <RoomsHub key={roomRevision} quizId={quizId} onCreate={() => { actions.clearError(); setMode('friends'); }} />
          <Leaderboard quizId={quizId} />
        </div>
        {mode && <QuizPlayDialog target={{ quiz }} actions={actions} initialMode={mode} onClose={() => setMode(undefined)}
          onRoomCreated={() => setRoomRevision(value => value + 1)} />}
      </>}
    </main>
  </div>;
}
