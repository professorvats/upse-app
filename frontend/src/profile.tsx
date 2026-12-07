import { AccountOptions } from './components/AccountOptions';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, type ProfileSession } from './api';
import { loadProfile, saveProfile } from './session';
import { Alert, Avatar } from './components/ui';

interface ProfileApi {
  profile: ProfileSession | null;
  /** Resolves with the saved profile, asking for a name first if there isn't one. Rejects if the person cancels. */
  guestProfile: () => Promise<ProfileSession>;
  requireProfile: () => Promise<ProfileSession>;
  /** Edits the display name on the current profile. */
  changeName: () => void;
}

const Ctx = createContext<ProfileApi | null>(null);

export function useProfile() {
  const value = useContext(Ctx);
  if (!value) throw new Error('useProfile needs <ProfileProvider>');
  return value;
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState(() => { const saved = loadProfile(); return saved?.token ? saved : null; });
  const [asking, setAsking] = useState(false);
  const pending = useRef<{ resolve: (p: ProfileSession) => void; reject: (e: Error) => void } | null>(null);

  const ask = useCallback(() => new Promise<ProfileSession>((resolve, reject) => {
    pending.current = { resolve, reject };
    setAsking(true);
  }), []);

  const requireProfile = useCallback(() => (profile ? Promise.resolve(profile) : ask()), [profile, ask]);

  const guestRequest = useRef<Promise<ProfileSession>>();
  function guestProfile() {
    if (profile) return Promise.resolve(profile);
    if (!guestRequest.current) guestRequest.current = api.createProfile('Quiz player').then(saved => {
      saveProfile(saved);
      setProfile(saved);
      return saved;
    }).finally(() => { guestRequest.current = undefined; });
    return guestRequest.current;
  }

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
    <Ctx.Provider value={{ profile, requireProfile, guestProfile, changeName }}>
      {children}
      {asking && <NameDialog current={profile} onDone={done} />}
    </Ctx.Provider>
  );
}

function NameDialog({ current, onDone }: { current: ProfileSession | null; onDone: (p: ProfileSession | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(current?.profile.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { ref.current?.showModal(); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return setError('Enter a name.');
    setBusy(true);
    try {
      if (current) {
        const { profile } = await api.renameProfile(current.token, clean);
        onDone({ ...current, profile });
      } else {
        onDone(await api.createProfile(clean));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your profile. Try again.');
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="profile-dialog-title" onCancel={e => { e.preventDefault(); onDone(null); }}>
      <form className="card" style={{ gap: 20 }} onSubmit={submit} noValidate>
        <div className="page-head">
          <h2 className="hero__title" id="profile-dialog-title">{current ? 'Your account' : 'Play for free'}</h2>
          <p className="sub">Pick a display name for rooms and leaderboards.</p>
        </div>
        <label className="field">Your name
          <input className="input" value={name} maxLength={32} autoFocus placeholder="e.g. Ananya" onChange={e => setName(e.target.value)} />
        </label>
        {error && <Alert>{error}</Alert>}
        <div className="spread" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn--secondary btn--lg" onClick={() => onDone(null)}>Cancel</button>
          <button className="btn btn--primary btn--lg" disabled={busy}>{busy ? 'Saving…' : 'Continue'}</button>
        </div>
        <AccountOptions current={current} onDone={onDone} />
        <a className="small" href="/privacy.html">Privacy and contact</a>
      </form>
    </dialog>
  );
}

/** The signed-in name in the app bar; click to change it. */
export function ProfileChip() {
  const { profile, changeName } = useProfile();
  if (!profile) return <button type="button" className="btn btn--secondary" onClick={changeName}>Account</button>;
  return (
    <button className="chip" onClick={changeName} title="Your account">
      <Avatar id={profile.profile.id} name={profile.profile.name} />
      <span className="li__name" style={{ maxWidth: 160 }}>{profile.profile.name}</span>
    </button>
  );
}
