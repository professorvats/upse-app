import { useEffect, useState } from 'react';
import { request, type QuizSummary } from '../api';
import { QuizPicker } from '../components/QuizPicker';
import { Icon } from '../components/Icon';
import { useRoomActions } from '../components/OpenRooms';
import { href } from '../router';
import { Alert, AppBar } from '../components/ui';

export function SoloQuiz() {
  const actions = useRoomActions();
  const [selected, setSelected] = useState<QuizSummary>();

  const [timed, setTimed] = useState(true);
  const [value, setValue] = useState('12');
  const [unit, setUnit] = useState('minutes');
  const [bank, setBank] = useState<{ available: number; paceSeconds: number }>();
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoadError(false);
    request<{ available: number; paceSeconds: number }>('/practice')
      .then(data => { if (active) setBank(data); })
      .catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [retry]);
  const minutes = Math.round(Number(value) * (unit === 'hours' ? 60 : 1) * 1e8) / 1e8;
  const count = bank ? Math.floor(minutes * 60 / bank.paceSeconds) : 0;
  const valid = Number.isInteger(minutes) && minutes >= 2 && minutes <= 1440;
  return (
    <div className="container">
      <AppBar />
      <main className="card room-setup solo-setup" id="main-content" tabIndex={-1}>
        <a className="back-link" href={href.browse('library')}><Icon name="arrowLeft" />Quiz library</a>
        <h1 className="hero__title">Solo quiz</h1>
        {actions.error && <Alert>{actions.error}</Alert>}
        <div className="inline" aria-label="Practice mode" role="group">
          {[true, false].map(mode => <button type="button" key={String(mode)} className={timed === mode ? 'btn btn--primary' : 'btn btn--secondary'}
            aria-pressed={timed === mode} onClick={() => setTimed(mode)}>{mode ? 'Timed practice' : 'Choose a quiz'}</button>)}
        </div>
        {timed ? <form className="practice-form" onSubmit={event => {
          event.preventDefault();
          if (valid && bank && count <= bank.available && !actions.busy) void actions.startSolo('', minutes);
        }}>
          <h2>General Studies practice</h2>
          <p>Set aside time for a mixed question set at UPSC Prelims Paper I pace.</p>
          <label htmlFor="practice-time">How much time do you have?</label>
          <div className="inline">
            <input id="practice-time" type="number" step="any" required value={value} onChange={e => setValue(e.target.value)} />
            <select aria-label="Time unit" value={unit} onChange={e => { setUnit(e.target.value); setValue(e.target.value === 'hours' ? '1' : '12'); }}>
              <option value="minutes">Minutes</option><option value="hours">Hours</option>
            </select>
          </div>
          <p role="status">{loadError ? 'Couldn’t load the question bank.' : !bank ? 'Checking available questions…'
            : !valid ? 'Choose a duration of 2 minutes to 24 hours, in whole minutes.'
            : count > bank.available ? `This duration needs ${count} questions. The bank has ${bank.available}. Choose a shorter session.`
            : `${count} ${count === 1 ? 'question' : 'questions'} · ${minutes} minutes total · 72 seconds per question on average`}</p>
          {loadError && <button type="button" className="btn btn--secondary" onClick={() => setRetry(r => r + 1)}>Retry</button>}
          <button className="btn btn--accent btn--lg" disabled={!valid || !bank || count > bank.available || actions.busy !== null}>
            {actions.busy ? 'Starting…' : 'Start timed practice'}<Icon name="arrowRight" /></button>
        </form> : <>
        <QuizPicker selected={selected} onChange={setSelected} disabled={actions.busy !== null}
          onSubjectChange={id => { if (id && id !== selected?.subjectId) setSelected(undefined); }} />
        {selected && <p className="small quiz-info" role="status">{selected.questionCount} questions · 30 seconds each</p>}
        <div><button className="btn btn--accent btn--lg" disabled={!selected || actions.busy !== null}
          onClick={() => selected && actions.startSolo(selected.id)}>{actions.busy ? 'Starting…' : 'Start quiz'}<Icon name="arrowRight" /></button></div></>}
      </main>
    </div>
  );
}
