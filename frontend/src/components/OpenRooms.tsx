import { useCallback, useEffect, useState } from 'react';
import { rooms, type DurationHours, type Joined, type PublicRoom, type Visibility } from '../rooms';
import { useProfile } from '../profile';
import { href, navigate } from '../router';
import { rememberRoom, saveToken } from '../session';
import { closesIn } from '../useRoom';
import { Icon } from './Icon';
import { Alert } from './ui';

/** Join or create a room, asking for a name first if needed, then open it. */
export function useRoomActions() {
  const { requireProfile, guestProfile } = useProfile();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = useCallback(async (key: string, act: () => Promise<Joined>, onSuccess?: (joined: Joined) => void) => {
    setError(null);
    setBusy(key);
    try {
      const joined = await act();
      const { token, room } = joined;
      saveToken(room.code, token);
      rememberRoom(room.code, room.you.attempt === 'playing' || (room.status === 'open' && room.you.attempt === 'notStarted'));
      if (onSuccess) onSuccess(joined);
      else navigate(href.room(room.code));
    } catch (err) {
      if (!(err instanceof Error && err.message === 'cancelled')) {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    } finally {
      setBusy(null);
    }
  }, []);

  return {
    busy, error, clearError: () => setError(null),
    join: (code: string) => go(code, async () => {
      const profile = await requireProfile();
      return (await rooms()).join(code, profile);
    }),
    startSolo: (quizId: string) => go('solo', async () => {
      const profile = await guestProfile();
      const client = await rooms();
      const joined = await client.create(quizId, profile, 24, 'private', false, 'solo');
      try {
        const room = await client.start(joined.room.code, joined.token);
        return { ...joined, room };
      } catch {
        // Keep the created room available so the player can retry Start quiz.
      }
      return joined;
    }),
    create: (quizId: string, hours: DurationHours, visibility: Visibility, demos: boolean, onCreated?: (joined: Joined) => void) => go('create', async () => {
      const profile = await requireProfile();
      return (await rooms()).create(quizId, profile, hours, visibility, demos);
    }, onCreated),
    startCreated: ({ room, token }: Joined) => go('start', async () => ({
      token, room: await (await rooms()).start(room.code, token),
    })),
  };
}

export function usePublicRooms(filter: { quizId?: string; subjectId?: string; limit?: number }, createdOnly = false) {
  const [loaded, setLoaded] = useState<{ subjectId?: string; list: PublicRoom[] }>();
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { quizId, subjectId, limit } = filter;
  const { profile } = useProfile();

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const client = await rooms();
        let next: PublicRoom[];
        if (createdOnly) next = profile ? await client.createdRooms(profile, subjectId) : [];
        else next = await client.publicRooms({ quizId, subjectId, limit });
        if (!live) return;
        setDemo(client.kind === 'mock');
        setLoaded({ subjectId, list: next });
        setError(null);
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : 'Could not load open rooms.');
      }
    };
    setError(null);
    load();
    const id = window.setInterval(load, 10_000);
    return () => { live = false; window.clearInterval(id); };
  }, [quizId, subjectId, limit, profile, createdOnly, attempt]);

  return { list: loaded && loaded.subjectId === subjectId ? loaded.list : null, error, demo, retry: () => setAttempt(value => value + 1) };
}

/** A list of open rooms with a Join button each. */
export function OpenRoomList({ list, error, showQuiz, empty, onJoin, busy, onRetry, ownedCodes }: {
  list: PublicRoom[] | null;
  error: string | null;
  showQuiz: boolean;
  onRetry?: () => void;
  ownedCodes?: ReadonlySet<string>;
  empty: string;
  onJoin: (code: string) => void;
  busy: string | null;
}) {
  if (error) return <div className="library-error"><Alert>{error}</Alert>
    {onRetry && <button className="btn btn--secondary" onClick={onRetry}>Try again</button>}
  </div>;
  if (!list) return <div className="list"><p className="small" role="status">Loading rooms…</p>
    {[0, 1].map(i => <div key={i} className="skeleton" aria-hidden="true" />)}
  </div>;
  if (list.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="list">
      {list.map(r => {
        const own = ownedCodes?.has(r.code);
        return (
        <li key={r.code} className="li li--lg">
          <span className="well" aria-hidden="true"><Icon name="users" /></span>
          <div className="room-row__text">
            <div className="li__title">{showQuiz ? r.quiz.title : `${r.creatorName}’s room`}</div>
            <div className="small">
              {own && !r.quiz.id && `Room ${r.code} · `}
              {showQuiz && r.quiz.id && `${r.quiz.subject} · ${own ? 'Created by you' : `by ${r.creatorName}`} · `}
              {r.playerCount} {r.playerCount === 1 ? 'player' : 'players'}
              {r.topScore !== null && ` · top score ${r.topScore}/${r.quiz.questionCount}`}
              {` · ${closesIn(r.closesAt).toLowerCase()}`}
            </div>
          </div>
          <button className="btn btn--primary btn--sm" disabled={busy !== null} onClick={() => onJoin(r.code)}
            aria-label={own ? `Open your ${r.quiz.title} room` : `Join ${r.creatorName}’s ${r.quiz.title} room`}>
            {busy === r.code ? 'Opening…' : own ? 'Open' : 'Join'}
          </button>
        </li>
      ); })}
    </ul>
  );
}
