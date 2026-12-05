import { useEffect, useRef, type ReactNode } from 'react';
import { ROUND_MS, type Room } from '../rooms';
import { useTicker, type RoomGame } from '../useRoom';
import { Icon } from '../components/Icon';
import { AppBar, Progress } from '../components/ui';
import { PlayerStatusList } from './Room';

const LETTERS = 'ABCDEFGH';
const RING = 2 * Math.PI * 52;

export function Play({ room, game, banner }: { room: Room; game: RoomGame; banner: ReactNode }) {
  const question = room.question!;
  const reveal = room.reveal;
  const picked = room.you.selectedOptionId;
  useTicker(!reveal);

  const remainingMs = reveal || room.deadlineAt === null ? 0 : Math.max(0, room.deadlineAt - game.serverNow());
  const secs = Math.ceil(remainingMs / 1000);
  const timeUp = !reveal && secs === 0;
  const low = !reveal && secs <= 10;
  const last = question.number >= room.quiz.questionCount;

  // When the local countdown hits zero, ask the server once so it records the timeout and reveals.
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (timeUp && !game.busy && askedFor.current !== question.id) {
      askedFor.current = question.id;
      game.refresh();
    }
  }, [timeUp, question.id, game]);

  // Move focus to Next once the answer is revealed, for keyboard players.
  const nextRef = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [question.id]);
  const reviewing = Boolean(reveal);
  useEffect(() => { if (reviewing) nextRef.current?.focus(); }, [reviewing, question.id]);

  const advance = game.advance;
  useEffect(() => {
    if (!reviewing || room.feedback || game.busy || game.actionError) return;
    const timer = window.setTimeout(() => advance(question.id), 2500);
    return () => window.clearTimeout(timer);
  }, [reviewing, room.feedback, game.busy, game.actionError, question.id, advance]);

  const outcome = !reveal ? null : picked === null ? 'timeout' : picked === reveal.correctOptionId ? 'correct' : 'wrong';

  return (
    <div className="container container--fit" style={{ gap: 24 }}>
      <AppBar>
        <Progress current={question.number} total={room.quiz.questionCount} done={!!reveal} />
        <span className="code-chip">{room.code}</span>
      </AppBar>

      {banner}

      <div className="row">
        <div className="col-main">
          <section className="card card--hero" style={{ paddingBlock: 28 }}>
            <div className="inline">
              <span className="badge badge--neutral">{room.quiz.subject}</span>
              <span className="badge badge--neutral">1 point</span>
            </div>
            <h1 className="question" ref={heading} tabIndex={-1}>{question.prompt}</h1>
          </section>

          <section className="card grow card--scroll" style={{ gap: 16 }}>
            <div className="spread">
              <h2 className="card__title">{reveal ? 'Answer' : 'Choose one'}</h2>
              {!reveal && <span className="small">Your first tap locks your answer</span>}
              {outcome === 'correct' && <span className="badge badge--lg badge--success"><Icon name="check" size={14} strokeWidth={2.5} />Correct · +1 point</span>}
              {outcome === 'wrong' && <span className="badge badge--lg badge--danger"><Icon name="x" size={14} strokeWidth={2.5} />Not this time</span>}
              {outcome === 'timeout' && <span className="badge badge--lg badge--warning"><Icon name="clock" size={14} />Time’s up · no point</span>}
            </div>

            <div className="options" role="group" aria-label="Answer options">
              {question.options.map((o, i) => {
                if (reveal) {
                  const right = o.id === reveal.correctOptionId;
                  const mine = o.id === picked;
                  const cls = right ? 'option option--right' : mine ? 'option option--wrong' : 'option option--dim';
                  return (
                    <div key={o.id} className={cls}>
                      <span className="option__key">{right ? <Icon name="check" strokeWidth={2.5} /> : mine ? <Icon name="x" strokeWidth={2.5} /> : LETTERS[i]}</span>
                      <span className="option__text">{o.text}</span>
                      {(right || mine) && <span className="option__tag">{mine ? 'Your answer' : 'Correct answer'}</span>}
                    </div>
                  );
                }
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

            {reveal && (
              <div className="why">
                <span className="stat__icon" style={{ flex: 'none' }}><Icon name="bulb" /></span>
                <div>
                  <h3 className="card__title" style={{ fontSize: 15 }}>Why</h3>
                  <p style={{ fontSize: 15, lineHeight: '22px' }}>{reveal.explanation}</p>
                </div>
              </div>
            )}

            {reveal && !room.feedback && (
              <div className="push-bottom" style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button ref={nextRef} className="btn btn--primary btn--lg" disabled={game.busy} onClick={() => game.advance(question.id)}>
                  {last ? 'See results' : 'Next question'}<Icon name="arrowRight" />
                </button>
              </div>
            )}
          </section>
        </div>

        <aside className="col-side">
          <section className="card timer" aria-label="Time left">
            <div className="timer__ring">
              <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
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
              <span className="card__title">{reveal ? (picked ? 'Locked in' : 'Time’s up') : timeUp ? 'Time’s up' : 'Time left'}</span>
              {low && !timeUp && <span className="badge badge--warning" style={{ alignSelf: 'flex-start' }}>Hurry up</span>}
              <span className="small" role="status">{reveal ? (last ? 'Opening results…' : 'Next question in a moment…') : 'Answer before the timer runs out.'}</span>
            </div>
          </section>

          <section className="card grow">
            <h2 className="card__title">In this room</h2>
            <PlayerStatusList room={room} />
          </section>
        </aside>
      </div>
    </div>
  );
}
