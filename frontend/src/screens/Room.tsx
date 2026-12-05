import { InvitePanel } from '../components/GlobalInvites';
import { useState, type ReactNode } from 'react';
import type { Room as RoomState, RoomPlayer } from '../rooms';
import { href, inviteLink } from '../router';
import { loadToken } from '../session';
import { closesIn, useRoom, type RoomGame } from '../useRoom';
import { Icon } from '../components/Icon';
import { Alert, AppBar, Avatar } from '../components/ui';
import { useRoomActions } from '../components/OpenRooms';
import { Play } from './Play';
import { Finished } from './Finished';

export function RoomRoute({ code }: { code: string }) {
  const token = loadToken(code);
  if (!token) return <JoinPrompt code={code} />;
  return <InRoom code={code} token={token} />;
}

function InRoom({ code, token }: { code: string; token: string }) {
  const game = useRoom(code, token);
  const { room } = game;

  if (game.lost) {
    return (
      <Shell>
        <section className="card center-card">
          <h1 className="card__title">You’re no longer in this room</h1>
          <p className="sub">{game.lost}</p>
          <div className="inline">
            <a className="btn btn--primary" href={href.room(code)} onClick={() => window.location.reload()}>Join again</a>
            <a className="btn btn--secondary" href={href.home()}>Home</a>
          </div>
        </section>
      </Shell>
    );
  }

  if (!room) {
    return (
      <Shell>
        <div className="row" aria-busy="true">
          <div className="col-main"><div className="skeleton" style={{ minHeight: 360 }} /></div>
          <div className="col-side"><div className="skeleton" style={{ minHeight: 360 }} /></div>
        </div>
      </Shell>
    );
  }

  if (!room.you.attempt) return <Shell><section className="card">
    <h1>This room uses the earlier live quiz format</h1>
    <a className="btn btn--primary" href={href.quiz(room.quiz.id)}>Start a self-paced room</a>
  </section></Shell>;

  const banner = (
    <>
      {room.you.isCreator && room.status === 'open' && room.you.attempt !== 'notStarted' &&
        <RoomInvitations room={room} token={token} game={game} />}
      {game.offline && <Alert tone="warn">Connection lost. Reconnecting…</Alert>}
      {game.actionError && <Alert onClose={game.clearActionError}>{game.actionError}</Alert>}
    </>
  );

  if (room.you.attempt === 'playing') return <Play room={room} game={game} banner={banner} />;
  if (room.you.attempt === 'finished') return <Finished room={room} game={game} banner={banner} />;
  return <Ready room={room} game={game} banner={banner} token={token} />;
}

function RoomInvitations({ room, token, game }: { room: RoomState; token: string; game: RoomGame }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="btn btn--secondary">Invite players</summary>
    {open && <div className="row">
      {room.you.attempt === 'playing' && <InviteCard room={room} game={game} />}
      <InvitePanel code={room.code} token={token} />
    </div>}
  </details>;
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="container"><AppBar><a className="btn btn--secondary" href={href.home()}><Icon name="arrowLeft" />Home</a></AppBar>{children}</div>;
}

function Ready({ room, game, banner, token }: { room: RoomState; game: RoomGame; banner: ReactNode; token: string }) {
  const closed = room.status === 'closed';
  return (
    <div className="container container--fit">
      <AppBar><a className="btn btn--secondary" href={href.quiz(room.quiz.id)}><Icon name="arrowLeft" />Quiz</a></AppBar>

      <section className="page-head">
        <h1 className="display">{room.quiz.title}</h1>
        <p className="sub">{room.you.isCreator ? 'Your room' : `${room.creatorName}’s room`} · {room.quiz.subject} · {closesIn(room.closesAt, game.serverNow())}</p>
      </section>

      {banner}

      <div className="row">
        <div className="col-main">
          <section className="card card--hero" style={{ gap: 20 }}>
            {closed ? (
              <>
                <h2 className="hero__title">This room has closed</h2>
                <p className="sub">You can still play this quiz in a new room.</p>
                <div><a className="btn btn--primary btn--lg" href={href.quiz(room.quiz.id)}>Start a new room<Icon name="arrowRight" /></a></div>
              </>
            ) : (
              <>
                <div>
                  <h2 className="hero__title">Ready when you are</h2>
                  <p className="sub" style={{ marginTop: 4 }}>No need to wait for anyone. Your score is saved when you finish.</p>
                </div>
                <ul className="facts">
                  <li><Icon name="book" />{room.quiz.questionCount} questions</li>
                  <li><Icon name="clock" />30 seconds each</li>
                  <li><Icon name="lock" />Your first tap locks your answer</li>
                  <li><Icon name="users" />See the standings when you finish</li>
                </ul>
                <div>
                  <button className="btn btn--accent btn--lg" disabled={game.busy} onClick={game.start}>
                    {game.busy ? 'Starting…' : <>Start quiz<Icon name="arrowRight" /></>}
                  </button>
                </div>
              </>
            )}
          </section>
          {!closed && <InviteCard room={room} game={game} grow />}
        </div>

        <aside className="col-side">
          <section className="card grow">
            <div className="spread">
              <h2 className="card__title">In this room</h2>
              <span className="badge badge--accent">{room.players.length} {room.players.length === 1 ? 'player' : 'players'}</span>
            </div>
            <PlayerStatusList room={room} />
            <p className="small">Scores show once you finish.</p>
            {room.you.isCreator && !closed && <CloseRoom game={game} />}
          </section>
          {room.you.isCreator && !closed && <InvitePanel code={room.code} token={token} />}
        </aside>
      </div>
    </div>
  );
}

