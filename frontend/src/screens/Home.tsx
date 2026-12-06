import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { api, type Topic } from '../api';
import { ROOM_CODE, type Joined } from '../rooms';
import { href, navigate, type QuizTab } from '../router';
import { activeRoomCode } from '../session';
import { Icon, type IconName } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { Dropdown } from '../components/Dropdown';
import { QuizSetup } from '../components/CreateRoomForm';
import { RoomInvite } from '../components/RoomInvite';
import { Leaderboard } from '../components/Leaderboard';
import { OpenRoomList, usePublicRooms, useRoomActions } from '../components/OpenRooms';
import { LandingHero } from './LandingHero';
import { QuizPagination } from '../components/QuizPagination';
import { useQuizPage } from '../useQuizPage';
import { useSubjects } from '../useSubjects';

const History = lazy(() => import('./History').then(module => ({ default: module.History })));

export function Home({ tab, query }: { tab: QuizTab | 'results'; query: URLSearchParams }) {
  const actions = useRoomActions();
  const recent = activeRoomCode();
  const landing = tab === 'home';
  const results = tab === 'results' || (landing && query.get('view') === 'history');
  const [roomRevision, setRoomRevision] = useState(0);
  const playQuery = new URLSearchParams(query);
  playQuery.delete('view');
  const historyQuery = new URLSearchParams(playQuery);
  historyQuery.set('view', 'history');
  const roomsFirst = tab === 'global' || tab === 'mine';
  const libraryHeading = useRef<HTMLHeadingElement>(null);
  const focusLibrary = useRef(false);
  function focusAndScroll() {
    libraryHeading.current?.scrollIntoView({ block: 'start' });
    libraryHeading.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!results && focusLibrary.current) {
      focusLibrary.current = false;
      focusAndScroll();
    }
  }, [results]);
  function showLibrary() {
    if (results) {
      focusLibrary.current = true;
      navigate(href.browse('home', playQuery));
    } else focusAndScroll();
  }
  const roomPanel = <RoomsHub key={JSON.stringify([tab, query.get('subject'), query.get('topic'), roomRevision])}
    query={query} actions={actions} compact={landing} primary={roomsFirst} />;

  return (
    <div className={`container${landing ? ' home-page--landing' : ''}`}>
      <AppBar />
      <main className="home-main" id="main-content" tabIndex={-1}>
        {!results && recent && <a className="resume-link" href={href.room(recent)}>
          <Icon name="replay" />Continue your last session<Icon name="arrowRight" />
        </a>}
        {landing && <>
          <LandingHero onBrowse={showLibrary}>
            <JoinCard busy={actions.busy} onJoin={actions.join} error={actions.error} compact />
          </LandingHero>
        </>}
        <nav className="section-nav catalog-tabs" aria-label="Quiz activity">
          <a href={href.browse('home', playQuery)} aria-current={!results ? 'page' : undefined}>Quizzes</a>
          <a href={href.browse('home', historyQuery)} aria-current={results ? 'page' : undefined}>History</a>
        </nav>
        {results ? <Suspense fallback={<p role="status">Loading results…</p>}><History /></Suspense> : <>
          {roomsFirst && roomPanel}
          <QuizLibrary query={query} landing={landing} embedded={landing || roomsFirst} heading={libraryHeading}
            onRoomCreated={() => setRoomRevision(value => value + 1)} />
          {!roomsFirst && roomPanel}
          {landing && <Leaderboard periodToggle />}
        </>}
      </main>
    </div>
  );
}

const subjectIcons: Readonly<Record<string, IconName>> = {
  polity: 'courthouse', geography: 'globe', history: 'scroll', economy: 'chart',
  environment: 'leaf', science: 'flask',
};

