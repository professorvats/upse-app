import type { ReactNode } from 'react';
import type { Room } from '../api';
import type { useRoom } from '../useRoom';
import { Icon } from '../components/Icon';
import { AppBar, Progress } from '../components/ui';
import { PlayerList } from './PlayerList';

const LETTERS = 'ABCDEFGH';

export function Review({ room, game, banner }: { room: Room; game: ReturnType<typeof useRoom>; banner: ReactNode }) {
  const question = room.question!;
  const reveal = room.reveal!;
  const mine = room.you.selectedOptionId;
  const correct = mine === reveal.correctOptionId;
  const last = question.number >= room.quiz.questionCount;
  const solo = room.mode === 'solo';

  return (
    <div className="container" style={{ gap: 24 }}>
      <AppBar>
        <Progress current={question.number} total={room.quiz.questionCount} done />
        {!solo && <span className="code-chip">{room.code}</span>}
      </AppBar>

      {banner}

      <div className="row">
        <div className="col-main">
          <section className="card grow" style={{ padding: 24, gap: 20 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {correct ? (
                <span className="badge badge--lg badge--success" style={{ alignSelf: 'flex-start' }}><Icon name="check" size={14} strokeWidth={2.5} />Correct · +1 point</span>
              ) : (
                <span className="badge badge--lg badge--danger" style={{ alignSelf: 'flex-start' }}>
                  <Icon name="x" size={14} strokeWidth={2.5} />{mine ? 'Not this time · no point' : 'No answer · no point'}
                </span>
              )}
              <h1 className="question">{question.prompt}</h1>
            </div>
            <div className="options">
              {question.options.map((o, i) => {
                const isRight = o.id === reveal.correctOptionId;
                const isMine = o.id === mine;
                if (isRight) {
                  return (
                    <div key={o.id} className="option option--right">
                      <span className="option__key"><Icon name="check" strokeWidth={2.5} /></span>
                      <span className="option__text">{o.text}</span>
                      <span className="option__tag">{isMine ? 'Your answer' : 'Correct answer'}</span>
                    </div>
                  );
                }
                if (isMine) {
                  return (
                    <div key={o.id} className="option option--wrong">
                      <span className="option__key"><Icon name="x" strokeWidth={2.5} /></span>
                      <span className="option__text">{o.text}</span>
                      <span className="option__tag">Your answer</span>
                    </div>
                  );
                }
                return (
                  <div key={o.id} className="option option--dim">
                    <span className="option__key">{LETTERS[i]}</span>
                    <span className="option__text">{o.text}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card card--hero" style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <span className="stat__icon" style={{ width: 36, height: 36, flex: 'none' }}><Icon name="bulb" /></span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <h2 className="card__title">Why</h2>
              <p style={{ fontSize: 16, lineHeight: '24px', maxWidth: 620 }}>{reveal.explanation}</p>
            </div>
          </section>
        </div>

        <aside className="col-side">
          <section className="card grow" style={{ gap: 12 }}>
            <h2 className="card__title">{solo ? 'Your score' : 'Scores'}</h2>
            <PlayerList room={room} ranked={!solo} />
          </section>

          <section className="card" style={{ gap: 12 }}>
            {room.you.isHost ? (
              <>
                <p className="small" style={{ fontSize: 14, color: 'var(--ink-muted)' }}>
                  {last ? 'That was the last question.' : `Question ${question.number + 1} of ${room.quiz.questionCount} is next.`}
                  {!solo && ' Everyone moves on when you continue.'}
                </p>
                <button className="btn btn--primary btn--lg btn--block" disabled={game.busy} onClick={() => game.advance(question.id)}>
                  {last ? 'See final results' : 'Next question'}<Icon name="arrowRight" />
                </button>
              </>
            ) : (
              <span className="inline" style={{ gap: 10, fontSize: 14, color: 'var(--ink-muted)' }}>
                <span className="dot dot--pulse" />Waiting for the host to continue
              </span>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
