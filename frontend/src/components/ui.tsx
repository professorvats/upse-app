import { lazy, Suspense, type ReactNode } from 'react';
import { href } from '../router';
import { ProfileChip } from '../profile';
import logo from '../assets/quiz-battle.webp';

function AvatarInitials({ seed }: { seed: string }) {
  return <>{seed.slice(0, 2).toUpperCase()}</>;
}

const AvatarIllustration = lazy(() => import('./AvatarIllustration').catch(() => ({ default: AvatarInitials })));

export function AppBar({ onLeave, current }: { onLeave?: () => void; current?: 'play' | 'progress' }) {
  const playing = Boolean(onLeave);
  return (
    <header className="appbar">
      <a className="skip-link" href="#main-content" onClick={event => {
        event.preventDefault();
        document.getElementById('main-content')?.focus();
      }}>Skip to content</a>
      {playing ? <span className="brand"><img className="brand__logo" src={logo} alt="" width={28} height={28} />QuizBattel</span>
        : <a className="brand" href={href.home()} aria-label="QuizBattel home">
          <img className="brand__logo" src={logo} alt="" width={28} height={28} />
          QuizBattel
        </a>}
      <div className="appbar__end">
        {playing ? <button className="btn btn--secondary" onClick={onLeave}>Leave quiz</button> : <>
          <nav className="account-nav" aria-label="Activity">
            <a href={href.home()} aria-current={current === 'play' ? 'page' : undefined}>Play</a>
            <a href={href.history()} aria-current={current === 'progress' ? 'page' : undefined}>Progress</a>
          </nav>
          <ProfileChip />
        </>}
      </div>
    </header>
  );
}

export function Avatar({ id, name, large, photo }: { id: string; name: string; large?: boolean; photo?: string }) {
  const localPortrait = import.meta.env.DEV && id === 'demo-riya' && import.meta.env.VITE_LOCAL_RIYA_PORTRAIT;
  const portrait = localPortrait || photo;
  const size = large ? 36 : 32;
  const seed = name || id;
  return (
    <span className={`avatar${large ? ' avatar--lg' : ''}`} aria-hidden="true">
      {portrait
        ? <><AvatarInitials seed={seed} /><img className="avatar__photo" alt="" src={portrait} width={size} height={size}
            loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }} /></>
        : <Suspense fallback={<AvatarInitials seed={seed} />}>
            <AvatarIllustration seed={seed} size={size} />
          </Suspense>}
    </span>
  );
}

export function PlayerName({ name, practice, practiceLabel = 'Simulated partner', you }: {
  name: string; practice?: boolean; practiceLabel?: string; you?: boolean;
}) {
  return <span className="li__name player-name">
    <span>{name}{you && ' (you)'}</span>
    {practice && <small>{practiceLabel}</small>}
  </span>;
}

export function Progress({ current, total, done }: { current: number; total: number; done?: boolean }) {
  return (
    <div className="progress">
      <span className="small" style={{ color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>Question {current} of {total}</span>
      {total > 20 ? <progress className="progress__continuous" max={total} value={done ? current : current - 1} aria-hidden="true" />
      : <div className="progress__bar" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
        {Array.from({ length: total }, (_, i) => {
          const n = i + 1;
          const cls = n < current || (done && n === current) ? ' progress__seg--done' : n === current ? ' progress__seg--now' : '';
          return <span key={n} className={`progress__seg${cls}`} />;
        })}
      </div>}
    </div>
  );
}

export function Alert({ children, onClose, tone }: { children: ReactNode; onClose?: () => void; tone?: 'warn' }) {
  return (
    <div className={`alert${tone === 'warn' ? ' alert--warn' : ''}`} role="alert">
      <span>{children}</span>
      {onClose && <button className="alert__close" onClick={onClose}>Dismiss</button>}
    </div>
  );
}
