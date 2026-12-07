import { SoundToggle, useQuizSound } from './components/QuizSound';
import { Icon } from './components/Icon';
import { AccountOptions } from './components/AccountOptions';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, request, type ProfileSession } from './api';
import { loadProfile, saveProfile } from './session';
import { Alert, Avatar } from './components/ui';

const challengeKey = 'quizbattel:show-challenge-cards';

interface ProfileApi {
  challengeCards: boolean;
  setChallengeCards: (value: boolean) => void;
  profile: ProfileSession | null;
  guestProfile: () => Promise<ProfileSession>;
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
  const [profile, setProfile] = useState(() => import.meta.env.MODE === 'telegram' ? null : loadProfile());
  const [challengeCards, setShowChallenges] = useState(() => {
    try { return localStorage.getItem(challengeKey) !== 'off'; } catch { return true; }
  });
  function setChallengeCards(value: boolean) {
    setShowChallenges(value);
    try { localStorage.setItem(challengeKey, value ? 'on' : 'off'); } catch { /* Keep the setting for this visit. */ }
  }
  const [asking, setAsking] = useState(false);
  const guestRequest = useRef<Promise<ProfileSession>>();
  const [loginError, setLoginError] = useState('');
  const [loginAttempt, setLoginAttempt] = useState(0);
  useEffect(() => {
    if (import.meta.env.MODE !== 'telegram') return;
    let active = true;
    void request<ProfileSession>('/session', { method: 'POST' }).then(saved => {
      if (active) {
        saveProfile(saved);
        setProfile(saved);
      }
    }).catch(error => {
      if (active) setLoginError(error instanceof Error ? error.message : 'Telegram sign-in failed.');
    });
    return () => { active = false; };
  }, [loginAttempt]);

  function guestProfile() {
    if (profile) return Promise.resolve(profile);
    if (!guestRequest.current) guestRequest.current = api.createProfile('Quiz player').then(saved => {
      saveProfile(saved);
      setProfile(saved);
      return saved;
    }).finally(() => { guestRequest.current = undefined; });
    return guestRequest.current;
  }

  const changeName = useCallback(() => setAsking(true), []);

  function done(saved: ProfileSession | null) {
    setAsking(false);
    if (saved) {
      saveProfile(saved);
      setProfile(saved);
    }
  }

  if (import.meta.env.MODE === 'telegram' && !profile) {
    return <main className="container" id="main-content">
      <section className="card center-card">
        {loginError ? <><Alert>{loginError}</Alert>
          <button className="btn btn--primary" onClick={() => { setLoginError(''); setLoginAttempt(n => n + 1); }}>Retry sign-in</button>
        </> : <p role="status">Signing in with Telegram…</p>}
      </section>
    </main>;
  }

  return (
    <Ctx.Provider value={{ profile, guestProfile, changeName, challengeCards, setChallengeCards }}>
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
          <h2 className="hero__title" id="profile-dialog-title">{current ? 'Your account' : import.meta.env.MODE === 'telegram' ? 'Choose a display name' : 'Log in or choose a name'}</h2>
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
        {import.meta.env.MODE !== 'telegram' && <AccountOptions current={current} onDone={onDone} />}
        <a className="small" href="/privacy.html">Privacy and contact</a>
      </form>
    </dialog>
  );
}

/** Account actions and quiz preferences share the profile menu. */
export function ProfileChip() {
  const { profile, changeName, challengeCards, setChallengeCards } = useProfile();
  const sound = useQuizSound();
  const menu = useRef<HTMLDetailsElement>(null);

  function openAccount() {
    if (menu.current) menu.current.open = false;
    changeName();
  }

  return <details className="profile-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape' && menu.current?.open) {
      menu.current.open = false;
      menu.current.querySelector('summary')?.focus();
    }
  }}>
    <summary className="chip">
      {profile && <Avatar id={profile.profile.id} name={profile.profile.name} />}
      <span className="li__name">{profile?.profile.name ?? 'Account'}</span>
      <Icon name="chevronDown" aria-hidden="true" />
    </summary>
    <div className="card profile-menu__panel">
      <button type="button" className="btn btn--secondary btn--sm" onClick={openAccount}>
        {import.meta.env.MODE === 'telegram' ? 'Display name' : profile?.google ? 'Manage account' : 'Log in'}
      </button>
      <SoundToggle sound={sound} />
      <label className="profile-challenges">
        <input type="checkbox" checked={challengeCards} onChange={event => setChallengeCards(event.target.checked)} />
        Challenge cards
      </label>
    </div>
  </details>;
}
