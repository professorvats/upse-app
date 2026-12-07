import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useRoomActions } from './OpenRooms';
import { useProfile } from '../profile';
import { Alert, Avatar, PlayerName } from './ui';

function useList<T>(load: () => Promise<T[]>, enabled: boolean, delay: number) {
  const [rows, setRows] = useState<T[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let timeout: number;
    setRows([]);
    setError('');
    async function refresh() {
      try {
        const next = await load();
        if (active) { setRows(next); setError(''); }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not refresh the list.');
      }
      if (active) timeout = window.setTimeout(refresh, delay);
    }
    if (enabled) void refresh();
    return () => { active = false; window.clearTimeout(timeout); };
  }, [load, enabled, delay]);
  return { rows, setRows, error };
}

export function InviteInbox({ currentRoom, showPractice }: { currentRoom?: string; showPractice: boolean }) {
  const { profile, challengeCards } = useProfile();
  const actions = useRoomActions();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [practiceReady, setPracticeReady] = useState(false);
  const practiceKey = 'quizbattel:practice-invite';
  useEffect(() => {
    if (!showPractice || !challengeCards) { setPracticeReady(false); return; }
    try { if (localStorage.getItem(practiceKey)) return; } catch { /* Stay available during this visit. */ }
    const timeout = window.setTimeout(() => setPracticeReady(true), 10000);
    return () => window.clearTimeout(timeout);
  }, [showPractice, challengeCards]);

  function dismissPractice() {
    setPracticeReady(false);
    try { localStorage.setItem(practiceKey, 'seen'); } catch { /* Dismiss for this visit. */ }
  }
  const checkInbox = useCallback(() => profile ? api.presence(profile.token, true) : Promise.resolve([]), [profile]);
  const inbox = useList(checkInbox, Boolean(profile) && challengeCards, 5000);
  const invite = inbox.rows.find(item => item.code !== currentRoom && !dismissed.includes(item.code) && !actions.unavailable.includes(item.code));
  if (currentRoom || !challengeCards) return null;
  if (!invite) return showPractice && practiceReady ? <aside className="card invite-inbox" aria-label="Practice challenge">
    <div role="status">
      <h2 className="card__title">Practice challenge</h2>
      <p className="small">Play 10 questions against Riya and Arjun, simulated opponents.</p>
    </div>
    {actions.error && <Alert>{actions.error}</Alert>}
    <div className="inline">
      <button className="btn btn--accent btn--sm" disabled={actions.busy !== null} onClick={() => {
        void actions.startPracticeChallenge(dismissPractice);
      }}>{actions.busy ? 'Starting…' : 'Play challenge'}</button>
      <button className="btn btn--secondary btn--sm" onClick={dismissPractice}>Dismiss</button>
    </div>
  </aside> : null;

  return <aside className="card invite-inbox" aria-label="Quiz invitation">
    <div className="invite-sender" role="status">
      <Avatar id={invite.code} name={invite.creatorName} large />
      <div><h2 className="card__title">{invite.creatorName} challenged you to a quiz</h2>
      <p className="small">{invite.quiz.title} · {invite.quiz.questionCount} questions</p></div>
    </div>
    {actions.error && <Alert>{actions.error}</Alert>}
    <div className="inline">
      <button className="btn btn--accent btn--sm" disabled={actions.busy !== null}
        onClick={() => actions.join(invite.code, true)}>Join room</button>
      <button className="btn btn--secondary btn--sm" onClick={() => {
        actions.clearError();
        setDismissed(previous => [...previous, invite.code]);
      }}>Dismiss</button>
    </div>
  </aside>;
}

export function InvitePanel({ code, token }: { code: string; token: string }) {
  const [error, setError] = useState('');
  const [sending, setSending] = useState<string | null>(null);
  const fetchPlayers = useCallback(() => api.globalPlayers(code, token), [code, token]);
  const players = useList(fetchPlayers, true, 2000);

  async function invite(id: string) {
    setSending(id);
    setError('');
    try {
      await api.invite(code, token, id);
      players.setRows(list => list.map(p => p.id === id ? { ...p, invited: true } : p));
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not invite this player.'); }
    finally { setSending(null); }
  }

  return (
    <section className="card invite-directory">
      <div className="spread">
        <h2 className="card__title">Invite global players</h2>
        <span className="badge badge--neutral">{players.rows.length} players</span>
      </div>
      <div className="invite-window scroll-window" role="region" aria-label="Global player list" tabIndex={0}>
        {(error || players.error) && <Alert>{error || players.error}</Alert>}
        {players.rows.length ? (
          <ul className="list">
            {players.rows.map(p => (
              <li className="li" key={p.id}>
                <Avatar id={p.id} name={p.name} />
                <PlayerName name={p.name} practice={p.isDemo} />
                <button aria-label={`${p.joined ? 'Joined' : p.invited ? 'Waiting for' : 'Invite'} ${p.name}`} className={`btn btn--sm invite-action ${p.joined ? 'badge--success' : p.invited ? 'badge--warning' : 'badge--accent'}`} disabled={p.joined || p.invited || sending !== null} onClick={() => invite(p.id)}>
                  {p.joined ? 'Joined' : p.invited ? 'Waiting…' : sending === p.id ? 'Sending…' : 'Invite'}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="small">Nobody is waiting for an invite right now. You can start whenever you like.</p>}
      </div>
    </section>
  );
}
