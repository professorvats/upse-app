import { useCallback, useEffect, useState } from 'react';
import { api, type GlobalRoom, type ProfileSession } from '../api';
import { href } from '../router';
import { useProfile } from '../profile';
import { Alert } from './ui';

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

function RoomLinks({ rooms }: { rooms: GlobalRoom[] }) {
  return (
    <ul className="list">
      {rooms.map(r => (
        <li className="li" key={r.code}>
          <div style={{ flex: 1 }}>
            <div className="li__title">{r.quiz.title}</div>
            <span className="small">{r.creatorName}</span>
          </div>
          <a className="btn btn--secondary btn--sm" href={href.room(r.code)}>Join room</a>
        </li>
      ))}
    </ul>
  );
}

export function GlobalLobby() {
  const { requireProfile } = useProfile();
  const [identity, setIdentity] = useState<ProfileSession | null>(null);
  const available = identity !== null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const checkInbox = useCallback(() => identity ? api.presence(identity.token, true) : Promise.resolve([]), [identity]);
  const inbox = useList(checkInbox, available, 5000);

  async function changeAvailability() {
    setError('');
    setBusy(true);
    try {
      if (available && identity) {
        setIdentity(null);
        await api.presence(identity.token, false);
      } else {
        setIdentity(await requireProfile());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update availability.');
    } finally { setBusy(false); }
  }

  return (
    <section className="card">
      <h2 className="card__title">Global players</h2>
      {available && <p className="small">Hosts can invite {identity.profile.name} while this screen is open.</p>}
      <button className="btn btn--secondary" disabled={busy} onClick={changeAvailability}>
        {available ? 'Stop receiving invites' : 'Receive quiz invites'}
      </button>
      {(error || inbox.error) && <Alert>{error || inbox.error}</Alert>}
      {available && <>
        <h3>Your invites</h3>
        {inbox.rows.length
          ? <RoomLinks rooms={inbox.rows} /> : <p className="small">Waiting for an invitation.</p>}
      </>}
    </section>
  );
}

export function InvitePanel({ code, token }: { code: string; token: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState<string | null>(null);
  const fetchPlayers = useCallback(() => api.globalPlayers(code, token), [code, token]);
  const players = useList(fetchPlayers, open, 5000);
  const link = window.location.origin + window.location.pathname + href.room(code);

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
    <details className="card" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
      <summary style={{ cursor: 'pointer' }}>Invite friends or global players</summary>
      {open && <>
        <label className="field">Friend link
          <input className="input" readOnly value={link} onFocus={e => e.target.select()} />
        </label>
        <button className="btn btn--secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(link); setCopied(true); }
          catch { setError('Select the friend link above to copy it.'); }
        }}>{copied ? 'Link copied' : 'Copy friend link'}</button>
        <h3>Available global players</h3>
        {(error || players.error) && <Alert>{error || players.error}</Alert>}
        {players.rows.length ? <ul className="list">{players.rows.map(p => (
          <li className="li spread" key={p.id}>{p.name}
            <button className="btn btn--secondary btn--sm" disabled={p.invited || sending !== null} onClick={() => invite(p.id)}>
              {p.invited ? 'Invited' : sending === p.id ? 'Sending…' : 'Invite'}
            </button>
          </li>
        ))}</ul> : <p className="small">No players available right now. You can start immediately.</p>}
      </>}
    </details>
  );
}
