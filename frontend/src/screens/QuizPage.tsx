import { useEffect, useState } from 'react';
import { api, type QuizSummary } from '../api';
import { CreateRoomForm } from '../components/CreateRoomForm';
import { href } from '../router';
import { Icon } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';
import { OpenRoomList, usePublicRooms, useRoomActions } from '../components/OpenRooms';


export function QuizPage({ quizId }: { quizId: string }) {
  const [quiz, setQuiz] = useState<QuizSummary | null | undefined>(undefined);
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
    <div className="container">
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
          <CreateRoomForm quizId={quiz?.id} actions={actions} />
        </aside>
      </div>
    </div>
  );
}
