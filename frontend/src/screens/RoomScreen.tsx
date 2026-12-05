import { InvitePanel } from '../components/GlobalInvites';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { href } from '../router';
import { loadName, loadToken, saveName, saveToken } from '../session';
import { useRoom } from '../useRoom';
import { Icon } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { LeaderboardOptIn, useLeaderboardProfile } from '../components/LeaderboardOptIn';
import { Lobby } from './Lobby';
import { Round } from './Round';
import { Review } from './Review';
import { Results } from './Results';

export function RoomScreen({ code }: { code: string }) {
  const [token, setToken] = useState(() => loadToken(code));
  if (!token) return <JoinFromLink code={code} onJoined={setToken} />;
  return <InRoom code={code} token={token} />;
}

function InRoom({ code, token }: { code: string; token: string }) {
  const game = useRoom(code, token);
  const { room } = game;

  if (game.lost) {
    return (
      <div className="container">
        <AppBar />
        <section className="card center-card">
          <h1 className="card__title">This game has ended for you</h1>
          <p className="sub">{game.lost}</p>
          <div><a className="btn btn--primary" href={href.home()}>Back to quizzes</a></div>
        </section>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="container" aria-busy="true">
        <AppBar />
        <div className="row">
          <div className="col-main"><div className="skeleton" style={{ minHeight: 360 }} /></div>
          <div className="col-side"><div className="skeleton" style={{ minHeight: 360 }} /></div>
        </div>
      </div>
    );
  }

  const banner = (
    <>
      {room.mode === 'multiplayer' && room.status !== 'finished' && room.you.isHost &&
        <InvitePanel code={code} token={token} />}
      {game.offline && <Alert tone="warn">Connection lost. Reconnecting…</Alert>}
      {game.actionError && <Alert onClose={game.clearActionError}>{game.actionError}</Alert>}
    </>
  );

  if (room.status === 'lobby') return <Lobby room={room} game={game} banner={banner} />;
  if (room.status === 'finished') return <Results room={room} />;
  if (room.roundClosed) return <Review room={room} game={game} banner={banner} />;
  return <Round room={room} game={game} banner={banner} />;
}

function JoinFromLink({ code, onJoined }: { code: string; onJoined: (token: string) => void }) {
  const [name, setName] = useState(loadName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const leaderboard = useLeaderboardProfile();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Enter the name other players will see.');
    setBusy(true);
    setError(null);
    try {
      const profileToken = await leaderboard.tokenFor(name.trim());
      const result = await api.joinRoom(code, name.trim(), profileToken);
      saveToken(code, result.token);
      saveName(name.trim());
      onJoined(result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join the room.');
      setBusy(false);
    }
  }

  return (
    <div className="container">
      <AppBar>
        <a className="btn btn--secondary" href={href.home()}><Icon name="arrowLeft" />All quizzes</a>
      </AppBar>
      <form className="card card--hero center-card" onSubmit={submit} noValidate>
        <div>
          <span className="small" style={{ color: 'var(--ink-muted)' }}>You’re invited to room</span>
          <div className="code" style={{ fontSize: 44, lineHeight: '48px', marginTop: 4 }}>{code}</div>
        </div>
        <label className="field">Your name
          <input className="input" value={name} maxLength={32} autoFocus placeholder="Shown to other players" onChange={e => setName(e.target.value)} />
        </label>
        <LeaderboardOptIn profile={leaderboard} />
        {error && <Alert>{error}</Alert>}
        <button className="btn btn--accent btn--lg btn--block" disabled={busy}>{busy ? 'Joining…' : <>Join room<Icon name="arrowRight" /></>}</button>
      </form>
    </div>
  );
}
