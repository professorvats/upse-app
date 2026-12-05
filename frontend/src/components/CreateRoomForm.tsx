import { useState } from 'react';
import { DURATIONS, type DurationHours, type Visibility } from '../rooms';
import { Icon } from './Icon';
import type { useRoomActions } from './OpenRooms';

const durationLabel: Record<DurationHours, string> = { 1: '1 hour', 24: '24 hours', 72: '3 days', 168: '7 days' };

export function CreateRoomForm({ quizId, actions }: {
  quizId?: string;
  actions: ReturnType<typeof useRoomActions>;
}) {
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [demos, setDemos] = useState(false);
  const [hours, setHours] = useState<DurationHours>(24);
  return (
    <section className="card card--hero" style={{ gap: 20 }}>
      <h2 className="hero__title">Room settings</h2>
        <fieldset className="fieldset">
          <legend className="field">Who can join</legend>
          <div className="list">
            <Choice on={visibility === 'private'} onClick={() => setVisibility('private')} title="Invite only"
              desc="People join with your code or link. Keep it to yourself to practise alone." />
            <Choice on={visibility === 'public'} onClick={() => setVisibility('public')} title="Open to everyone"
              desc="Listed in open rooms, so anyone can join and compete." />
          </div>
        </fieldset>

        <fieldset className="fieldset">
          <legend className="field">Room stays open for</legend>
          <div className="room-durations">
            {DURATIONS.map(h => (
              <label key={h} className="room-duration">
                <input type="radio" name="duration" checked={hours === h} onChange={() => setHours(h)} />
                <span>{durationLabel[h]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <label><input type="checkbox" checked={demos} onChange={e => setDemos(e.target.checked)} /> Include Riya and Arjun as practice opponents</label>
      <button className="btn btn--primary btn--block" disabled={!quizId || actions.busy !== null}
        onClick={() => quizId && actions.create(quizId, hours, visibility, demos)}>
        {actions.busy === 'create' ? 'Creating…' : <>Create room<Icon name="arrowRight" /></>}
      </button>
    </section>
  );
}

function Choice({ on, onClick, title, desc }: { on: boolean; onClick: () => void; title: string; desc: string }) {
  return (
    <button type="button" className="choice choice--compact" aria-pressed={on} onClick={onClick}>
      <span className="choice__title">{title}<span className="radio">{on && <Icon name="check" size={14} strokeWidth={2.5} />}</span></span>
      <span className="choice__desc">{desc}</span>
    </button>
  );
}
