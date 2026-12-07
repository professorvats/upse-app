import { useId, useState } from 'react';
import { type Joined, type Visibility } from '../rooms';
import { Icon } from './Icon';
import { Alert } from './ui';
import { QuizDialog } from './QuizDialog';
import { RoomInvite } from './RoomInvite';
import { QuestionCount } from './QuestionCount';
import type { useRoomActions } from './OpenRooms';
import type { LibraryScope, QuizSummary } from '../api';

export type QuizTarget = { quiz: QuizSummary } | { scope: LibraryScope; available: number; description: string };

export function QuizPlayDialog({ target, actions, onClose, initialMode = 'solo', onRoomCreated }: {
  target: QuizTarget;
  actions: ReturnType<typeof useRoomActions>;
  initialMode?: 'solo' | 'friends';
  onClose: () => void;
  onRoomCreated?: () => void;
}) {
  const [created, setCreated] = useState<Joined>();
  const [mode, setMode] = useState(initialMode);
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [count, setCount] = useState('available' in target ? Math.min(10, target.available) : -1);
  const radioName = useId();
  const busy = actions.busy !== null;
  const quiz = 'quiz' in target ? target.quiz : undefined;
  const available = 'available' in target ? target.available : undefined;
  const curatedCount = available === undefined ? [] : [...new Set([Math.min(10, available), 20, 40, 80, Math.min(120, available)])]
    .filter(value => value <= available).sort((a, b) => a - b);

  function roomReady(joined: Joined) {
    setCreated(joined);
    onRoomCreated?.();
  }

  return <QuizDialog title={created ? 'Your room is ready' : quiz?.title ?? 'Build a curated quiz'}
    subtitle={quiz ? `${quiz.subject} · ${quiz.questionCount} questions in the published set`
      : 'description' in target ? target.description : undefined} busy={busy} onClose={onClose}>
    {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
    {created ? <RoomInvite room={created.room} inline>
      <button type="button" className="btn btn--primary" disabled={busy} onClick={() => actions.startCreated(created)}>
        {busy ? 'Starting…' : 'Start room quiz'} <Icon name="arrowRight" />
      </button>
    </RoomInvite> : <form className="quiz-options" onSubmit={event => {
      event.preventDefault();
      if (busy) return;
      if ('scope' in target) {
        void actions.createCurated(target.scope, count, mode === 'solo' ? 'solo' : 'multiplayer', mode === 'solo' ? 'private' : visibility, roomReady);
      } else {
        const countArg = count < 0 ? undefined : count;
        if (mode === 'solo') void actions.startSolo(target.quiz.id, countArg);
        else void actions.create(target.quiz.id, 24, visibility, false, roomReady, countArg);
      }
    }}>
      <fieldset className="fieldset" disabled={busy}>
        <legend className="field">Play mode</legend>
        <div className="play-mode-cards">
          <label className="play-mode-card">
            <input type="radio" name={radioName} value="solo" checked={mode === 'solo'} onChange={() => setMode('solo')} />
            <Icon name="target" size={20} /><strong>Solo</strong><span>Start on your own</span>
          </label>
          <label className="play-mode-card">
            <input type="radio" name={radioName} value="friends" checked={mode === 'friends'} onChange={() => setMode('friends')} />
            <Icon name="users" size={20} /><strong>With friends</strong><span>Share a room code</span>
          </label>
        </div>
      </fieldset>
      {available === undefined ? <QuestionCount publishedCount={quiz?.questionCount} value={count} onChange={setCount} disabled={busy} />
        : <label className="field">Number of questions
          <select className="input" value={count} onChange={event => setCount(Number(event.target.value))} disabled={busy}>
            <option value={0}>Random</option>
            {curatedCount.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>}
      {mode === 'friends' && <label className="field">Who can join
        <select className="input" value={visibility} onChange={event => setVisibility(event.target.value as Visibility)} disabled={busy}>
          <option value="private">Anyone with the invite</option>
          <option value="public">Anyone in Live rooms</option>
        </select>
      </label>}
      <button className="btn btn--primary btn--lg" disabled={busy || available === 0}>
        {busy ? mode === 'solo' ? 'Starting…' : 'Creating…' : mode === 'solo' ? 'Start quiz' : 'Create room'} <Icon name="arrowRight" />
      </button>
    </form>}
  </QuizDialog>;
}