function QuizLibrary({ query, landing, embedded, heading, onRoomCreated }: {
  query: URLSearchParams; landing: boolean; embedded: boolean; heading: RefObject<HTMLHeadingElement>; onRoomCreated: () => void;
}) {
  const actions = useRoomActions();
  const [selection, setSelection] = useState<{ scope: string; quizId: string }>();
  const [createdRooms, setCreatedRooms] = useState<Record<string, Joined>>({});
  const scope = query.toString();
  const expandedId = selection?.scope === scope ? selection.quizId : undefined;
  const browseTab = landing ? 'home' : 'library';
  const subject = query.get('subject') ?? '';
  const topic = subject ? query.get('topic') ?? '' : '';
  const search = (query.get('q') ?? '').trim().slice(0, 100);
  const requestedPage = Number(query.get('page') ?? 1);
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 1_000_000 ? requestedPage - 1 : 0;
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchInput.current) searchInput.current.value = search;
  }, [search]);

  function update(filters: { subject?: string; topic?: string; q?: string; page?: number }) {
    const next = new URLSearchParams(query);
    next.delete('page');
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, String(value));
      else next.delete(key);
    }
    actions.clearError();
    setSelection(undefined);
    navigate(href.browse(browseTab, next));
  }

  const pageSize = 6;
  const { data, error, total, retry } = useQuizPage({ limit: pageSize, offset: page * pageSize, subjectId: subject, topicId: topic, search });
  const filtered = Boolean(subject || topic || search);

  return (
    <>
      <section className="page-head">
        {embedded ? <h2 className="hero__title" ref={heading} tabIndex={-1}>Quiz library</h2>
          : <h1 className="display" ref={heading} tabIndex={-1}>Quiz library</h1>}
      </section>

      <section className="card quiz-browser" aria-labelledby="quiz-list-heading">
        <div className="library-filters">
          <form role="search" className="field" onSubmit={event => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get('q');
            update({ q: String(value ?? '').trim() });
          }}>
            <label htmlFor="library-search">Search quizzes</label>
            <div className="quiz-search-controls">
              <input ref={searchInput} id="library-search" name="q" className="input" type="search" maxLength={100}
                defaultValue={search} placeholder="Search by title" />
              <button className="btn btn--secondary">Search</button>
            </div>
          </form>
          <BrowseFilters subject={subject} topic={topic} onChange={(subject, topic) => update({ subject, topic })} />
        </div>

        <div className="spread library-summary">
          <h2 className="card__title" id="quiz-list-heading" ref={resultsHeading} tabIndex={-1}>Quizzes</h2>
          {filtered && <a href={href.browse(browseTab)}>Clear filters</a>}
        </div>
        <div className="small" role="status">
          {error ? '' : data ? `${data.total} ${data.total === 1 ? 'quiz' : 'quizzes'}` : 'Loading quizzes…'}
        </div>

        {error ? <div className="library-error">
          <Alert>{error}</Alert>
          <button className="btn btn--secondary" onClick={retry}>Try again</button>
        </div> : !data ? <div className="list" aria-hidden="true">
          {[0, 1, 2].map(i => <div key={i} className="skeleton" />)}
        </div> : data.quizzes.length ? <ul className="library-list">
          {data.quizzes.map(quiz => {
            const expanded = expandedId === quiz.id;
            const panelId = `quiz-setup-${quiz.id}`;
            const created = createdRooms[quiz.id];
            return <li key={quiz.id}>
              <button type="button" className="library-quiz quiz-disclosure" aria-expanded={expanded}
                aria-controls={expanded ? panelId : undefined} disabled={actions.busy !== null}
                onClick={() => {
                  actions.clearError();
                  setSelection(expanded ? undefined : { scope, quizId: quiz.id });
                }}>
                <span className="library-quiz__icon" aria-hidden="true"><Icon name={subjectIcons[quiz.subjectId ?? ''] ?? 'book'} size={20} /></span>
                <span className="library-quiz__text">
                  <strong>{quiz.title}</strong>
                  <span className="small">{quiz.subject} · {quiz.questionCount} questions</span>
                </span>
                <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={19} />
              </button>
              {expanded && <div id={panelId} className="quiz-disclosure-panel">
                {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
                {created ? <RoomInvite room={created.room} inline>
                  <div><button type="button" className="btn btn--primary" disabled={actions.busy !== null}
                    onClick={() => actions.startCreated(created)}>
                    {actions.busy === 'start' ? 'Starting…' : 'Start quiz'}<Icon name="arrowRight" />
                  </button></div>
                </RoomInvite> : <QuizSetup quiz={quiz} actions={actions} inline
                  onCreated={joined => {
                    setCreatedRooms(rooms => ({ ...rooms, [quiz.id]: joined }));
                    onRoomCreated();
                  }}
                  publicRooms={<QuizPublicRooms quizId={quiz.id} actions={actions} />} />}
              </div>}
            </li>;
          })}
        </ul> : <p className="empty">
          {data.total ? 'This page is no longer available.' : filtered ? 'No quizzes match these filters.' : 'No quizzes are available yet.'}
        </p>}

        <QuizPagination page={page} pages={Math.ceil((total ?? 0) / pageSize)} onChange={next => {
          update({ page: next ? next + 1 : undefined });
          resultsHeading.current?.focus();
        }} />
      </section>
    </>
  );
}