export function PlayerStatusList({ room }: { room: RoomState }) {
  const order: Record<RoomPlayer['attempt'], number> = { finished: 0, playing: 1, notStarted: 2 };
  const players = [...room.players].sort((a, b) => order[a.attempt] - order[b.attempt]);
  return (
    <ul className="list scroll-y" style={{ gap: 6 }}>
      {players.map(p => (
        <li key={p.id} className="li">
          <Avatar id={p.id} name={p.name} />
          <span className="li__name">{p.name}{p.id === room.you.id && ' (you)'}</span>
          {p.isDemo && <span className="badge badge--neutral">Practice</span>}
          {p.isCreator && <span className="badge badge--dark">Creator</span>}
          {p.attempt === 'finished' && <span className="badge badge--success"><Icon name="check" size={12} strokeWidth={2.5} />Finished</span>}
          {p.attempt === 'playing' && <span className="badge badge--accent">Playing</span>}
          {p.attempt === 'notStarted' && <span className="badge badge--neutral" style={{ color: 'var(--ink-muted)' }}>Not started</span>}
        </li>
      ))}
    </ul>
  );
}

export function InviteCard({ room, game, grow, title = 'Invite people' }: { room: RoomState; game: RoomGame; grow?: boolean; title?: string }) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const isPublic = room.visibility === 'public';

  async function copy(text: string, what: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1800);
    } catch { /* clipboard blocked: the code stays visible to read out */ }
  }

  return (
    <section className={`card${grow ? ' grow' : ''}`}>
      <div className="spread">
        <h2 className="card__title">{title}</h2>
        <span className={`badge ${isPublic ? 'badge--accent' : 'badge--neutral'}`}>{isPublic ? 'Open to everyone' : 'Invite only'}</span>
      </div>
      <div className="spread" style={{ alignItems: 'flex-end' }}>
        <div>
          <span className="small">Room code</span>
          <div className="code code--md" aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</div>
        </div>
        <div className="inline">
          <button className="btn btn--secondary" onClick={() => copy(room.code, 'code')}>
            <Icon name={copied === 'code' ? 'check' : 'copy'} />{copied === 'code' ? 'Copied' : 'Copy code'}
          </button>
          <button className="btn btn--secondary" onClick={() => copy(inviteLink(room.code), 'link')}>
            <Icon name={copied === 'link' ? 'check' : 'link'} />{copied === 'link' ? 'Link copied' : 'Copy link'}
          </button>
        </div>
      </div>
      {room.you.isCreator && room.status === 'open' && (
        <label className="switch-row push-bottom">
          <span>
            <span className="li__title" style={{ display: 'block' }}>Let anyone join</span>
            <span className="small">{isPublic ? 'Listed in open rooms. Players from anywhere can join.' : 'Only people with the code or link can join.'}</span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={isPublic} disabled={game.busy}
            onChange={e => game.setVisibility(e.target.checked ? 'public' : 'private')} />
        </label>
      )}
    </section>
  );
}

function CloseRoom({ game }: { game: RoomGame }) {
  const [confirm, setConfirm] = useState(false);
  if (!confirm) {
    return <div className="push-bottom"><button className="btn btn--secondary btn--sm" onClick={() => setConfirm(true)}>Close room now</button></div>;
  }
  return (
    <div className="push-bottom confirm">
      <span className="small" style={{ color: 'var(--ink)' }}>Nobody new can join or start. Players mid-quiz can finish.</span>
      <div className="inline">
        <button className="btn btn--secondary btn--sm" onClick={() => setConfirm(false)}>Keep open</button>
        <button className="btn btn--primary btn--sm" disabled={game.busy} onClick={() => { game.close(); setConfirm(false); }}>Close room</button>
      </div>
    </div>
  );
}

function JoinPrompt({ code }: { code: string }) {
  const actions = useRoomActions();
  return (
    <Shell>
      <section className="card card--hero center-card" style={{ gap: 20 }}>
        <div>
          <span className="small" style={{ color: 'var(--ink-muted)' }}>You’re invited to room</span>
          <div className="code" style={{ fontSize: 44, lineHeight: '48px', marginTop: 4 }}>{code}</div>
        </div>
        <p className="sub">Play the quiz at your own pace and see how you rank against everyone in the room.</p>
        {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
        <button className="btn btn--accent btn--lg btn--block" disabled={actions.busy !== null} onClick={() => actions.join(code)}>
          {actions.busy ? 'Joining…' : <>Join room<Icon name="arrowRight" /></>}
        </button>
      </section>
    </Shell>
  );
}
