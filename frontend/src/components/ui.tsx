import type { ReactNode } from 'react';
import { href } from '../router';
import { ProfileChip } from '../profile';
import logo from '../assets/logo.svg';

export function AppBar({ children }: { children?: ReactNode }) {
  return (
    <header className="appbar">
      <a className="brand" href={href.home()}>
        <img className="brand__logo" src={logo} alt="" width={62} height={28} />
        UPSC Prep
      </a>
      <div className="appbar__end">
        {children}
        <ProfileChip />
      </div>
    </header>
  );
}

const tints = ['#b9d6ff', '#fdf0cf', '#dcf3e5', '#fde4e1', '#e6dcff', '#d6f1f5'];

function tintFor(id: string) {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return tints[hash % tints.length];
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : name.trim().slice(0, 2);
  return letters.toUpperCase();
}

export function Avatar({ id, name, large }: { id: string; name: string; large?: boolean }) {
  return (
    <span className={`avatar${large ? ' avatar--lg' : ''}`} style={{ background: tintFor(id) }} aria-hidden="true">
      {initials(name)}
    </span>
  );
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
