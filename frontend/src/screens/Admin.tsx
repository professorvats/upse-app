import { useEffect, useMemo, useState } from 'react';
import { request } from '../api';
import { Alert, AppBar } from '../components/ui';
import { Icon } from '../components/Icon';
import { href } from '../router';

type Scope = { subjectId: string | null; topicId: string | null; chapterId: string | null; classLevel: number | null };
type Counts = { total: number; ready: number; draft: number };
type Label = { id: string; title: string };
type Coverage = {
  subjects: Label[];
  topics: (Label & Pick<Scope, 'subjectId'>)[];
  chapters: (Label & Omit<Scope, 'chapterId'> & { book: string })[];
  questions: (Scope & Counts)[];
  quizzes: (Label & { playable: number; total: number })[];
  placements: (Scope & { quizId: string; total: number })[];
};

const dimensions = { subjectId: 'Subject', classLevel: 'Class', topicId: 'Topic', chapterId: 'Chapter' } as const;
type Dimension = keyof typeof dimensions;
type Group = { title: string; detail?: string; counts: Counts; sets: Map<string, number> };
const grades = Array.from({ length: 7 }, (_, index) => index + 6);
const blankCounts = (): Counts => ({ total: 0, ready: 0, draft: 0 });
const number = new Intl.NumberFormat('en-IN');

function accumulate(target: Counts, counts: Counts) {
  target.ready += counts.ready;
  target.draft += counts.draft;
  target.total += counts.total;
}

function organize(data: Coverage, dimension: Dimension, subject: string, grade: string) {
  const groups = new Map<string, Group>();
  const totals = blankCounts();
  const quizzes = new Set<string>();
  const chapters = new Map(data.chapters.map(chapter => [chapter.id, chapter]));
  const matches = (item: Partial<Scope>) => (!subject || subject === item.subjectId) && (!grade || grade === String(item.classLevel));
  const sortOf = (scope: Scope) => String(scope[dimension] ?? '');
  function add(key: string, title: string, detail?: string) {
    const group = { title, detail, counts: blankCounts(), sets: new Map<string, number>() };
    groups.set(key, group);
    return group;
  }

  if (dimension === 'subjectId') {
    for (const item of data.subjects) if (!subject || subject === item.id) add(item.id, item.title);
  } else if (dimension === 'classLevel') {
    for (const level of grades) if (!grade || grade === String(level)) add(String(level), `Class ${level}`);
  } else if (dimension === 'topicId') {
    for (const item of data.topics) if (!subject || subject === item.subjectId) add(item.id, item.title);
  } else {
    for (const item of data.chapters) {
      if (matches(item)) add(item.id, item.title, [item.book, item.classLevel && `Class ${item.classLevel}`].filter(Boolean).join(' · '));
    }
  }

  function groupFor(item: Scope) {
    const key = sortOf(item);
    const existing = groups.get(key);
    if (existing) return existing;
    const chapter = dimension === 'chapterId' ? chapters.get(key) : undefined;
    const label = dimension === 'classLevel' && key ? `Class ${key}`
      : chapter?.title ?? `Unassigned ${dimensions[dimension].toLowerCase()}`;
    return add(key, label, chapter?.book);
  }
  for (const item of data.questions) {
    if (!matches(item)) continue;
    accumulate(totals, item);
    accumulate(groupFor(item).counts, item);
  }
  for (const item of data.placements) {
    if (!matches(item)) continue;
    quizzes.add(item.quizId);
    const sets = groupFor(item).sets;
    sets.set(item.quizId, (sets.get(item.quizId) ?? 0) + item.total);
  }
  return { groups, totals, quizCount: quizzes.size };
}

