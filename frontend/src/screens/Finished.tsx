import { useState, type ReactNode } from 'react';
import type { Room, ReviewItem } from '../rooms';
import { href } from '../router';
import { closesIn, type RoomGame } from '../useRoom';
import { Icon } from '../components/Icon';
import { AppBar, Avatar } from '../components/ui';
import { InviteCard } from './Room';

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;
const textOf = (r: ReviewItem, id: string | null) => r.options.find(o => o.id === id)?.text ?? 'No answer';

export function Finished({ room, game, banner }: { room: Room; game: RoomGame; banner: ReactNode }) {
  const [missedOnly, setMissedOnly] = useState(false);
  const result = room.result ?? { score: 0, maxScore: room.quiz.questionCount, answeredCount: 0 };
  const standings = room.standings ?? { finished: [], playing: [], notStarted: [] };
  const mine = standings.finished.find(s => s.playerId === room.you.id);
  const others = standings.finished.length - 1;
  const review = room.review ?? [];
  const missed = review.filter(r => r.selectedOptionId !== r.correctOptionId);
  const accuracy = result.maxScore ? Math.round((result.score / result.maxScore) * 100) : 0;
  const closed = room.status === 'closed';
  const pending = [
    ...standings.playing.map(p => ({ id: p.playerId, name: p.name, status: `Playing · Q${p.questionNumber}` })),
    ...standings.notStarted.map(p => ({ id: p.playerId, name: p.name, status: closed ? 'Did not start' : 'Waiting to start' })),
    ...(standings.invited ?? []).map(p => ({ id: p.profileId, name: p.name, status: 'Invited · Waiting to join' })),
  ];

  const headline = others === 0 ? `You scored ${result.score} of ${result.maxScore}`
    : mine?.rank === 1 ? `You’re 1st with ${result.score} of ${result.maxScore}`
    : `You’re ${ordinal(mine?.rank ?? 1)} with ${result.score} of ${result.maxScore}`;

  return (
    <div className="container results-page">
      <AppBar>
        <div className="inline">
          <a className="btn btn--secondary" href={href.home()}>Home</a>
          <a className="btn btn--primary" href={room.mode === 'solo' ? href.soloQuiz() : href.quiz(room.quiz.id)}><Icon name="replay" />Play again</a>
        </div>
      </AppBar>

      <section className="page-head">
        <h1 className="display">{headline}</h1>
        <p className="sub">
          {room.quiz.title}{room.mode === 'solo' ? ' · Solo quiz' : <> · {others === 0 ? 'First to finish in this room' : `${standings.finished.length} finished`}
          {' · '}{closed ? (standings.playing.length ? 'Room closed to new starts' : 'Room closed, final standings') : closesIn(room.closesAt, game.serverNow())}</>}
        </p>
      </section>

      {banner}

      <div className="row">
        <div className="col-main">
          <section className="card review-card" style={{ gap: 12 }}>
            <div className="spread">
              <h2 className="card__title">Your answers</h2>
              <span className="small">{missed.length ? `${missed.length} to revise` : 'Clean sweep'}</span>
            </div>
            <div className="inline" role="group" aria-label="Filter answer review">
              <button className={'pill' + (!missedOnly ? ' pill--on' : '')} aria-pressed={!missedOnly} onClick={() => setMissedOnly(false)}>All answers ({review.length})</button>
              <button className={'pill' + (missedOnly ? ' pill--on' : '')} aria-pressed={missedOnly} onClick={() => setMissedOnly(true)}>To revise ({missed.length})</button>
            </div>
            {missedOnly && !missed.length && <p className="small">You answered every question correctly.</p>}
            <ol className="list">
              {(missedOnly ? missed : review).map(r => {
                const ok = r.selectedOptionId === r.correctOptionId;
                return (
                  <li key={r.id} className="li" style={{ alignItems: 'flex-start', padding: 14 }}>
                    <span className="well well--sm">{r.number}</span>
                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span className="li__title" style={{ fontSize: 16, lineHeight: '20px' }}>{r.prompt}</span>
                      <div className="inline">
                        {ok ? (
                          <span className="badge badge--success"><Icon name="check" size={12} strokeWidth={2.5} />{textOf(r, r.selectedOptionId)}</span>
                        ) : (
                          <>
                            <span className="badge badge--danger"><Icon name="x" size={12} strokeWidth={2.5} />You: {textOf(r, r.selectedOptionId)}</span>
                            <span className="badge badge--success"><Icon name="check" size={12} strokeWidth={2.5} />Answer: {textOf(r, r.correctOptionId)}</span>
                          </>
                        )}
                      </div>
                      <span className="small" style={{ lineHeight: '18px', color: 'var(--ink-muted)' }}>{r.explanation}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
          {!closed && room.mode !== 'solo' && <InviteCard room={room} game={game} title="Challenge more people" />}
        </div>

        <aside className="col-side">
          <div className="stats" style={{ flex: 'none' }}>
            <div className="stat">
              <span className="stat__icon"><Icon name="check" /></span>
              <div><div className="stat__value">{result.score}<span className="stat__unit">/{result.maxScore}</span></div><div className="small">Correct answers</div></div>
            </div>
            <div className="stat">
              <span className="stat__icon"><Icon name="target" /></span>
              <div><div className="stat__value">{accuracy}<span className="stat__unit">%</span></div><div className="small">Accuracy</div></div>
            </div>
          </div>

          {room.mode !== 'solo' && <section className="card" style={{ gap: 16 }}>
            <div className="spread">
              <h2 className="card__title">Room standings</h2>
              {(!closed || standings.playing.length > 0) && <span className="badge badge--neutral"><span className="dot" />Updates live</span>}
            </div>
            <ol className="list">
              {standings.finished.map(s => {
                const you = s.playerId === room.you.id;
                return (
                  <li key={s.playerId} className={`li li--lg${you ? ' li--you' : ''}`} style={{ flexWrap: 'nowrap' }}>
                    <span className="rank">{s.rank}</span>
                    <Avatar id={s.playerId} name={s.name} large />
                    <span className="li__name" style={{ fontSize: 15 }}>{s.name}{you && ' (you)'}</span>
                    {s.isDemo && <span className="badge badge--neutral">Practice</span>}
                    <span className="small time">{seconds(s.totalTimeMs)}</span>
                    <span className="score" aria-label={`${s.score} points`}>{s.score}</span>
                  </li>
                );
              })}
            </ol>
            {pending.length > 0 && (
              <ul className="list" aria-label="Unranked players">
                {pending.map(p => (
                  <li key={p.id} className="li">
                    <Avatar id={p.id} name={p.name} />
                    <span className="li__name">{p.name}</span>
                    <span className="badge badge--neutral">{p.status}</span>
                  </li>
                ))}
              </ul>
            )}
            {!closed && others === 0 && pending.length === 0 && (
              <div className="standings-opening">
                <Icon name="users" /><span>Waiting for other players</span>
              </div>
            )}
          </section>}
        </aside>
      </div>
    </div>
  );
}
