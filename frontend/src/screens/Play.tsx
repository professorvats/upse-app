import { useEffect, useRef, type ReactNode } from 'react';
import { ROUND_MS, type Room } from '../rooms';
import { useTicker, type RoomGame } from '../useRoom';
import { AppBar, Progress } from '../components/ui';
import { PlayerStatusList } from './Room';

const LETTERS = 'ABCDEFGH';
const RING = 2 * Math.PI * 52;

export function Play({ room, game, banner }: { room: Room; game: RoomGame; banner: ReactNode }) {
  const question = room.question!;
  useTicker(true, 100);
  const remainingMs = Math.max(0, Math.min(ROUND_MS, (room.deadlineAt ?? 0) - game.serverNow()));
  const secs = Math.ceil(remainingMs / 1000);
  const timeUp = secs === 0;
  const low = secs <= 10;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [question.id]);
  const advance = game.advance;
  const ready = room.canAdvance || timeUp;
  const advanced = useRef('');
  useEffect(() => {
    if (!ready || game.busy || advanced.current === question.id) return;
    advanced.current = question.id;
    void advance(question.id);
  }, [ready, question.id, game.busy, advance]);

  return (
    <div className="container quiz-play">
      <AppBar>
        <Progress current={question.number} total={room.quiz.questionCount} done={false} />
        {room.mode !== 'solo' && <span className="code-chip">{room.code}</span>}
      </AppBar>

      {banner}

      <div className="row">
        <div className="col-main">
          <section className="card card--hero quiz-prompt">
            <div className="inline">
              <span className="badge badge--neutral">{room.quiz.subject}</span>
              <span className="badge badge--neutral">1 point</span>
            </div>
            <h1 className="question" ref={heading} tabIndex={-1}>{question.prompt}</h1>
          </section>

          <section className="card grow" style={{ gap: 16 }}>
            <div className="spread">
              <h2 className="card__title">Choose one</h2>
              <span className="small">Review your answers at the end</span>
            </div>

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
                  <button key={o.id} className="option" disabled={game.busy} onClick={() => game.answer(question.id, o.id)}>
                    <span className="option__key">{LETTERS[i]}</span><span className="option__text">{o.text}</span>
                  </button>
                );
              })}
            </div>

            {ready && game.actionError && <button className="btn btn--secondary" onClick={() => advance(question.id)}>Continue</button>}
          </section>
        </div>

        <aside className="col-side">
          <section className="card timer" aria-label="Time left">
            <div className="timer__ring">
              <svg key={question.id} width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="52" fill="none" stroke="var(--hairline)" strokeWidth="8" />
                <circle cx="60" cy="60" r="52" fill="none" stroke={low ? 'var(--warning)' : 'var(--accent)'} strokeWidth="8"
                  strokeLinecap="round" strokeDasharray={`${(RING * Math.min(1, remainingMs / ROUND_MS)).toFixed(1)} ${RING.toFixed(1)}`} />
              </svg>
              <div className="timer__num">
                <span className="timer__secs" role="timer" aria-live="off">{secs}</span>
                <span className="small" style={{ fontSize: 12 }}>seconds</span>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span className="card__title">{timeUp ? 'Time’s up' : 'Time left'}</span>
              <span className="small" role="status">{low && !timeUp ? 'Less than ten seconds left.' : 'Answer before the timer runs out.'}</span>
            </div>
          </section>

          {room.mode !== 'solo' && <section className="card grow">
            <h2 className="card__title">In this room</h2>
            <PlayerStatusList room={room} />
          </section>}
        </aside>
      </div>
    </div>
  );
}
