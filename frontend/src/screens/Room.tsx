import { useProfile } from '../profile';
import { QuizDialog } from '../components/QuizDialog';
import { QuestionCount } from '../components/QuestionCount';
import { QuizPicker } from '../components/QuizPicker';
import { Dropdown } from '../components/Dropdown';
import { RoomInvite } from '../components/RoomInvite';
import { InvitePanel } from '../components/GlobalInvites';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { type Visibility, type Room as RoomState, type RoomPlayer, rooms } from '../rooms';
import { href } from '../router';
import { loadToken, rememberRoom, saveAdmission } from '../session';
import { useRoom, type RoomGame } from '../useRoom';
import { Icon } from '../components/Icon';
import { Alert, AppBar, Avatar, PlayerName } from '../components/ui';
import { useRoomActions } from '../components/OpenRooms';
import { Play } from './Play';
import { Finished } from './Finished';

export function RoomRoute({ code }: { code: string }) {
  const [recovery, setRecovery] = useState<{ token: string }>();
  const [reconnects, setReconnects] = useState(0);
  const token = recovery?.token ?? loadToken(code);
  const recovered = useCallback((token: string) => {
    setRecovery({ token });
    setReconnects(value => value + 1);
  }, []);
  if (!token) return <JoinPrompt code={code} />;
  return <InRoom key={reconnects} code={code} token={token} onRecovered={recovered} />;
}

function InRoom({ code, token, onRecovered }: { code: string; token: string; onRecovered: (token: string) => void }) {
  const game = useRoom(code, token);
  const { room } = game;

  const attempt = room?.you.attempt;
  const status = room?.status;
  useEffect(() => {
    if (game.lost || status) rememberRoom(code, !game.lost && (attempt === 'playing' || (status === 'open' && attempt === 'notStarted')));
  }, [code, attempt, status, game.lost]);

  if (game.lost) return <ReconnectRoom code={code} onRecovered={onRecovered} />;

  if (!room) {
    return (
      <Shell>
        <p className="small" role="status">{game.offline ? 'Can’t reach the room. Reconnecting…' : 'Loading room…'}</p>
        <div className="row" aria-hidden="true">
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
      {game.offline && <Alert tone="warn">Connection lost. Reconnecting…</Alert>}
      {game.actionError && <Alert onClose={game.clearActionError}>{game.actionError}</Alert>}
    </>
  );

  if (room.you.attempt === 'playing') return <Play room={room} game={game} banner={banner} />;
  if (room.you.attempt === 'finished') return <Finished room={room} banner={banner} />;
  return <Ready room={room} game={game} banner={banner} token={token} />;
}

function ReconnectRoom({ code, onRecovered }: { code: string; onRecovered: (token: string) => void }) {
  const { profile } = useProfile();
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!profile) return;
    let active = true;
    setFailed(false);
    rooms().then(client => client.join(code, profile)).then(joined => {
      if (!active) return;
      saveAdmission(joined);
      onRecovered(joined.token);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [code, onRecovered, profile, retry]);
  if (!profile) return <JoinPrompt code={code} />;
  return <Shell><section className="card center-card">
    <h1 className="hero__title">{failed ? 'Couldn’t reconnect to this quiz' : 'Reconnecting to your quiz…'}</h1>
    {failed && <div className="inline">
      <button className="btn btn--primary" onClick={() => setRetry(value => value + 1)}>Try again</button>
      <a href={href.history()} className="btn btn--secondary">Go to Progress</a>
    </div>}
  </section></Shell>;
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="container"><AppBar /><main className="home-main" id="main-content" tabIndex={-1}>{children}</main></div>;
}

function Ready({ room, game, banner, token }: { room: RoomState; game: RoomGame; banner: ReactNode; token: string }) {
  const closed = room.status === 'closed';
  const host = room.you.isCreator;
  const solo = room.mode === 'solo';
  const locked = room.players.some(p => !p.isDemo && p.attempt !== 'notStarted');
  const canInvite = !solo && !closed && !locked;
  const [settings, setSettings] = useState(false);
  const demos = room.demoPlayers ?? room.players.some(p => p.isDemo);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <div className="container room-lobby">
      <AppBar />
      <main className="home-main" id="main-content" tabIndex={-1}>
        {banner}

        <div className={`lobby-grid${canInvite ? ' lobby-grid--invites' : ''}`}>
          <div className="lobby-stack">
            <section className="card room-setup">
              <h1 className="hero__title" tabIndex={-1} ref={heading}>{closed ? 'Room closed' : solo ? 'Solo quiz' : host ? 'Your room' : `${room.creatorName}’s room`}</h1>
              {closed ? <a href={href.browse('library')}>Browse quizzes</a> : <>
                <p>{room.quiz.id ? room.quiz.title : host ? 'Choose a quiz in room settings.' : 'The host is choosing a quiz.'}</p>
                {room.quiz.id && <p className="small">{room.quiz.questionCount} questions · {room.sessionMinutes ? Math.floor(room.sessionMinutes) + 'm ' + Math.round((room.sessionMinutes % 1) * 60) + 's total' : '30 seconds each'}</p>}
                {(host || room.quiz.id) && <div><button className="btn btn--accent btn--lg" disabled={game.busy || !room.quiz.id} onClick={game.start}>
                  Start quiz<Icon name="arrowRight" />
                </button></div>}
                {host && (!solo || !locked) && <button type="button" className="btn btn--secondary" aria-haspopup="dialog"
                  onClick={() => setSettings(true)}>Room settings</button>}

              </>}
            </section>
            {!solo && <section className="card lobby-roster">
              <div className="spread">
                <h2 className="card__title">In this room</h2>
                <span className="badge badge--accent">{room.players.length} {room.players.length === 1 ? 'player' : 'players'}</span>
              </div>
              <PlayerStatusList room={room} />
            </section>}
          </div>
          {canInvite && <aside className="lobby-stack" aria-label="Invitations">
            <RoomInvite room={room} />
            {host && <InvitePanel code={room.code} token={token} />}
          </aside>}
        </div>
        {settings && !closed && <QuizDialog title="Room settings" subtitle={`Room ${room.code}`} busy={game.busy}
          onClose={() => setSettings(false)}>
          <div className="quiz-options">
            {game.actionError && <Alert>{game.actionError}</Alert>}
            {host && !locked && <QuizPicker selected={room.quiz.id ? room.quiz : undefined} disabled={game.busy}
              onChange={quiz => game.saveSettings(quiz.id, room.visibility, demos)} />}
            {host && !locked && !solo && room.quiz.id && !room.quiz.id.startsWith('curated-') && <QuestionCount
              publishedCount={room.randomCount === undefined ? room.quiz.questionCount : room.publishedCount}
              value={room.randomCount === undefined ? -1 : room.randomCount ? 0 : room.quiz.questionCount}
              onChange={count => game.saveSettings(room.quiz.id, room.visibility, demos, count)} disabled={game.busy} />}
            {!solo && <>
              <div className="field"><label htmlFor="room-access">Who can join</label>
                <Dropdown id="room-access" label="Who can join" value={room.visibility} disabled={game.busy}
                  options={[{ value: 'private', label: 'Invite only' }, { value: 'public', label: 'Open to everyone' }]}
                  onChange={value => game.setVisibility(value as Visibility)} />
              </div>
              {room.quiz.id && !locked && <div><button className="btn btn--secondary btn--sm" disabled={game.busy}
                onClick={() => game.saveSettings('', room.visibility, demos)}>Clear quiz selection</button></div>}
              <CloseRoom game={game} />
            </>}
          </div>
        </QuizDialog>}
      </main>
    </div>
  );
}

