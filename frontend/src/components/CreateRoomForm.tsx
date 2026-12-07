import { QuestionCount } from './QuestionCount';
import { useState } from 'react';
import { type Joined, type Visibility } from '../rooms';
import { Icon } from './Icon';
import type { useRoomActions } from './OpenRooms';
import type { QuizSummary } from '../api';

const accessOptions = [
  { value: 'private', title: 'Invite only', description: 'Friends join with your code or link.' },
  { value: 'public', title: 'Open to everyone', description: 'Anyone can find and join the room.' },
] as const;

export function QuizSetup({ quiz, actions, inline = false, initialMode = 'solo', onCreated }: {
  quiz: QuizSummary;
  actions: ReturnType<typeof useRoomActions>;
  inline?: boolean;
  initialMode?: 'solo' | 'friends';
  onCreated?: (joined: Joined) => void;
}) {
  const [count, setCount] = useState(-1);
  const [mode, setMode] = useState(initialMode);
  const [visibility, setVisibility] = useState<Visibility>('private');

  return (
    <form aria-label={`Play ${quiz.title}`} className={inline ? 'inline-quiz-form' : 'card room-create-card'} onSubmit={event => {
      event.preventDefault();
      if (mode === 'solo') void actions.startSolo(quiz.id, count < 0 ? undefined : count);
      else void actions.create(quiz.id, 24, visibility, false, onCreated, count < 0 ? undefined : count);
    }}>
      {!inline && <div className="quiz-setup-title">
        <h1 className="card__title">{quiz.title}</h1>
        <p className="small">{quiz.subject} · {quiz.questionCount} questions</p>
      </div>}
      <fieldset className="fieldset" disabled={actions.busy !== null}>
        <legend className="field">Play mode</legend>
        <div className="room-durations">
          <label className="room-duration"><input type="radio" name="play-mode" checked={mode === 'solo'}
            onChange={() => setMode('solo')} />Solo</label>
          <label className="room-duration"><input type="radio" name="play-mode" checked={mode === 'friends'}
            onChange={() => setMode('friends')} />With friends</label>
        </div>
      </fieldset>
      <QuestionCount publishedCount={quiz.questionCount} value={count} onChange={setCount} disabled={actions.busy !== null} />
      <p className="small">{count < 0 ? '30 seconds per question.' : quiz.subjectId === 'school-maths'
        ? 'Starts with the selected class and adds maths questions from other classes as needed.'
        : 'Starts with the selected topic and adds General Studies questions as needed.'}</p>
      {mode === 'friends' && <>
        <fieldset className="fieldset" disabled={actions.busy !== null}>
          <legend className="field">Who can join</legend>
          <div className="list">
            {accessOptions.map(option => <label className="room-duration room-access" key={option.value}>
              <input type="radio" name="visibility" checked={visibility === option.value}
                aria-labelledby={`access-name-${option.value}`} aria-describedby={`access-${option.value}`} onChange={() => setVisibility(option.value)} />
              <span id={`access-name-${option.value}`}>{option.title}</span>
              <span className="small" id={`access-${option.value}`}>{option.description}</span>
            </label>)}
          </div>
        </fieldset>

        <p className="small">Rooms close 24 hours after you create them.</p>
      </>}

      <button className="btn btn--primary btn--lg" disabled={actions.busy !== null}>
        {actions.busy === 'solo' ? 'Starting…' : actions.busy === 'create' ? 'Creating…'
          : <>{mode === 'solo' ? 'Start quiz' : 'Create room'}<Icon name="arrowRight" /></>}
      </button>
    </form>
  );
}
