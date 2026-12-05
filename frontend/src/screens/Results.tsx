import type { Room } from '../api';
import { href } from '../router';
import { Icon } from '../components/Icon';
import { AppBar, Avatar } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function Results({ room }: { room: Room }) {
  const review = room.review ?? [];
  const total = room.result?.maxScore ?? room.quiz.questionCount;
  const me = room.players.find(p => p.id === room.you.id);
  const myScore = room.result?.score ?? me?.score ?? 0;
  // Players with a higher score rank ahead; ties share a place.
  const place = room.players.filter(p => p.score > myScore).length + 1;
  const tied = room.players.filter(p => p.score === myScore).length > 1;
  const solo = room.mode === 'solo';
  const accuracy = total ? Math.round((myScore / total) * 100) : 0;
  const missed = review.filter(r => r.selectedOptionId !== r.correctOptionId);
  const textOf = (r: (typeof review)[number], id: string | null) => r.options.find(o => o.id === id)?.text ?? 'No answer';

  return (
    <div className="container">
      <AppBar>
        <div className="inline">
          <a className="btn btn--secondary" href={href.home()}>All quizzes</a>
          <a className="btn btn--primary" href={href.setup(room.quiz.id, room.mode)}><Icon name="replay" />Play again</a>
        </div>
      </AppBar>

      <section className="page-head">
        <h1 className="display">{solo ? `You scored ${myScore} of ${total}` : place === 1 && !tied ? 'You won' : `You ${tied ? 'tied for' : 'finished'} ${ordinal(place)}`}</h1>
        <p className="sub">{room.quiz.title}{solo ? ' · Solo practice' : ` · Room ${room.code} · ${room.players.length} players`}</p>
      </section>

      <div className="row">
        {!solo && (
          <section className="card card--hero" style={{ flex: '999 1 520px', minWidth: 0, gap: 20 }}>
            <div className="spread">
              <h2 className="card__title">Final scoreboard</h2>
              <span className="badge badge--neutral">Out of {total}</span>
            </div>
            <ol className="list">
              {room.players.map(p => {
                const rank = room.players.filter(other => other.score > p.score).length + 1;
                const you = p.id === room.you.id;
                return (
                  <li key={p.id} className={`li li--lg${you ? ' li--you' : ''}`} style={{ background: you ? undefined : '#fff', flexWrap: 'nowrap' }}>
                    <span style={{ width: 20, fontSize: 15, fontVariantNumeric: 'tabular-nums', color: you ? undefined : 'var(--ink-subtle)' }}>{rank}</span>
                    <Avatar id={p.id} name={p.name} large />
                    <span className="li__name" style={{ fontSize: 15 }}>{p.name}{p.isDemo && ' (demo)'}{you && ' (you)'}</span>
                    <div className="bar" aria-hidden="true"><div className="bar__fill" style={{ width: `${(p.score / Math.max(total, 1)) * 100}%` }} /></div>
                    <span className="score">{p.score}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        <div className="stats" style={solo ? { flex: '1 1 100%' } : undefined}>
          <div className="stat">
            <span className="stat__icon"><Icon name="check" /></span>
            <div><div className="stat__value">{myScore}<span className="stat__unit">/{total}</span></div><div className="small">Correct answers</div></div>
          </div>
          <div className="stat">
            <span className="stat__icon"><Icon name="target" /></span>
            <div><div className="stat__value">{accuracy}<span className="stat__unit">%</span></div><div className="small">Accuracy</div></div>
          </div>
          <div className="stat stat--wide">
            <span className="small">{missed.length ? 'Revise next' : 'Clean sweep'}</span>
            <span className="li__title">{missed.length ? missed[0].prompt : 'You answered every question correctly.'}</span>
            {missed.length > 1 && <span className="small" style={{ color: 'var(--ink-muted)' }}>Plus {missed.length - 1} more below.</span>}
          </div>
        </div>
      </div>

      <section className="card">
        <div className="spread">
          <h2 className="card__title">Your answers</h2>
          {!solo && <span className="small">Only you can see this review</span>}
        </div>
        <ol className="list">
          {review.map(r => {
            const ok = r.selectedOptionId === r.correctOptionId;
            return (
              <li key={r.id} className="li li--lg" style={{ alignItems: 'flex-start', padding: 16 }}>
                <span className="well well--sm">{r.number}</span>
                <div style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span className="li__title">{r.prompt}</span>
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
                  <span className="small" style={{ fontSize: 14, lineHeight: '20px', color: 'var(--ink-muted)' }}>{r.explanation}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <Leaderboard quizId={room.quiz.id} />
    </div>
  );
}