function QuizPublicRooms({ quizId, actions }: { quizId: string; actions: ReturnType<typeof useRoomActions> }) {
  const { list, error, retry, demo } = usePublicRooms({ quizId });
  return <section className="inline-quiz-rooms" aria-labelledby="quiz-public-rooms-heading">
    <div className="spread">
      <h3 className="card__title" id="quiz-public-rooms-heading">Public rooms for this quiz</h3>
      {demo && <span className="badge badge--neutral">Demo rooms</span>}
    </div>
    <OpenRoomList list={list} error={error} onRetry={retry} showQuiz={false}
      busy={actions.busy} onJoin={actions.join} empty="No public rooms yet." />
  </section>;
}

function BrowseFilters({ subject, topic, onChange }: {
  subject: string; topic: string; onChange: (subject: string, topic: string) => void;
}) {
  const { subjects, loading, error, retry } = useSubjects();
  const [topics, setTopics] = useState<{ subject: string; items?: Topic[]; error?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const current = topics?.subject === subject ? topics : undefined;

  useEffect(() => {
    if (!subject) return;
    let live = true;
    api.topics(subject).then(items => {
      if (live) setTopics({ subject, items });
    }).catch(() => { if (live) setTopics({ subject, error: true }); });
    return () => { live = false; };
  }, [subject, attempt]);

  return <>
    <div className="field">
      <label htmlFor="browse-subject">Subject</label>
      <Dropdown id="browse-subject" label="Subject" value={subject} disabled={loading || !!error}
        options={[{ value: '', label: 'All subjects' }, ...subjects.map(item => ({ value: item.id, label: item.title }))]}
        onChange={next => onChange(next, '')} />
    </div>
    {subject && !error && current?.items && current.items.length > 1 && <div className="field">
      <label htmlFor="browse-topic">Topic</label>
      <Dropdown id="browse-topic" label="Topic" value={topic}
        options={[{ value: '', label: 'All topics' }, ...current.items.map(item => ({ value: item.id, label: item.title }))]}
        onChange={next => onChange(subject, next)} />
    </div>}
    {(error || current?.error) && <div className="browse-filters-error inline">
      <Alert>{error ? 'Couldn’t load subjects.' : 'Couldn’t load topics.'}</Alert>
      <button className="btn btn--secondary" onClick={error ? retry : () => {
        setTopics(undefined);
        setAttempt(value => value + 1);
      }}>Reload filters</button>
    </div>}
  </>;
}

function RoomsHub({ query, actions, compact, primary }: {
  query: URLSearchParams; actions: ReturnType<typeof useRoomActions>; compact: boolean; primary: boolean;
}) {
  const subject = query.get('subject') ?? '';
  const topic = subject ? query.get('topic') ?? '' : '';
  const filter = { subjectId: subject || undefined };
  const own = usePublicRooms(filter, true);
  const publicRooms = usePublicRooms(filter);
  const ownedCodes = new Set(own.list?.map(room => room.code));
  const error = own.error ?? publicRooms.error;
  const loaded = (own.list || own.error) && (publicRooms.list || publicRooms.error);
  const combined = [...(own.list ?? []), ...(publicRooms.list ?? []).filter(room => !ownedCodes.has(room.code))];
  const filtered = loaded ? combined.filter(room => room.closesAt > Date.now() && (!topic || room.quiz.topicId === topic)) : null;
  const listHeading = useRef<HTMLElement>(null);
  const pageSize = 5;
  const [selected, setSelected] = useState(0);
  const pages = Math.ceil((filtered?.length ?? 0) / pageSize);
  const page = Math.min(selected, Math.max(0, pages - 1));

  return (
    <>
      <section className="page-head">
        <div className="spread">
          {primary ? <h1 className="display">Rooms</h1> : <h2 className="hero__title">Rooms</h2>}
          {!compact && <button className="btn btn--primary btn--lg" disabled={actions.busy !== null}
            onClick={() => actions.create('', 24, 'private', false)}>
            <Icon name="plus" />{actions.busy === 'create' ? 'Creating…' : 'Create room'}
          </button>}
        </div>
      </section>
      <div className={compact ? undefined : 'rooms-layout'}>
        {!compact && <JoinCard busy={actions.busy} onJoin={actions.join} error={actions.error} />}
        <section className="card rooms-browser" aria-label="Rooms" ref={listHeading} tabIndex={-1}>
          {error && filtered?.length ? <div className="inline">
            <Alert>{error}</Alert>
            <button className="btn btn--secondary btn--sm" onClick={() => { own.retry(); publicRooms.retry(); }}>Try again</button>
          </div> : null}
          <OpenRoomList list={filtered && filtered.slice(page * pageSize, (page + 1) * pageSize)}
            error={filtered?.length ? null : error} onRetry={() => { own.retry(); publicRooms.retry(); }}
            showQuiz ownedCodes={ownedCodes} busy={actions.busy} onJoin={actions.join}
            empty={subject ? 'No active rooms match these filters.' : 'No active rooms right now.'} />
          <QuizPagination page={page} pages={pages} onChange={next => {
            setSelected(next);
            listHeading.current?.focus();
          }} />
        </section>
      </div>
    </>
  );
}

function JoinCard({ busy, onJoin, error, compact }: {
  busy: string | null; onJoin: (code: string) => void; error: string | null; compact?: boolean;
}) {
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!ROOM_CODE.test(clean)) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    setInvalid(false);
    onJoin(clean);
  }

  return (
    <form className={compact ? 'landing-join' : 'card join-card'} onSubmit={submit} noValidate>
      {!compact && <div>
        <h2 className="card__title">Join with a code</h2>
        <p className="small">Enter the six-character code from your host.</p>
      </div>}
      <div className={compact ? 'landing-join-fields' : 'join-fields'}>
        <label className="field">{compact ? 'Have a room code?' : 'Room code'}
          <input ref={input} className="input input--code" value={code} autoComplete="off" autoCapitalize="characters"
            spellCheck={false} placeholder="e.g. K7QM4P" aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'join-code-error' : undefined}
            onChange={e => { setCode(e.target.value.replace(/\s/g, '').slice(0, 6)); setInvalid(false); }} />
        </label>
        <button className={compact ? 'btn btn--lg landing-join-button' : 'btn btn--accent btn--lg btn--block'}
          disabled={busy !== null}>
          {busy && busy !== 'create' ? 'Opening…' : <>Join room<Icon name="arrowRight" /></>}
        </button>
      </div>
      {invalid && <div id="join-code-error"><Alert>Enter a six-character room code. Codes exclude I, O, 0 and 1.</Alert></div>}
      {error && <Alert>{error}</Alert>}
    </form>
  );
}
