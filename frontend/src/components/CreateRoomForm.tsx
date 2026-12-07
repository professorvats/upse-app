import { useId, useState } from 'react';
import { type Joined, type Visibility } from '../rooms';
import { Icon } from './Icon';
import { Alert } from './ui';
import { QuizDialog } from './QuizDialog';
import { RoomInvite } from './RoomInvite';
import { usePracticeCapacity, playableCount } from '../usePracticeCapacity';
import { QuestionCount } from './QuestionCount';
import { RoomAccess } from './RoomAccess';
import type { useRoomActions } from './OpenRooms';
import type { LibraryScope, QuizSummary } from '../api';

export type QuizTarget = { quiz: QuizSummary } | { scope: LibraryScope; available: number; title: string; description?: string };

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
  const [selectedCount, setCount] = useState(0);
  const radioName = useId();
  const busy = actions.busy !== null;
  const quiz = 'quiz' in target ? target.quiz : undefined;
  const capacity = usePracticeCapacity(quiz?.id);
  const available = 'available' in target ? target.available : capacity;
  const count = playableCount(selectedCount, available);
  function roomReady(joined: Joined) {
    setCreated(joined);
    onRoomCreated?.();
  }

  return <QuizDialog title={created ? 'Your room is ready' : ('scope' in target ? target.title : target.quiz.title)}
    subtitle={['scope' in target ? target.description : quiz?.subject,
      available === undefined ? null : `${available.toLocaleString('en-IN')} ${available === 1 ? 'question' : 'questions'} available`].filter(Boolean).join(' · ')} busy={busy} onClose={onClose}>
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
      <div className="quiz-setup-controls">
        <QuestionCount publishedCount={quiz?.questionCount} available={available} value={count} onChange={setCount} disabled={busy} />
        {mode === 'friends' && <RoomAccess value={visibility} disabled={busy} onChange={setVisibility} />}
      </div>
      <button className="btn btn--primary btn--lg" disabled={busy || available === 0}>
        {busy ? mode === 'solo' ? 'Starting…' : 'Creating…' : mode === 'solo' ? 'Start quiz' : 'Create room'} <Icon name="arrowRight" />
      </button>
    </form>}
  </QuizDialog>;
}
