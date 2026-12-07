import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Room } from '../rooms';
import { inviteLink } from '../router';
import { Icon } from './Icon';

export function RoomInvite({ room, inline = false, children }: {
  room: Pick<Room, 'code' | 'visibility' | 'quiz'>; inline?: boolean; children?: ReactNode;
}) {
  const [status, setStatus] = useState('');
  const [showLink, setShowLink] = useState(false);
  const copyTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (inline) heading.current?.focus();
  }, [inline]);
  const link = inviteLink(room.code);
  const isPublic = room.visibility === 'public';

  async function copy(text: string, what: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      window.clearTimeout(copyTimer.current);
      setShowLink(false);
      setStatus(what === 'code' ? 'Room code copied.' : 'Invite link copied.');
      copyTimer.current = window.setTimeout(() => setStatus(''), 3000);
    } catch {
      window.clearTimeout(copyTimer.current);
      setShowLink(what === 'link');
      setStatus(what === 'link' ? 'Couldn’t copy. Select the link below to copy it.' : 'Couldn’t copy. Select the room code to copy it.');
    }
  }

  return (
    <section className={inline ? 'inline-room-invite' : 'card lobby-invites'} aria-label="Room invitation">
      <div className="spread">
        {inline ? <h3 className="card__title" tabIndex={-1} ref={heading}>Room ready</h3>
          : <h2 className="card__title">Invite people</h2>}
        <span className={`badge ${isPublic ? 'badge--accent' : 'badge--neutral'}`}>{isPublic ? 'Open to everyone' : 'Invite only'}</span>
      </div>
      {room.quiz.id && <p className="small">{room.quiz.title} · {room.quiz.questionCount} questions</p>}
      <div className="spread" style={{ alignItems: 'flex-end' }}>
        <div>
          <span className="small">Room code</span>
          <div className="code code--md" aria-label={`Room code ${room.code.split('').join(' ')}`}>{room.code}</div>
        </div>
        <div className="inline">
          {(!inline || !link) && <button type="button" className="btn btn--secondary" onClick={() => copy(room.code, 'code')}>
            <Icon name="copy" />Copy code
          </button>}
          {link && <button type="button" className="btn btn--secondary" onClick={() => copy(link, 'link')}>
            <Icon name="link" />{inline ? 'Copy invite link' : 'Copy link'}
          </button>}
        </div>
      </div>
      <p className="small copy-status" role="status">{status}</p>
      {showLink && <label className="field">Invite link
        <input className="input" readOnly value={link} onFocus={event => event.currentTarget.select()} />
      </label>}
      {children}
    </section>
  );
}
