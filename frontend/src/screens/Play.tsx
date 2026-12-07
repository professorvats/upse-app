import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ROUND_MS, type Room } from '../rooms';
import { useTicker, type RoomGame } from '../useRoom';
import { useQuizSound } from '../components/QuizSound';
import { Icon, SubjectIcon } from '../components/Icon';
import { href } from '../router';
import { AppBar, Progress } from '../components/ui';
import { QuestionCredit } from '../components/QuestionCredit';

const LETTERS = 'ABCDEFGH';

export function Play({ room, game, banner }: { room: Room; game: RoomGame; banner: ReactNode }) {
  const question = room.question!;
  const sound = useQuizSound();
  const [pendingOption, setPendingOption] = useState('');
  async function submit(optionId: string) {
    setPendingOption(optionId);
    sound.play('select');
    await game.answer(question.id, optionId);
    setPendingOption('');
  }
  useTicker(true);
  const remainingMs = Math.max(0, Math.min(room.sessionMinutes ? room.sessionMinutes * 60000 : ROUND_MS, (room.deadlineAt ?? 0) - game.serverNow()));
  const secs = Math.ceil(remainingMs / 1000);
  const timeUp = secs === 0;
  const low = secs <= 10;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [question.id]);
  const exitDialog = useRef<HTMLDialogElement>(null);
  const advance = game.advance;
  const ready = room.canAdvance || timeUp;
  const advanced = useRef('');
  useEffect(() => {
    if (!ready || game.busy || advanced.current === question.id) return;
    advanced.current = question.id;
    if (timeUp) sound.play('timeout');
    void advance(question.id);
  }, [ready, question.id, game.busy, advance]);

  return (
    <div className="container quiz-play">
      <AppBar onLeave={() => exitDialog.current?.showModal()} />
      <dialog ref={exitDialog} className="dialog" aria-labelledby="leave-quiz-title">
        <div className="card">
          <h2 className="hero__title" id="leave-quiz-title">Leave this quiz?</h2>
          <p className="sub">The timer keeps running. You can return from Progress and continue with the time left.</p>
          <div className="inline">
            <button className="btn btn--secondary" autoFocus onClick={() => exitDialog.current?.close()}>Keep playing</button>
            <a className="btn btn--primary" href={href.home()}>Leave quiz</a>
          </div>
        </div>
      </dialog>
      <main className="home-main" id="main-content" tabIndex={-1}>
        <div className="quiz-toolbar">
          <Progress current={question.number} total={room.quiz.questionCount} />
          <div className="quiz-clock" data-low={low}>
            <Icon name="clock" size={20} />
            <span role="timer" aria-live="off" aria-label="Time left">{timeUp ? 'Time’s up' : `${room.sessionMinutes ? Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') : secs + 's'} left`}</span>
            <span className="visually-hidden" role="status">{timeUp ? 'Time’s up' : low ? 'Ten seconds or less remaining.' : ''}</span>
          </div>
        </div>

        {banner}

        <div className="col-main">
          <section className="card card--hero quiz-prompt">
            <div className="inline">
              <span className="badge badge--neutral"><SubjectIcon subjectId={question.subjectId ?? room.quiz.subjectId} topicId={question.subjectId ? question.topicId : room.quiz.topicId} />{question.subject ?? room.quiz.subject}</span>
              {room.mode !== 'solo' && <span className="badge badge--neutral">Room {room.code}</span>}
            </div>
            <h1 className="question" ref={heading} tabIndex={-1}>{question.prompt}</h1>
            <QuestionCredit source={question.source} />
          </section>

          <section className="card quiz-answers">
            <h2 className="card__title" role="status">{pendingOption ? 'Submitting answer…' : 'Choose one'}</h2>

            <div className="options" role="group" aria-label="Answer options">
              {question.options.map((o, i) => {
                if (timeUp) {
                  return (
                    <div key={o.id} className="option option--dim">
                      <span className="option__key">{LETTERS[i]}</span><span className="option__text">{o.text}</span>
                    </div>
                  );
                }
                return (
                  <button key={o.id} className="option" disabled={game.busy} data-pending={pendingOption === o.id || undefined} onClick={() => void submit(o.id)}>
                    <span className="option__key">{LETTERS[i]}</span><span className="option__text">{o.text}</span>
                  </button>
                );
              })}
            </div>

            {ready && game.actionError && <button className="btn btn--secondary" onClick={() => advance(question.id)}>Continue</button>}
          </section>
        </div>
      </main>
    </div>
  );
}