export function Admin() {
  const [data, setData] = useState<Coverage>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [dimension, setDimension] = useState<Dimension>('subjectId');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState('');
  const [order, setOrder] = useState('asc');
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    request<Coverage>('/admin/coverage')
      .then(result => { if (active) setData(result); })
      .catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);

  const view = useMemo(() => data && organize(data, dimension, subject, grade), [data, dimension, subject, grade]);
  const rows = view && [...view.groups].sort(([, a], [, b]) =>
    (order === 'asc' ? a.counts.ready - b.counts.ready : b.counts.ready - a.counts.ready) || a.title.localeCompare(b.title));
  const sets = useMemo(() => new Map(data?.quizzes.map(quiz => [quiz.id, quiz])), [data]);

  return <div className="workspace workspace--admin">
    <AppBar homeHref="/" />
    <main id="main-content" tabIndex={-1} className="admin-page">
      <header className="spread admin-heading">
        <h1 className="display">Question bank coverage</h1>
        <button type="button" className="btn btn--secondary" disabled={loading}
          onClick={() => setRefresh(value => value + 1)}><Icon name="replay" /> Refresh</button>
      </header>
      {error && <Alert>{error}</Alert>}
      {!view ? <p role="status">{loading ? 'Loading coverage…' : 'Coverage unavailable.'}</p> : <>
        <dl className="admin-totals" aria-label="Coverage totals">
          <div><dt>Ready to use</dt><dd>{number.format(view.totals.ready)}</dd></div>
          <div><dt>Draft questions</dt><dd>{number.format(view.totals.draft)}</dd></div>
          <div><dt>Questions in bank</dt><dd>{number.format(view.totals.total)}</dd></div>
          <div><dt>Quiz sets</dt><dd>{number.format(view.quizCount)}</dd></div>
        </dl>
        <div className="admin-filters">
          <label className="field">Group by
            <select className="input" value={dimension} onChange={event => { setDimension(event.target.value as Dimension); setOpen(null); }}>
              {Object.entries(dimensions).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
          <label className="field">Subject
            <select className="input" value={subject} onChange={event => { setSubject(event.target.value); setOpen(null); }}>
              <option value="">All subjects</option>
              {data?.subjects.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select>
          </label>
          <label className="field">Class
            <select className="input" value={grade} onChange={event => { setGrade(event.target.value); setOpen(null); }}>
              <option value="">All classes</option>
              {grades.map(level => <option value={level} key={level}>Class {level}</option>)}
              <option value="null">Unassigned</option>
            </select>
          </label>
          <label className="field">Sort by ready questions
            <select className="input" value={order} onChange={event => setOrder(event.target.value)}>
              <option value="asc">Fewest first</option><option value="desc">Most first</option>
            </select>
          </label>
        </div>
        <section className="admin-table panel-scroll" tabIndex={0} aria-label="Question and quiz counts">
          <table>
            <thead><tr><th scope="col">{dimensions[dimension]}</th><th scope="col">Ready</th><th scope="col">Draft</th><th scope="col">In bank</th><th scope="col">Quizzes</th></tr></thead>
            <tbody>
              {rows?.map(([key, group]) => <CoverageRow key={key} group={group} sets={sets} expanded={open === key}
                onToggle={() => setOpen(value => value === key ? null : key)} />)}
              {rows?.length === 0 && <tr><td colSpan={5}>No coverage matches these filters.</td></tr>}
            </tbody>
          </table>
        </section>
      </>}
    </main>
  </div>;
}

function CoverageRow({ group, sets, expanded, onToggle }: {
  group: Group; sets: Map<string, Coverage['quizzes'][number]>; expanded: boolean; onToggle: () => void;
}) {
  return <>
    <tr>
      <th scope="row"><button type="button" className="admin-row-button" aria-expanded={expanded} onClick={onToggle}>
        <Icon name={expanded ? 'chevronUp' : 'chevronDown'} />
        <span>{group.title}{group.detail && <small>{group.detail}</small>}</span>
      </button></th>
      <td data-empty={group.counts.ready === 0 || undefined}>{number.format(group.counts.ready)}</td>
      <td>{number.format(group.counts.draft)}</td>
      <td>{number.format(group.counts.total)}</td>
      <td>{number.format(group.sets.size)}</td>
    </tr>
    {expanded && <tr className="admin-set-row"><td colSpan={5}>
      {group.sets.size === 0 ? <p>No quizzes in this group.</p> : <ul>
        {[...group.sets].sort(([a], [b]) => (sets.get(a)?.title ?? a).localeCompare(sets.get(b)?.title ?? b)).map(([id, count]) => {
          const quiz = sets.get(id);
          if (!quiz) return null;
          return <li key={id}><span>{quiz.playable ? <a href={`/${href.quiz(id)}`}>{quiz.title}</a> : quiz.title}</span>
            <span>{count} of {quiz.total} questions · {quiz.playable ? 'Playable' : 'Unavailable'}</span></li>;
        })}
      </ul>}
    </td></tr>}
  </>;
}
