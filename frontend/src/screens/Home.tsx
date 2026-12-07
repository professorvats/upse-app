import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { api, type QuizSummary, type Topic } from '../api';
import { ROOM_CODE, rooms, type Joined } from '../rooms';
import { href, navigate, type QuizTab } from '../router';
import { activeRoomCode } from '../session';
import { Icon, type IconName } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { Dropdown } from '../components/Dropdown';
import { QuizSetup } from '../components/CreateRoomForm';
import { RoomInvite } from '../components/RoomInvite';
import { Leaderboard } from '../components/Leaderboard';
import { OpenRoomList, useRoomActions } from '../components/OpenRooms';
import { LandingHero } from './LandingHero';
import { MoreResults, useInfiniteList } from '../components/InfiniteList';
import { useProfile } from '../profile';
import { useSubjects } from '../useSubjects';

const History = lazy(() => import('./History').then(module => ({ default: module.History })));

export function Home({ tab, query }: { tab: QuizTab | 'results'; query: URLSearchParams }) {
  const actions = useRoomActions();
  const { profile } = useProfile();
  const recent = activeRoomCode();
  const landing = tab === 'home';
  const results = tab === 'results' || (landing && query.get('view') === 'history');
  const [roomRevision, setRoomRevision] = useState(0);
  const [createdRooms, setCreatedRooms] = useState<Record<string, Joined>>({});
  const [mode, setMode] = useState<{ value: 'solo' | 'friends'; revision: number }>({ value: 'solo', revision: 0 });
  const playQuery = new URLSearchParams(query);
  playQuery.delete('view');
  const historyQuery = new URLSearchParams(playQuery);
  historyQuery.set('view', 'history');
  const chooserHeading = useRef<HTMLHeadingElement>(null);
  const focusChooser = useRef(false);

  function focusAndScroll() {
    chooserHeading.current?.scrollIntoView({ block: 'start' });
    chooserHeading.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!results && focusChooser.current) {
      focusChooser.current = false;
      focusAndScroll();
    }
  }, [results]);

  function showChooser(value: 'solo' | 'friends') {
    setMode(current => ({ value, revision: current.revision + 1 }));
    if (results) {
      focusChooser.current = true;
      navigate(href.browse('home', playQuery));
    } else focusAndScroll();
  }

  function addRoom(quizId: string, joined: Joined) {
    setCreatedRooms(current => ({ ...current, [quizId]: joined }));
    setRoomRevision(current => current + 1);
  }

  return (
    <div className={`container${landing ? ' home-page--landing' : ''}`}>
      <AppBar />
      <main className="home-main" id="main-content" tabIndex={-1}>
        {landing && !results && <LandingHero onBrowse={() => showChooser('solo')}>
          <JoinCard busy={actions.busy} onJoin={actions.join} error={actions.error} compact />
        </LandingHero>}
        <div className="home-activity">
          <nav className="section-nav catalog-tabs" aria-label="Quiz activity">
            <a href={href.browse('home', playQuery)} aria-current={!results ? 'page' : undefined}>Play</a>
            <a href={href.browse('home', historyQuery)} aria-current={results ? 'page' : undefined}>My progress</a>
          </nav>
          {!results && recent && <a className="resume-link" href={href.room(recent)}>
            <Icon name="replay" />Resume last session<Icon name="arrowRight" />
          </a>}
        </div>
        {results ? <Suspense fallback={<p role="status">Loading results…</p>}><History /></Suspense> : (
          <div className="home-bento">
            <QuizChooser key={playQuery.toString()} query={playQuery} tab={tab as QuizTab} heading={chooserHeading}
              mode={mode} createdRooms={createdRooms} onCreated={addRoom} />
            <div className="home-bento-side">
              {!landing && <JoinCard busy={actions.busy} onJoin={actions.join} error={actions.error} />}
              <RoomsHub key={`${profile?.profile.id ?? ''}:${roomRevision}`}
                onCreate={() => showChooser('friends')} />
              <Leaderboard periodToggle />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

const subjectIcons: Readonly<Record<string, IconName>> = {
  polity: 'courthouse', geography: 'globe', history: 'scroll', economy: 'chart',
  environment: 'leaf', science: 'flask',
};

const pageSize = 5;

function QuizChooser({ query, tab, heading, mode, createdRooms, onCreated }: {
  query: URLSearchParams; tab: QuizTab; heading: RefObject<HTMLHeadingElement>;
  mode: { value: 'solo' | 'friends'; revision: number };
  createdRooms: Record<string, Joined>; onCreated: (quizId: string, joined: Joined) => void;
}) {
  const actions = useRoomActions();
  const [selectedQuiz, setSelectedQuiz] = useState<string>();
  const subject = query.get('subject') ?? '';
  const topic = subject ? query.get('topic') ?? '' : '';
  const search = (query.get('q') ?? '').trim().slice(0, 100);
  const load = useCallback(async (offset: number) => {
    const data = await api.quizPage({ limit: pageSize, offset, subjectId: subject, topicId: topic, search });
    const end = offset + data.quizzes.length;
    return { items: data.quizzes.map(quiz => ({ quiz, total: data.total })), next: data.quizzes.length && end < data.total ? end : null };
  }, [subject, topic, search]);
  const feed = useInfiniteList(load);
  const quizzes = [...new Map(feed.items?.map(({ quiz }) => [quiz.id, quiz])).values()];
  const count = feed.items?.[feed.items.length - 1]?.total ?? 0;
  const filtered = Boolean(subject || topic || search);

  function update(filters: { subject?: string; topic?: string; q?: string }) {
    const next = new URLSearchParams(query);
    next.delete('page');
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    navigate(href.browse(tab, next));
  }

  function select(quiz: QuizSummary) {
    actions.clearError();
    setSelectedQuiz(value => value === quiz.id ? undefined : quiz.id);
  }

  return (
    <section className="card quiz-browser home-tile" aria-labelledby="quiz-list-heading">
      <div>
        <h2 className="home-tile-title" id="quiz-list-heading" ref={heading} tabIndex={-1}>Start a quiz</h2>
        <p className="small">Pick a quiz to play solo or invite friends.</p>
      </div>
      <div className="library-filters">
        <form role="search" className="field" onSubmit={event => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('q');
          update({ q: String(value ?? '').trim() });
        }}>
          <label htmlFor="library-search" className="sr-only">Search quizzes</label>
          <div className="quiz-search-controls">
            <input id="library-search" name="q" className="input" type="search" maxLength={100}
              defaultValue={search} placeholder="Search by quiz title" />
            <button className="btn btn--secondary" aria-label="Search quizzes"><Icon name="search" size={18} /></button>
          </div>
        </form>
        <BrowseFilters subject={subject} topic={topic} onChange={(subject, topic) => update({ subject, topic })} />
      </div>
      <div className="spread home-feed-summary">
        <p className="small" role="status">
          {feed.items ? `${count} ${count === 1 ? 'quiz' : 'quizzes'}` : feed.pending ? 'Loading quizzes…' : ''}
        </p>
        {filtered && <a href={href.browse(tab)}>Clear filters</a>}
      </div>
      <div className="feed-window quiz-feed" aria-label="Quiz choices" role="region" tabIndex={0}>
        {quizzes.length > 0 && <ul className="library-list">
          {quizzes.map(quiz => {
            const expanded = selectedQuiz === quiz.id;
            const panelId = `quiz-setup-${quiz.id}`;
            const saved = createdRooms[quiz.id];
            const created = saved && saved.room.closesAt > Date.now() ? saved : undefined;
            return <li key={quiz.id}>
              <button type="button" className="library-quiz quiz-disclosure" aria-expanded={expanded}
                aria-controls={expanded ? panelId : undefined} disabled={actions.busy !== null} onClick={() => select(quiz)}>
                <span className="library-quiz__icon" data-subject={quiz.subjectId} aria-hidden="true">
                  <Icon name={subjectIcons[quiz.subjectId ?? ''] ?? 'book'} size={20} />
                </span>
                <span className="library-quiz__text">
                  <strong>{quiz.title}</strong>
                  <span className="small">{quiz.subject} · {quiz.questionCount} questions</span>
                </span>
                <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={19} />
              </button>
              {expanded && <div id={panelId} className="quiz-disclosure-panel">
                {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
                {created ? <RoomInvite room={created.room} inline>
                  <div className="inline"><button type="button" className="btn btn--primary" disabled={actions.busy !== null}
                    onClick={() => actions.startCreated(created)}>
                    {actions.busy === 'start' ? 'Starting…' : 'Start room quiz'}<Icon name="arrowRight" />
                  </button>
                  <button type="button" className="btn btn--secondary" disabled={actions.busy !== null}
                    onClick={() => actions.startSolo(quiz.id)}>
                    {actions.busy === 'solo' ? 'Starting…' : 'Play solo'}
                  </button></div>
                </RoomInvite> : <QuizSetup key={mode.revision} quiz={quiz} actions={actions} inline
                  initialMode={mode.value} onCreated={joined => onCreated(quiz.id, joined)} />}
              </div>}
            </li>;
          })}
        </ul>}
        {feed.error ? <FeedError error={feed.error} retry={feed.retry} /> : !feed.items ? <div className="list" aria-hidden="true">
          {[0, 1, 2].map(i => <div key={i} className="skeleton" />)}
        </div> : quizzes.length === 0 ? <p className="empty">
          {filtered ? 'No quizzes match these filters.' : 'No quizzes are available yet.'}
        </p> : <MoreResults label="quizzes" pending={feed.pending} more={feed.more} onMore={feed.next} />}
      </div>
    </section>
  );
}

function FeedError({ error, retry }: { error: string; retry: () => void }) {
  return <div className="library-error feed-error"><Alert>{error}</Alert>
    <button className="btn btn--secondary" onClick={retry}>Try again</button>
  </div>;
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
      <label htmlFor="browse-topic">{subject === 'school-maths' ? 'Class' : 'Topic'}</label>
      <Dropdown id="browse-topic" label={subject === 'school-maths' ? 'Class' : 'Topic'} value={topic}
        options={[{ value: '', label: subject === 'school-maths' ? 'All classes' : 'All topics' }, ...current.items.map(item => ({ value: item.id, label: item.title }))]}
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

function RoomsHub({ onCreate }: { onCreate: () => void }) {
  const actions = useRoomActions();
  const load = useCallback(async (offset: number) => {
    const rows = await (await rooms()).publicRooms({ feed: 'home', limit: pageSize + 1, offset });
    return { items: rows.slice(0, pageSize), next: rows.length > pageSize ? offset + pageSize : null };
  }, []);
  const feed = useInfiniteList(load);
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setTime(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const active = feed.items && [...new Map(feed.items.map(room => [room.code, room])).values()]
    .filter(room => room.closesAt > time);
  const ownedCodes = new Set(active?.filter(room => room.owned).map(room => room.code));

  return (
    <section className="card rooms-browser home-tile" aria-labelledby="rooms-heading">
      <div className="spread">
        <h2 className="home-tile-title" id="rooms-heading">Rooms</h2>
        <button type="button" className="btn btn--accent" onClick={onCreate}>
          <Icon name="plus" />Create room
        </button>
      </div>
      {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
      <div className="feed-window room-feed" role="region" aria-label="Active rooms" tabIndex={0}>
        <OpenRoomList list={active ?? null} error={active?.length ? null : feed.error ?? null}
          onRetry={feed.retry} showQuiz ownedCodes={ownedCodes} busy={actions.busy} onJoin={actions.join}
          empty="No active rooms right now." />
        {active?.length && feed.error ? <FeedError error={feed.error} retry={feed.retry} /> :
          <MoreResults label="rooms" pending={feed.pending} more={feed.more} onMore={feed.next} />}
      </div>
    </section>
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
