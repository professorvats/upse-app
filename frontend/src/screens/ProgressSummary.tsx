import { useEffect, useState } from 'react';
import { request, type ProfileSession } from '../api';
import { Alert } from '../components/ui';
import { Icon, SubjectIcon } from '../components/Icon';
import './progress.css';

type Activity = { quizzes: number; correct: number; questions: number; accuracy: number | null };
type Comparison = { recent: Activity; previous: Activity; accuracyChange: number | null };
type Day = Activity & { date: string };
type Progress = Comparison & { days: Day[]; subjects: (Comparison & { id: string; title: string })[] };
const dayLabel = (date: string) => new Date(`${date}T00:00:00+05:30`).toLocaleDateString('en-IN', {
  day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata',
});
const countLabel = (value: number) => `${value} ${value === 1 ? 'quiz' : 'quizzes'}`;

function AccuracyChange({ change }: { change: number | null }) {
  if (change === null) return null;
  const tone = change === 0 ? 'same' : change > 0 ? 'up' : 'down';
  return <span className="accuracy-change" data-trend={tone} title={change === 0 ? 'No change' : `${Math.abs(change)} percentage points ${change > 0 ? 'higher' : 'lower'}`}>
    {change === 0 ? 'No change' : `${change > 0 ? '+' : '−'}${Math.abs(change)} pp`}
  </span>;
}

function DailyActivity({ days }: { days: Day[] }) {
  const [selected, setSelected] = useState<string>();
  const current = days.find(item => item.date === selected) ?? [...days].reverse().find(item => item.quizzes > 0) ?? days[days.length - 1];
  const max = Math.max(1, ...days.map(item => item.quizzes));
  if (!current) return null;
  return <section className="daily-activity" aria-label="Daily quizzes completed">
    <h2 className="card__title">Daily quizzes</h2>
    <div className="daily-activity-chart">
      {days.map(item => {
        const label = `${dayLabel(item.date)}, ${countLabel(item.quizzes)} completed${item.accuracy === null ? '' : `, ${item.accuracy}% accuracy`}`;
        return <button key={item.date} type="button" title={label} aria-label={label} aria-pressed={current.date === item.date}
          onClick={() => setSelected(item.date)}>
          <span className="daily-activity-bar" style={{ height: `${Math.max(4, 100 * item.quizzes / max)}%` }}
            data-empty={!item.quizzes || undefined} aria-hidden="true" />
        </button>;
      })}
    </div>
    <div className="daily-activity-dates"><span>{dayLabel(days[0].date)}</span><span>{dayLabel(days[days.length - 1].date)}</span></div>
    <p className="daily-activity-detail" aria-live="polite">{dayLabel(current.date)} · {countLabel(current.quizzes)} completed
      {current.accuracy === null ? '' : ` · ${current.accuracy}% accuracy`}</p>
  </section>;
}

export function ProgressSummary({ profile }: { profile: ProfileSession | null }) {
  const [data, setData] = useState<Progress>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const token = profile?.token;
  useEffect(() => {
    if (!token || import.meta.env.MODE === 'telegram') return;
    let active = true;
    setError('');
    request<Progress>('/profiles/progress', { token })
      .then(result => { if (active) setData(result); })
      .catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [token, retry]);

  if (import.meta.env.MODE === 'telegram') return null;

  return <section className="card home-tile progress-bento" aria-labelledby="progress-title">
    <header className="spread">
      <h1 className="home-tile-title" id="progress-title">Your progress</h1>
      <span className="small">Last 14 days</span>
    </header>
    <div className="progress-inner panel-scroll" role="region" aria-label="Activity and subject progress" tabIndex={0}>
      {!token ? <p className="small">Play a quiz to see your daily activity and subject accuracy here.</p>
        : error ? <><Alert>{error}</Alert>
          <button type="button" className="btn btn--secondary" onClick={() => setRetry(value => value + 1)}>Try again</button></>
        : !data ? <div className="skeleton" role="status" aria-label="Loading progress" />
        : <>
          <dl className="progress-totals">
            <div><dt>Quizzes completed</dt><dd>{data.recent.quizzes}</dd><small>{countLabel(data.previous.quizzes)} in the prior 14 days</small></div>
            <div><dt>Accuracy</dt><dd>{data.recent.accuracy === null ? '—' : `${data.recent.accuracy}%`} <AccuracyChange change={data.accuracyChange} /></dd>
              <small>{data.recent.questions ? `${data.recent.correct} of ${data.recent.questions} correct` : 'Complete a quiz to see accuracy'}</small>
            </div>
          </dl>
          <DailyActivity days={data.days} />
          <section className="subject-progress" aria-label="Progress by subject">
            <h2 className="card__title">By subject</h2>
            <p className="small">Accuracy change vs. the prior 14 days</p>
            {data.subjects.length ? <ul>
              {data.subjects.map(subject => <li key={subject.id}>
                <span className="subject-progress-icon"><SubjectIcon subjectId={subject.id} /></span>
                <div className="subject-progress-name">
                  <strong>{subject.title}</strong>
                  <small>{subject.recent.correct} of {subject.recent.questions} correct</small>
                </div>
                {subject.recent.accuracy !== null && <div className="subject-progress-score">
                  <span className="subject-meter" aria-hidden="true"><span style={{ width: `${subject.recent.accuracy}%` }} /></span>
                  <span>{subject.recent.accuracy}%</span>
                </div>}
                <AccuracyChange change={subject.accuracyChange} />
              </li>)}
            </ul> : <p className="small subject-progress-empty"><Icon name="target" /> Subject accuracy appears after a completed quiz.</p>}
          </section>
        </>}
    </div>
  </section>;
}
