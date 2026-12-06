import { useEffect, useRef, type ReactNode } from 'react';
import type { Room, ReviewItem } from '../rooms';
import { Icon } from '../components/Icon';
import { AppBar, Avatar, PlayerName } from '../components/ui';

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;
const textOf = (r: ReviewItem, id: string | null) => r.options.find(o => o.id === id)?.text ?? 'No answer';

export function Finished({ room, banner }: { room: Room; banner: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);
  const result = room.result ?? { score: 0, maxScore: room.quiz.questionCount, answeredCount: 0 };
  const standings = room.standings ?? { finished: [], playing: [], notStarted: [] };
  const others = standings.finished.length - 1;
  const review = room.review ?? [];
  const missed = review.filter(r => r.selectedOptionId !== r.correctOptionId);
  const accuracy = result.maxScore ? Math.round((result.score / result.maxScore) * 100) : 0;
  const closed = room.status === 'closed';
  const pending = [
    ...standings.playing.map(p => ({ id: p.playerId, name: p.name, tone: 'accent', status: `Playing · Q${p.questionNumber}` })),
    ...standings.notStarted.map(p => ({ id: p.playerId, name: p.name, tone: closed ? 'neutral' : 'warning', status: closed ? 'Did not start' : 'Waiting to start' })),
    ...(standings.invited ?? []).map(p => ({ id: p.profileId, name: p.name, tone: 'warning', status: 'Invited · Waiting to join' })),
  ];

  return (
    <div className="container results-page">
      <AppBar />
      <main className="home-main" id="main-content" tabIndex={-1}>
        {banner}

        <div className="row">
          <div className="col-main">
            <section className="card review-card" style={{ gap: 12 }}>
              <div className="spread">
                <h1 className="card__title" ref={heading} tabIndex={-1}>Your answers</h1>
                <span className="small">{missed.length ? `${missed.length} to revise` : 'Clean sweep'}</span>
              </div>
              <ol className="list">
                {review.map(r => {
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
                      <PlayerName name={s.name} practice={s.isDemo} you={you} />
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
                      <span className={`badge badge--${p.tone}`}>{p.status}</span>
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
      </main>
    </div>
  );
}
