import { useCallback, useEffect, useState } from 'react';
import { rooms, type DurationHours, type PublicRoom, type Visibility } from '../rooms';
import { useProfile } from '../profile';
import { href, navigate } from '../router';
import { saveToken } from '../session';
import { closesIn } from '../useRoom';
import { Icon } from './Icon';
import { Alert } from './ui';

/** Join or create a room, asking for a name first if needed, then open it. */
export function useRoomActions() {
  const { requireProfile } = useProfile();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = useCallback(async (key: string, act: () => Promise<{ token: string; room: { code: string } }>) => {
    setError(null);
    setBusy(key);
    try {
      const { token, room } = await act();
      saveToken(room.code, token);
      navigate(href.room(room.code));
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
    startSolo: (quizId: string) => go('create', async () => {
      const profile = await requireProfile();
      const client = await rooms();
      const joined = await client.create(quizId, profile, 24, 'private', false, 'solo');
      try {
        await client.start(joined.room.code, joined.token);
      } catch {
        // Keep the created room available so the player can retry Start quiz.
      }
      return joined;
    }),
    create: (quizId: string, hours: DurationHours, visibility: Visibility, demos: boolean) => go('create', async () => {
      const profile = await requireProfile();
      return (await rooms()).create(quizId, profile, hours, visibility, demos);
    }),
  };
}

export function usePublicRooms(filter: { quizId?: string; subjectId?: string; limit?: number }, createdOnly = false) {
  const [list, setList] = useState<PublicRoom[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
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
        setList(next);
        setError(null);
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : 'Could not load open rooms.');
      }
    };
    load();
    const id = window.setInterval(load, 10_000);
    return () => { live = false; window.clearInterval(id); };
  }, [quizId, subjectId, limit, profile, createdOnly]);

  return { list, error, demo };
}

/** A list of open rooms with a Join button each. */
export function OpenRoomList({ list, error, showQuiz, empty, onJoin, busy, own = false }: {
  list: PublicRoom[] | null;
  error: string | null;
  showQuiz: boolean;
  own?: boolean;
  empty: string;
  onJoin: (code: string) => void;
  busy: string | null;
}) {
  if (error) return <Alert>{error}</Alert>;
  if (!list) return <ul className="list">{[0, 1].map(i => <li key={i} className="skeleton" />)}</ul>;
  if (list.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="list">
      {list.map(r => (
        <li key={r.code} className="li li--lg">
          <span className="well" aria-hidden="true"><Icon name="users" /></span>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div className="li__title">{showQuiz ? r.quiz.title : `${r.creatorName}’s room`}</div>
            <div className="small">
              {own && !r.quiz.id && `Room ${r.code} · `}
              {showQuiz && r.quiz.id && (own ? `${r.quiz.subject} · ` : `${r.quiz.subject} · by ${r.creatorName} · `)}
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
      ))}
    </ul>
  );
}
