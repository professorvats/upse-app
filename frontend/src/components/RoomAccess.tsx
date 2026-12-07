import { useId } from 'react';
import type { Visibility } from '../rooms';
import { Dropdown } from './Dropdown';

export function RoomAccess({ value, onChange, disabled }: {
  value: Visibility;
  onChange: (visibility: Visibility) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return <div className="field">
    <label htmlFor={id}>Who can join</label>
    <Dropdown id={id} label="Who can join" value={value} disabled={disabled}
      options={[{ value: 'private', label: 'Invite only' }, { value: 'public', label: 'Open to everyone' }]}
      onChange={next => onChange(next as Visibility)} />
  </div>;
}
