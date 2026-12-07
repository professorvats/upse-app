import { ApiError, request, type LibraryScope } from '../api';
import { useCallback, useRef, useState } from 'react';
import { rooms, type DurationHours, type Joined, type PublicRoom, type Visibility } from '../rooms';
import { useProfile } from '../profile';
import { href, navigate } from '../router';
import { rememberRoom, saveAdmission } from '../session';
import { closesIn } from '../useRoom';
import { SubjectIcon } from './Icon';
import { Alert } from './ui';

/** Join or create a room, using the current account or a saved guest profile, then open it. */
export function useRoomActions() {
  const { guestProfile } = useProfile();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const latest = useRef(0);

  const go = useCallback(async (key: string, act: () => Promise<Joined>, onSuccess?: (joined: Joined) => void) => {
    const id = ++latest.current;
    setError(null);
    setBusy(key);
    try {
      const joined = await act();
      if (id !== latest.current) return;
      const { room } = joined;
      saveAdmission(joined);
      rememberRoom(room.code, room.you.attempt === 'playing' || (room.status === 'open' && room.you.attempt === 'notStarted'));
      if (onSuccess) onSuccess(joined);
      else navigate(href.room(room.code));
    } catch (err) {
      if (id !== latest.current) return;
      if (err instanceof ApiError && err.status === 401) {
        setError('Your sign-in has expired. Open your profile menu to sign in again.');
        return;
      }
      if (err instanceof ApiError && [403, 404, 409].includes(err.status) && /^[A-Z2-9]{6}$/.test(key)) {
        setUnavailable(current => [...current, key]);
        setError(err.status === 409 ? err.message : 'That room is no longer available. Choose another room or check the code.');
        return;
      }
      if (!(err instanceof Error && err.message === 'cancelled')) {
        setError(err instanceof Error ? err.message : 'Something went wrong.');
      }
    } finally {
      if (id === latest.current) setBusy(null);
    }
  }, []);

  return {
    busy, error, unavailable, clearError: () => setError(null),
    join: (code: string, start = false) => go(code, async () => {
      const profile = await guestProfile();
      return (await rooms()).join(code, profile, start);
    }),
    startPracticeChallenge: (practiceOpponentId: string, afterAdmission?: () => void) => go('practice', async () => {
      const profile = await guestProfile();
      const joined = await request<Joined>('/practice', {
        method: 'POST', body: { questionCount: 10, practiceOpponents: true, practiceOpponentId, profileToken: profile.token },
      });
      afterAdmission?.();
      return joined;
    }),
    startSolo: (quizId: string, questionCount?: number) => go('solo', async () => {
      const profile = await guestProfile();
      const client = await rooms();
      const joined = !quizId
        ? await request<Joined>('/practice', { method: 'POST', body: { questionCount: questionCount ?? 0, profileToken: profile.token } })
        : await client.create(quizId, profile, 24, 'private', false, 'solo', questionCount);
      try {
        const room = await client.start(joined.room.code, joined.token);
        return { ...joined, room };
      } catch {
        // Keep the created room available so the player can retry Start quiz.
      }
      return joined;
    }),
    create: (quizId: string, hours: DurationHours, visibility: Visibility, demos: boolean, onCreated?: (joined: Joined) => void, questionCount?: number) => go('create', async () => {
      const profile = await guestProfile();
      return (await rooms()).create(quizId, profile, hours, visibility, demos, undefined, questionCount);
    }, onCreated),
    createCurated: (scope: LibraryScope, questionCount: number, mode: 'solo' | 'multiplayer', visibility: Visibility,
      onCreated: (joined: Joined) => void) => go(mode === 'solo' ? 'solo' : 'create', async () => {
      const profile = await guestProfile();
      return request<Joined>('/library/curated', {
        method: 'POST', body: { scope, questionCount, mode, visibility, profileToken: profile.token },
      });
    }, mode === 'multiplayer' ? onCreated : undefined),
    startCreated: ({ room, token }: Joined) => go('start', async () => ({
      token, room: await (await rooms()).start(room.code, token),
    })),
  };
}

/** A list of open rooms with a Join button each. */
export function OpenRoomList({ list, error, showQuiz, empty, onJoin, busy, onRetry, preview = false }: {
  list: PublicRoom[] | null;
  error: string | null;
  showQuiz: boolean;
  preview?: boolean;
  onRetry?: () => void;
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
      {list.map(r => (
        <li key={r.code} className="li li--lg">
          <span className="library-quiz__icon" data-subject={r.quiz.subjectId} aria-hidden="true"><SubjectIcon subjectId={r.quiz.subjectId} topicId={r.quiz.topicId} /></span>
          <div className="room-row__text">
            <div className="li__title">{showQuiz ? r.quiz.title : `Room ${r.code}`}</div>
            <div className="small">{showQuiz ? r.quiz.subject : closesIn(r.closesAt)} · {r.quiz.questionCount} questions</div>
            <span className="badge badge--neutral">{r.playingCount ? `${r.playingCount} playing`
              : `${r.playerCount} ${r.playerCount === 1 ? 'player' : 'players'}`}</span>
          </div>
          <button className="btn btn--primary room-join" disabled={busy === r.code} onClick={() => onJoin(r.code)}
            aria-label={`${preview ? 'View' : 'Join'} ${r.quiz.title}, room ${r.code}`}>
            {busy === r.code ? 'Joining…' : preview ? 'Details' : 'Join'}
          </button>
        </li>
      ))}
    </ul>
  );
}
