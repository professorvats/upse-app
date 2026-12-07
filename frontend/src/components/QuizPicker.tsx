import { useCallback, useState } from 'react';
import { api, type QuizSummary } from '../api';
import { useSubjects } from '../useSubjects';
import { Dropdown } from './Dropdown';
import { FeedEnd, useInfiniteList } from './InfiniteList';
import { Alert } from './ui';

type QuizChoice = { selected?: QuizSummary; disabled: boolean; onChange: (quiz: QuizSummary) => void };

export function QuizPicker({ selected, disabled, onChange, onSubjectChange }: QuizChoice & {
  onSubjectChange?: (subjectId: string) => void;
}) {
  const { subjects, loading, error, retry } = useSubjects();
  const [subjectId, setSubjectId] = useState('');
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  return <>
    <div className="field">
      <label htmlFor="picker-subject">Subject</label>
      <Dropdown id="picker-subject" label="Subject" value={subjectId} disabled={disabled || loading || !subjects.length}
        options={[{ value: '', label: 'All subjects' }, ...subjects.map(item => ({ value: item.id, label: item.title }))]}
        onChange={id => { setSubjectId(id); onSubjectChange?.(id); }} />
      {error && <><Alert>{error}</Alert>
        <div><button type="button" className="btn btn--secondary btn--sm" onClick={retry}>Retry subjects</button></div></>}
    </div>
    <form className="field" onSubmit={event => { event.preventDefault(); setSearch(term.trim()); }}>
      <label htmlFor="quiz-search">Search quizzes</label>
      <div className="quiz-search-controls">
        <input id="quiz-search" className="input" type="search" value={term} maxLength={100}
          placeholder="Search by title" onChange={event => setTerm(event.target.value)} disabled={disabled} />
        <button className="btn btn--secondary btn--sm" disabled={disabled}>Search</button>
      </div>
    </form>
    <QuizChoices key={JSON.stringify([subjectId, search])} subjectId={subjectId} search={search} disabled={disabled}
      selected={!subjectId || selected?.subjectId === subjectId ? selected : undefined} onChange={onChange} />
  </>;
}

function QuizChoices({ selected, disabled, onChange, subjectId, search }: QuizChoice & { subjectId: string; search: string }) {
  const limit = 10;
  const load = useCallback(async (offset: number) => {
    const { quizzes, total } = await api.quizPage({ limit, offset, subjectId, search });
    const end = offset + quizzes.length;
    return { items: quizzes, next: quizzes.length && end < total ? end : null };
  }, [subjectId, search]);
  const feed = useInfiniteList(load);
  const choices = new Map(feed.items?.map(item => [item.id, item]));
  if (selected?.id && !choices.has(selected.id)) choices.set(selected.id, selected);
  return <div className="quiz-picker-choices panel-scroll" ref={feed.viewport} tabIndex={0} role="region"
    aria-label="Choose a quiz" aria-busy={feed.pending}>
    {choices.size ? <ul>
      {[...choices.values()].map(quiz => <li key={quiz.id}>
        <button type="button" className="quiz-picker-choice" aria-pressed={quiz.id === selected?.id}
          disabled={disabled} onClick={() => onChange(quiz)}><strong>{quiz.title}</strong><span>{quiz.subject}</span></button>
      </li>)}
    </ul> : feed.items && !feed.pending && !feed.error && <p className="small">No quizzes match this search.</p>}
    {feed.error && <><Alert>{feed.error}</Alert>
      <button type="button" className="btn btn--secondary btn--sm" onClick={feed.retry}>Try again</button></>}
    <FeedEnd feed={feed} />
  </div>;
}
