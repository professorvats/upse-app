import { useState, type ReactNode } from 'react';
import type { Room } from '../api';
import { href } from '../router';
import { clearToken } from '../session';
import type { useRoom } from '../useRoom';
import { Icon } from '../components/Icon';
import { AppBar, Avatar } from '../components/ui';

const MAX_PLAYERS = 8;

export function Lobby({ room, game, banner }: { room: Room; game: ReturnType<typeof useRoom>; banner: ReactNode }) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const isHost = room.you.isHost;
  const canStart = room.players.length >= 2;
  const inviteUrl = `${window.location.origin}${window.location.pathname}${href.room(room.code)}`;
  const open = MAX_PLAYERS - room.players.length;

  if (room.mode === 'solo') {
    return (
      <div className="container">
        <AppBar />
        {banner}
        <section className="card center-card">
          <h1 className="card__title">{room.quiz.title}</h1>
          <button className="btn btn--primary" onClick={game.start} disabled={game.busy}>
            {game.busy ? 'Starting…' : 'Start practice'}
          </button>
        </section>
      </div>
    );
  }

  async function copy(text: string, what: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1800);
    } catch { /* clipboard blocked: the code stays visible to read out */ }
  }

  return (
    <div className="container">
      <AppBar>
        <div className="inline">
          <span className="badge badge--neutral"><span className="dot" />Updates live</span>
          <a className="btn btn--secondary" href={href.home()} onClick={() => clearToken(room.code)}>Leave room</a>
        </div>
      </AppBar>

      <section className="page-head">
        <h1 className="display">{isHost ? 'Your room is open' : 'You’re in'}</h1>
        <p className="sub">{room.quiz.title} · {room.quiz.subject} · {room.quiz.questionCount} questions · 30 seconds each</p>
      </section>

      {banner}

      <div className="row">
        <section className="card card--hero" style={{ flex: '1 1 380px', minWidth: 0, justifyContent: 'space-between', gap: 24 }}>
          <div className="page-head">
            <span className="small" style={{ color: 'var(--ink-muted)' }}>Room code</span>
            <div className="code" aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</div>
            <p className="small" style={{ color: 'var(--ink-muted)', fontSize: 14, maxWidth: 340, marginTop: 8 }}>
              Friends join from the home screen with this code, or open your invite link. Up to {MAX_PLAYERS} players per room.
            </p>
          </div>
          <div className="inline">
            <button className="btn btn--secondary" onClick={() => copy(room.code, 'code')}>
              <Icon name={copied === 'code' ? 'check' : 'copy'} />{copied === 'code' ? 'Copied' : 'Copy code'}
            </button>
            <button className="btn btn--secondary" onClick={() => copy(inviteUrl, 'link')}>
              <Icon name={copied === 'link' ? 'check' : 'link'} />{copied === 'link' ? 'Link copied' : 'Copy invite link'}
            </button>
          </div>
        </section>

        <section className="card" style={{ flex: '999 1 480px', minWidth: 0 }}>
          <div className="spread">
            <h2 className="card__title">Players</h2>
            <span className="badge badge--accent">{room.players.length} of {MAX_PLAYERS}</span>
          </div>
          <ul className="player-grid" aria-live="polite">
            {room.players.map(p => (
              <li key={p.id} className="li" style={{ padding: '12px 16px' }}>
                <Avatar id={p.id} name={p.name} large />
                <span className="li__name" style={{ fontSize: 15 }}>{p.name}</span>
                {p.id === room.you.id && <span className="badge badge--neutral">You</span>}
              </li>
            ))}
            {open > 0 && (
              <li className="slot">
                <span className="avatar avatar--lg" style={{ boxShadow: 'inset 0 0 0 1.5px #c9cbd0' }}><Icon name="plus" /></span>
                {open} more can join
              </li>
            )}
          </ul>

          <div className="spread push-bottom" style={{ paddingTop: 16, borderTop: '1px solid var(--hairline)' }}>
            {isHost ? (
              <>
                <span className="small">{canStart ? 'Late joiners can’t enter once the game starts.' : 'You need at least 2 players to start.'}</span>
                <button className="btn btn--primary btn--lg" disabled={!canStart || game.busy} onClick={game.start}>
                  {game.busy ? 'Starting…' : <>Start game<Icon name="arrowRight" /></>}
                </button>
              </>
            ) : (
              <span className="inline" style={{ gap: 10, fontSize: 14, color: 'var(--ink-muted)' }}>
                <span className="dot dot--pulse" />Waiting for the host to start the game
              </span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
