import { useState } from 'react';
import type { QuizSummary } from '../api';
import { useQuizPage } from '../useQuizPage';
import { useSubjects } from '../useSubjects';
import { Dropdown } from './Dropdown';
import { QuizPagination } from './QuizPagination';
import { Alert } from './ui';

const pageSize = 24;

export function QuizPicker({ selected, disabled, onChange, onSubjectChange }: {
  selected?: QuizSummary; disabled: boolean; onChange: (quiz: QuizSummary) => void;
  onSubjectChange?: (subjectId: string) => void;
}) {
  const { subjects, loading, error: subjectError, retry: retrySubjects } = useSubjects();
  const [subjectId, setSubjectId] = useState('');
  const [term, setTerm] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const { data, error, total, retry } = useQuizPage({ limit: pageSize, offset: page * pageSize, subjectId, search });
  const quizzes = data?.quizzes ?? [];
  const current = !subjectId || selected?.subjectId === subjectId ? selected : undefined;
  const options = current?.id && !quizzes.some(quiz => quiz.id === current.id) ? [current, ...quizzes] : quizzes;
  return <>
    <div className="field">
      <label htmlFor="picker-subject">Subject</label>
      <Dropdown id="picker-subject" label="Subject" value={subjectId} disabled={disabled || loading || !subjects.length}
        options={[{ value: '', label: loading ? 'Loading subjects…' : 'All subjects' }, ...subjects.map(item => ({ value: item.id, label: item.title }))]}
        onChange={id => {
          setSubjectId(id);
          setPage(0);
          onSubjectChange?.(id);
        }} />
      {subjectError && <><Alert>{subjectError}</Alert>
        <div><button type="button" className="btn btn--secondary btn--sm" onClick={retrySubjects}>Retry subjects</button></div></>}
    </div>
    <form className="field" onSubmit={event => {
      event.preventDefault();
      setSearch(term.trim());
      setPage(0);
    }}>
      <label htmlFor="quiz-search">Search quizzes</label>
      <div className="quiz-search-controls">
        <input id="quiz-search" className="input" type="search" value={term} maxLength={100}
          placeholder="Search by title" onChange={event => setTerm(event.target.value)} disabled={disabled} />
        <button className="btn btn--secondary btn--sm" disabled={disabled}>Search</button>
      </div>
    </form>
    {error ? <div className="field">
      <Alert>{error}</Alert>
      <div><button type="button" className="btn btn--secondary btn--sm" onClick={retry}>Try again</button></div>
    </div> : <div className="field">
      <label htmlFor="room-quiz">Quiz</label>
      <Dropdown id="room-quiz" label="Quiz" value={current?.id ?? ''} placeholder="Choose a quiz"
        disabled={disabled || !data}
        options={options.map(quiz => ({ value: quiz.id, label: `${quiz.title} · ${quiz.questionCount} questions`, group: quiz.subject }))}
        onChange={id => {
          const quiz = options.find(item => item.id === id);
          if (quiz) onChange(quiz);
        }} />
      {!data && <p className="small" role="status">Loading quizzes…</p>}
      {data && !quizzes.length && <p className="small" role="status">
        {data.total ? 'This page is no longer available.' : 'No quizzes match this search.'}
      </p>}
      <QuizPagination page={page} pages={Math.ceil((total ?? 0) / pageSize)} onChange={setPage} />
    </div>}
  </>;
}
