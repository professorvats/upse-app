import type { ReactNode } from 'react';
import type { Player, Room } from '../api';
import { Avatar } from '../components/ui';

/** Players in the API's order (by score), with an optional status on the right. */
export function PlayerList({ room, renderStatus, ranked }: {
  room: Room;
  renderStatus?: (p: Player) => ReactNode;
  ranked?: boolean;
}) {
  return (
    <ol className="list" style={{ gap: 6 }}>
      {room.players.map((p, i) => (
        <li key={p.id} className="li">
          {ranked && <span className="small" style={{ width: 16, fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>}
          <Avatar id={p.id} name={p.name} />
          <span className="li__name">{p.name}{p.isDemo && ' (demo)'}{p.id === room.you.id && ' (you)'}</span>
          <span className="small" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{p.score} pts</span>
          {renderStatus?.(p)}
        </li>
      ))}
    </ol>
  );
}
