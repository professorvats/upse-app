import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, type ProfileSession } from './api';
import { loadProfile, saveProfile } from './session';
import { Alert, Avatar } from './components/ui';

interface ProfileApi {
  profile: ProfileSession | null;
  /** Resolves with the saved profile, asking for a name first if there isn't one. Rejects if the person cancels. */
  requireProfile: () => Promise<ProfileSession>;
  /** Asks for a new name and replaces the saved profile. */
  changeName: () => void;
}

const Ctx = createContext<ProfileApi | null>(null);

export function useProfile() {
  const value = useContext(Ctx);
  if (!value) throw new Error('useProfile needs <ProfileProvider>');
  return value;
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState(loadProfile);
  const [asking, setAsking] = useState(false);
  const pending = useRef<{ resolve: (p: ProfileSession) => void; reject: (e: Error) => void } | null>(null);

  const ask = useCallback(() => new Promise<ProfileSession>((resolve, reject) => {
    pending.current = { resolve, reject };
    setAsking(true);
  }), []);

  const requireProfile = useCallback(() => (profile ? Promise.resolve(profile) : ask()), [profile, ask]);

  const changeName = useCallback(() => { ask().catch(() => {}); }, [ask]);

  function done(saved: ProfileSession | null) {
    setAsking(false);
    if (saved) {
      saveProfile(saved);
      setProfile(saved);
      pending.current?.resolve(saved);
    } else {
      pending.current?.reject(new Error('cancelled'));
    }
    pending.current = null;
  }

  return (
    <Ctx.Provider value={{ profile, requireProfile, changeName }}>
      {children}
      {asking && <NameDialog current={profile?.profile.name ?? ''} onDone={done} />}
    </Ctx.Provider>
  );
}

function NameDialog({ current, onDone }: { current: string; onDone: (p: ProfileSession | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { ref.current?.showModal(); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return setError('Enter a name.');
    setBusy(true);
    try {
      onDone(await api.createProfile(clean));
    } catch (err) {
      // Offline or the profile service is down: keep playing with a local-only name.
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        setError(err.message);
        setBusy(false);
        return;
      }
      onDone({ profile: { id: `local-${Date.now().toString(36)}`, name: clean }, token: '' });
    }
  }

  return (
    <dialog ref={ref} className="dialog" onCancel={e => { e.preventDefault(); onDone(null); }}>
      <form className="card" style={{ gap: 20 }} onSubmit={submit} noValidate>
        <div className="page-head">
          <h2 className="hero__title">{current ? 'Change your name' : 'What should we call you?'}</h2>
          <p className="sub">Other players see it in rooms and on leaderboards. You only need to pick it once.</p>
        </div>
        <label className="field">Your name
          <input className="input" value={name} maxLength={32} autoFocus placeholder="e.g. Ananya" onChange={e => setName(e.target.value)} />
        </label>
        {error && <Alert>{error}</Alert>}
        <div className="spread" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--secondary btn--lg" onClick={() => onDone(null)}>Cancel</button>
          <button className="btn btn--primary btn--lg" disabled={busy}>{busy ? 'Saving…' : 'Continue'}</button>
        </div>
      </form>
    </dialog>
  );
}

/** The signed-in name in the app bar; click to change it. */
export function ProfileChip() {
  const { profile, changeName } = useProfile();
  if (!profile) return null;
  return (
    <button className="chip" onClick={changeName} title="Change your name">
      <Avatar id={profile.profile.id} name={profile.profile.name} />
      <span className="li__name" style={{ maxWidth: 160 }}>{profile.profile.name}</span>
    </button>
  );
}
