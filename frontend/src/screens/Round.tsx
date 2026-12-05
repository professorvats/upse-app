import type { ReactNode } from 'react';
import type { Room } from '../api';
import { useRoom, useTicker } from '../useRoom';
import { Icon } from '../components/Icon';
import { AppBar, Progress } from '../components/ui';
import { PlayerList } from './PlayerList';

const ROUND_SECONDS = 30;
const LETTERS = 'ABCDEFGH';
const RING = 2 * Math.PI * 52;

export function Round({ room, game, banner }: { room: Room; game: ReturnType<typeof useRoom>; banner: ReactNode }) {
  useTicker(true);
  const question = room.question!;
  const picked = room.you.selectedOptionId;
  const remainingMs = Math.max(0, (room.deadlineAt ?? 0) - game.serverNow());
  const secs = Math.ceil(remainingMs / 1000);
  const fraction = Math.min(1, remainingMs / (ROUND_SECONDS * 1000));
  const low = secs <= 10;
  const timeUp = secs === 0;
  const waiting = room.players.filter(p => !p.hasAnswered && p.id !== room.you.id);
  const answered = room.players.filter(p => p.hasAnswered).length;
  const solo = room.mode === 'solo';

  const timerTitle = timeUp ? 'Time’s up' : picked ? 'Locked in' : 'Time left';
  const timerSub = timeUp
    ? 'Revealing the answer…'
    : picked
      ? waiting.length ? `Waiting for ${listNames(waiting.map(p => p.name))}.` : 'Revealing the answer…'
      : solo ? 'Answer before the timer runs out.' : 'The round closes when everyone answers or time runs out.';

  return (
    <div className="container" style={{ gap: 24 }}>
      <AppBar>
        <Progress current={question.number} total={room.quiz.questionCount} />
        {!solo && <span className="code-chip">{room.code}</span>}
      </AppBar>

      {banner}

      <div className="row">
        <div className="col-main">
          <section className="card card--hero" style={{ paddingBlock: 28 }}>
            <div className="inline">
              <span className="badge badge--neutral">{room.quiz.subject}</span>
              <span className="badge badge--neutral">1 point</span>
            </div>
            <h1 className="question">{question.prompt}</h1>
          </section>

          <section className="card grow" style={{ gap: 12 }}>
            <div className="spread">
              <h2 className="card__title">Choose one</h2>
              <span className="small">Your first tap locks your answer</span>
            </div>
            <div className="options" role="group" aria-label="Answer options">
              {question.options.map((o, i) => {
                const mine = picked === o.id;
                if (mine) {
                  return (
                    <div key={o.id} className="option option--mine" aria-live="polite">
                      <span className="option__key">{LETTERS[i]}</span>
                      <span className="option__text">{o.text}</span>
                      <span className="option__tag"><Icon name="lock" size={14} strokeWidth={2} />Locked in</span>
                    </div>
                  );
                }
                if (picked || timeUp) {
                  return (
                    <div key={o.id} className="option option--dim">
                      <span className="option__key">{LETTERS[i]}</span>
                      <span className="option__text">{o.text}</span>
                    </div>
                  );
                }
                return (
                  <button key={o.id} className="option" disabled={game.busy} onClick={() => game.answer(question.id, o.id)}>
                    <span className="option__key">{LETTERS[i]}</span>
                    <span className="option__text">{o.text}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="col-side">
          <section className="card timer" aria-label="Time left">
            <div className="timer__ring">
              <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="52" fill="none" stroke="var(--hairline)" strokeWidth="8" />
                <circle cx="60" cy="60" r="52" fill="none" stroke={low ? 'var(--warning)' : 'var(--accent)'} strokeWidth="8"
                  strokeLinecap="round" strokeDasharray={`${(RING * fraction).toFixed(1)} ${RING.toFixed(1)}`} />
              </svg>
              <div className="timer__num">
                <span className="timer__secs" role="timer" aria-live="off">{secs}</span>
                <span className="small" style={{ fontSize: 12 }}>seconds</span>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
              <span className="card__title">{timerTitle}</span>
              {low && !timeUp && !picked && <span className="badge badge--warning" style={{ alignSelf: 'flex-start' }}>Hurry up</span>}
              <span className="small">{timerSub}</span>
            </div>
          </section>

          <section className="card grow" style={{ gap: 12 }}>
            <div className="spread">
              <h2 className="card__title">{solo ? 'Your score' : 'Players'}</h2>
              {!solo && <span className="badge badge--accent">{answered} of {room.players.length} answered</span>}
            </div>
            <PlayerList room={room} renderStatus={p => p.hasAnswered
              ? <span className="badge badge--accent"><Icon name="check" size={12} strokeWidth={2.5} />Answered</span>
              : <span className="badge badge--neutral" style={{ color: 'var(--ink-muted)' }}>Thinking</span>} />
          </section>
        </aside>
      </div>
    </div>
  );
}

function listNames(names: string[]) {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
