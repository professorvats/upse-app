import { Avatar as IllustratedAvatar } from '@avatune/react';
import avatarTheme from '@avatune/kyute-theme/react';
import type { ReactNode } from 'react';
import { activeRoomCode } from '../session';
import { href, useRoute } from '../router';
import { ProfileChip } from '../profile';
import logo from '../assets/logo.svg';

export function AppBar({ children }: { children?: ReactNode }) {
  const route = useRoute();
  const recent = activeRoomCode();
  const library = (route.name === 'home' && route.tab === 'library') || route.name === 'quiz';
  return (
    <header className="appbar">
      <a className="brand" href={href.home()} aria-label="UPSC Prep home">
        <img className="brand__logo" src={logo} alt="" width={62} height={28} />
        UPSC Prep
      </a>
      <nav className="app-nav" aria-label="Main navigation">
        <a href={href.browse('library')} aria-current={library ? 'page' : undefined}>Quizzes</a>
        <a href={href.history()} aria-current={route.name === 'history' ? 'page' : undefined}>Results</a>
        {recent && (route.name !== 'room' || recent !== route.code) && <a href={href.room(recent)}>Resume room</a>}
      </nav>
      <div className="appbar__end">
        {children}
        <ProfileChip />
      </div>
    </header>
  );
}

export function Avatar({ id, name, large }: { id: string; name: string; large?: boolean }) {
  return (
    <span className={`avatar${large ? ' avatar--lg' : ''}`} aria-hidden="true">
      <IllustratedAvatar seed={name || id} size={large ? 36 : 32} theme={avatarTheme} />
    </span>
  );
}

export function PlayerName({ name, practice, you }: { name: string; practice?: boolean; you?: boolean }) {
  return <span className="li__name player-name">
    <span>{name}{you && ' (you)'}</span>
    {practice && <small>Simulated partner</small>}
  </span>;
}

export function Progress({ current, total, done }: { current: number; total: number; done?: boolean }) {
  return (
    <div className="progress">
      <span className="small" style={{ color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>Question {current} of {total}</span>
      <div className="progress__bar" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}>
        {Array.from({ length: total }, (_, i) => {
          const n = i + 1;
          const cls = n < current || (done && n === current) ? ' progress__seg--done' : n === current ? ' progress__seg--now' : '';
          return <span key={n} className={`progress__seg${cls}`} />;
        })}
      </div>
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