function PlayerStatusList({ room }: { room: RoomState }) {
  const order: Record<RoomPlayer['attempt'], number> = { finished: 0, playing: 1, notStarted: 2 };
  const players = [...room.players].sort((a, b) => order[a.attempt] - order[b.attempt]);
  return (
    <ul className={`list${room.players.length > 3 ? ' roster-window scroll-window' : ''}`} aria-label="Players in this room" tabIndex={room.players.length > 3 ? 0 : undefined}>
      {players.map(p => (
        <li key={p.id} className="li">
          <Avatar id={p.id} name={p.name} />
          <PlayerName name={p.name} practice={p.isDemo} you={p.id === room.you.id} />
          {p.isCreator && <span className="badge badge--host">Host</span>}
          {p.attempt === 'finished' && <span className="badge badge--success"><Icon name="check" size={12} strokeWidth={2.5} />Finished</span>}
          {p.attempt === 'playing' && <span className="badge badge--accent">Playing</span>}
          {p.attempt === 'notStarted' && <span className="badge badge--warning">Waiting</span>}
        </li>
      ))}
    </ul>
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
          <h1 className="hero__title">Join a quiz room</h1>
          <div className="code code--md" aria-label={`Room code ${code.split('').join(' ')}`}>{code}</div>
        </div>
        <p className="sub">Play the quiz at your own pace and see how you rank against everyone in the room.</p>
        {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
        <button className="btn btn--accent btn--lg btn--block" disabled={actions.busy !== null} onClick={() => actions.join(code, true)}>
          {actions.busy ? 'Joining…' : <>Join room<Icon name="arrowRight" /></>}
        </button>
      </section>
    </Shell>
  );
}
