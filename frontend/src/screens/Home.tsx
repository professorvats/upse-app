import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type LibraryDimension, type LibraryPage, type LibraryScope, type QuizSummary } from '../api';
import { ROOM_CODE, rooms, type PublicRoom } from '../rooms';
import { href, navigate, type QuizTab } from '../router';
import { Icon, SubjectIcon, type IconName } from '../components/Icon';
import { Alert, AppBar } from '../components/ui';
import { Dropdown } from '../components/Dropdown';
import { QuizPlayDialog, type QuizTarget } from '../components/CreateRoomForm';
import { QuizDialog } from '../components/QuizDialog';
import { Leaderboard } from '../components/Leaderboard';
import { OpenRoomList, useRoomActions } from '../components/OpenRooms';
import { LandingHero } from './LandingHero';
import { SoloSetup } from '../components/SoloSetup';
import { FeedEnd, useInfiniteList } from '../components/InfiniteList';

const History = lazy(() => import('./History').then(module => ({ default: module.History })));
const telegram = import.meta.env.MODE === 'telegram';

export function Home({ tab, query }: { tab: QuizTab | 'results'; query: URLSearchParams }) {
  const actions = useRoomActions();
  const landing = tab === 'home';
  const results = tab === 'results' || (landing && query.get('view') === 'history');
  const dashboard = landing && !results;
  const [playMode, setPlayMode] = useState<'solo' | 'friends'>('solo');
  const [quickPlay, setQuickPlay] = useState<QuizSummary | 'timed'>();
  const playQuery = new URLSearchParams(query);
  playQuery.delete('view');
  const rankings = results && query.get('view') === 'rankings';
  const section = results ? rankings ? 'rankings' : 'progress' : tab === 'mine' ? 'global' : tab;
  const destinations: { value: string; label: string; icon: IconName; url: string }[] = [
    { value: 'home', label: 'Home', icon: 'dashboard', url: href.home() },
    { value: 'library', label: 'Quiz library', icon: 'book', url: href.browse('library', playQuery) },
    { value: 'global', label: 'Live rooms', icon: 'users', url: href.browse('global') },
    { value: 'progress', label: 'Progress', icon: 'target', url: href.history() },
    { value: 'rankings', label: 'Leaderboard', icon: 'chart', url: href.rankings() },
  ];
  function showRoomChooser() {
    setPlayMode('friends');
    navigate(href.browse('library', playQuery));
  }

  return <div className="workspace home-page--landing">
    <AppBar />
    <nav className="workspace-nav" aria-label="Workspace">
      {destinations.map(item => <a key={item.value} href={item.url}
        aria-current={section === item.value ? 'page' : undefined} onClick={() => {
          if (item.value === 'library') setPlayMode('solo');
        }}><Icon name={item.icon} size={19} />{item.label}</a>)}
    </nav>
    <main className="workspace-pane" id="main-content" tabIndex={-1}>
      <div className={`workspace-content${dashboard ? telegram ? ' workspace-content--telegram' : ' workspace-content--dashboard' : results && !rankings ? ' workspace-content--history' : ''}`}>
        {rankings ? <Leaderboard periodToggle subjectFilter /> : results
          ? <Suspense fallback={<div className="skeleton" aria-label="Opening history" />}><History /></Suspense>
          : section === 'library' ? <div className="home-bento library-view">
            <QuizChooser query={playQuery} mode={playMode} />
            <SchoolResources />
          </div> : <>
            {landing && (telegram ? <section className="card" aria-labelledby="telegram-practice">
              <h1 id="telegram-practice" className="card__title">General Studies practice</h1>
              <p className="small">10 questions · 12 minutes</p>
              <div className="inline">
                <button className="btn btn--primary btn--lg" disabled={actions.busy !== null}
                  onClick={() => void actions.startSolo('', 10)}>{actions.busy === 'solo' ? 'Starting…' : 'Start quiz'}</button>
                <a className="btn btn--secondary" href={href.browse('library')}>Choose a topic</a>
              </div>
              {actions.error && <Alert onClose={actions.clearError}>{actions.error}</Alert>}
            </section> : <LandingHero onPlay={quiz => { actions.clearError(); setQuickPlay(quiz); }}
              onTimed={() => { actions.clearError(); setQuickPlay('timed'); }} />)}
            <div className={landing ? 'home-bento dashboard-bento' : 'home-bento live-view'}>
              <RoomsHub key={section} onCreate={showRoomChooser} />
              {landing && <Leaderboard periodToggle />}
            </div>
          </>}
        {dashboard && quickPlay === 'timed' && <QuizDialog title="Timed practice" busy={actions.busy !== null}
          onClose={() => setQuickPlay(undefined)}><SoloSetup actions={actions} /></QuizDialog>}
        {dashboard && quickPlay && quickPlay !== 'timed' && <QuizPlayDialog actions={actions} target={{ quiz: quickPlay }}
          onClose={() => setQuickPlay(undefined)} />}
        <footer className="privacy-footer"><a href="/privacy.html">Privacy and contact</a></footer>
      </div>
    </main>
  </div>;
}

function SchoolResources() {
  return <aside className="card home-tile school-resources panel-scroll" aria-labelledby="school-resources-title">
    <div>
      <h2 className="home-tile-title" id="school-resources-title">NCERT textbooks</h2>
      <p className="small">Classes 6–12</p>
    </div>
    <div className="school-books">
      <a href="https://epathshala.ncert.gov.in/process.php?id=&amp;ln=en&amp;type=eTextbooks" target="_blank" rel="noopener noreferrer">
        Read online on ePathshala <Icon name="arrowRight" />
      </a>
      <a href="https://www.ncert.nic.in/textbook.php" target="_blank" rel="noopener noreferrer">
        Download PDFs from NCERT <Icon name="arrowRight" />
      </a>
    </div>
  </aside>;
}

const pageSize = 10;

const filters = [
  ['subjectId', 'subject', 'Subject', 'All subjects'],
  ['classLevel', 'class', 'Class', 'All classes'],
  ['topicId', 'topic', 'Topic', 'All topics'],
  ['sourceId', 'book', 'Source', 'All sources'],
  ['chapterId', 'chapter', 'Chapter', 'All chapters'],
] as const;

function QuizChooser({ query, mode }: { query: URLSearchParams; mode: 'solo' | 'friends' }) {
  const currentSearch = query.get('q') ?? '';
  const [draft, setDraft] = useState(currentSearch);
  const initialQuery = query.toString();
  useEffect(() => setDraft(currentSearch), [currentSearch]);

  const runSearch = useCallback((text: string, replace: boolean) => {
    const next = new URLSearchParams(initialQuery);
    if (text) next.set('q', text);
    else next.delete('q');
    const url = href.browse('library', next);
    if (replace) {
      window.history.replaceState(null, '', url);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else navigate(url);
  }, [initialQuery]);
  useEffect(() => {
    if (telegram || draft.trim() === currentSearch) return;
    const timeout = window.setTimeout(() => runSearch(draft.trim(), true), 450);
    return () => window.clearTimeout(timeout);
  }, [draft, currentSearch, runSearch]);

  return <section className="card quiz-browser home-tile" aria-labelledby="quiz-list-heading">
    <h1 className="home-tile-title" id="quiz-list-heading">Quiz library</h1>
    <form className="library-intent-search" role="search" onSubmit={event => { event.preventDefault(); runSearch(draft.trim(), false); }}>
      <label className="sr-only" htmlFor="library-search">Search quizzes</label>
      <div className="quiz-search-controls">
        <input id="library-search" className="input" type="search" maxLength={100} value={draft}
          onChange={event => setDraft(event.target.value)}
          placeholder='Search history, geography, maths…' />
        <button className="btn btn--secondary" aria-label="Search quizzes"><Icon name="search" size={18} /></button>
      </div>
    </form>
    <QuizResults key={initialQuery} query={query} mode={mode} />
  </section>;
}

function QuizResults({ query, mode }: { query: URLSearchParams; mode: 'solo' | 'friends' }) {
  const actions = useRoomActions();
  const [target, setTarget] = useState<QuizTarget>();
  const scope = useRef<LibraryScope>(Object.fromEntries([
    ...filters.map(([key, param]) => [key, query.get(param)]),
    ['search', query.get('q')],
  ].filter(([, value]) => value)));
  const load = useCallback(async () => {
    const data: LibraryPage = await api.libraryTopics(scope.current);
    return { items: [data], next: null };
  }, []);
  const feed = useInfiniteList(load);
  const catalog = feed.items?.[0];
  const available = catalog?.available ?? 0;
  const topics = catalog?.topics ?? [];
  const filtered = query.size > 0;

  function changeFilter(key: LibraryDimension, param: string, value: string) {
    const next = new URLSearchParams(query);
    if (value) next.set(param, value);
    else {
      next.delete(param);
      if (!scope.current[key] && catalog?.applied?.[key]) {
        next.delete('q');
        for (const [otherKey, otherParam] of filters) {
          const inferred = catalog.applied[otherKey];
          if (otherKey !== key && inferred && !next.has(otherParam)) next.set(otherParam, inferred);
        }
      }
    }
    if (key === 'subjectId' || key === 'classLevel') {
      next.delete('topic'); next.delete('book'); next.delete('chapter');
    }
    if (key === 'topicId' || key === 'sourceId') next.delete('chapter');
    navigate(href.browse('library', next));
  }

  function setup(scope: LibraryScope, available: number, title: string, description = '') {
    actions.clearError();
    setTarget({ scope, available, title, description });
  }

  return <>
      <div className="library-facets" aria-label="Quiz filters">
        {filters.map(([key, param, label, all]) => {
          const value = catalog?.applied?.[key] ?? scope.current[key] ?? '';
          const options = catalog?.facets?.[key] ?? [];
          const current = value && !options.some(option => option.value === value) ? [{ value, label: key === 'classLevel' ? `Class ${value}` : value }] : [];
          return <div className="field" key={key}>
            <label htmlFor={`library-${param}`}>{label}</label>
            <Dropdown id={`library-${param}`} label={label} value={value}
              options={[{ value: '', label: all }, ...current, ...options]}
              disabled={!value && !options.length} onChange={next => changeFilter(key, param, next)} />
          </div>;
        })}
      </div>
    <div className="spread home-feed-summary">
      <div className="inline">
        <p className="small" aria-live="polite">{catalog ? `${topics.length} ${topics.length === 1 ? 'topic' : 'topics'}` : ''}</p>
        {filtered && <a href={href.browse('library')}>Clear filters</a>}
      </div>
      {available > 0 && <button type="button" className="btn btn--accent" aria-haspopup="dialog"
        onClick={() => setup(scope.current, available, 'Build a quiz')}>
        Build a quiz <Icon name="arrowRight" />
      </button>}
    </div>
    <div className="feed-window panel-scroll quiz-feed" tabIndex={0} aria-label="Quiz topics" role="region"
      ref={feed.viewport} aria-busy={feed.pending}>
      {topics.length > 0 && <ul className="library-list">
        {topics.map(topic => <li key={topic.topicId}>
          <button type="button" className="library-quiz quiz-disclosure" aria-haspopup="dialog"
            onClick={() => setup({ ...scope.current, topicId: topic.topicId }, topic.available, topic.title, topic.subject)}>
            <span className="library-quiz__icon" data-subject={topic.subjectId} aria-hidden="true"><SubjectIcon {...topic} /></span>
            <span className="library-quiz__text"><strong>{topic.title}</strong>
              {!catalog?.applied?.subjectId && <span className="small">{topic.subject}</span>}</span>
            <Icon name="arrowRight" size={18} />
          </button>
        </li>)}
      </ul>}
      {feed.error ? <FeedError error={feed.error} retry={feed.retry} /> : catalog && !available
        ? <p className="empty">No questions match these filters.</p> : null}
      <FeedEnd feed={feed} />
    </div>
    {target && <QuizPlayDialog actions={actions} target={target} initialMode={mode} onClose={() => setTarget(undefined)} />}
  </>;
}

function FeedError({ error, retry }: { error: string; retry: () => void }) {
  return <div className="library-error feed-error"><Alert>{error}</Alert>
    <button className="btn btn--secondary" onClick={retry}>Try again</button>
  </div>;
}

export function RoomsHub({ onCreate, quizId }: { onCreate: () => void; quizId?: string }) {
  const actions = useRoomActions();
  const [preview, setPreview] = useState<PublicRoom | 'code'>();
  const load = useCallback(async (offset: number) => {
    const rows = await (await rooms()).publicRooms({ quizId, feed: 'home', limit: pageSize + 1, offset });
    return { items: rows.slice(0, pageSize), next: rows.length > pageSize ? offset + pageSize : null };
  }, [quizId]);
  const feed = useInfiniteList(load);
  const [time, setTime] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setTime(Date.now());
      if (document.visibilityState === 'visible') feed.refreshFirst();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [feed.refreshFirst]);

  const active = feed.items && [...new Map(feed.items.map(room => [room.code, room])).values()]
    .filter(room => room.closesAt > time && !actions.unavailable.includes(room.code));

  return <section className="card rooms-browser home-tile" aria-label={quizId ? 'Rooms for this quiz' : 'Live rooms'}>
    <div className="spread">
      <h2 className="home-tile-title">{quizId ? 'Rooms for this quiz' : 'Live rooms'}</h2>
      <div className="inline">
        {!quizId && <button type="button" className="btn btn--secondary" onClick={() => { actions.clearError(); setPreview('code'); }}>
          Join by code
        </button>}
        <button type="button" className="btn btn--accent" onClick={onCreate}><Icon name="plus" />Create room</button>
      </div>
    </div>
    <div className="feed-window panel-scroll room-feed" tabIndex={0} role="region" aria-label="Active rooms"
      ref={feed.viewport} aria-busy={feed.pending}>
      {feed.items && active && (active.length || (!feed.pending && !feed.error)) && <OpenRoomList list={active} error={null} showQuiz={!quizId}
        busy={actions.busy} preview onJoin={code => { actions.clearError(); setPreview(active.find(room => room.code === code)); }}
        empty="No rooms available to join right now." />}
      {feed.error && <FeedError error={feed.error} retry={feed.retry} />}
      <FeedEnd feed={feed} />
    </div>
    {preview === 'code' ? <QuizDialog title="Join with a code" busy={actions.busy !== null} onClose={() => setPreview(undefined)}>
      <JoinCard busy={actions.busy} onJoin={code => actions.join(code, true)} error={actions.error} />
    </QuizDialog> : preview && <QuizDialog title={preview.quiz.title} subtitle={`Hosted by ${preview.creatorName} · Room ${preview.code}`}
      busy={actions.busy !== null} onClose={() => setPreview(undefined)}>
      <div className="room-preview">
        <p>{preview.quiz.subject} · {preview.quiz.questionCount} questions · {preview.playerCount} {preview.playerCount === 1 ? 'player' : 'players'}</p>
        {actions.error && <Alert>{actions.error}</Alert>}
        <button type="button" className="btn btn--primary" disabled={actions.busy !== null || actions.unavailable.includes(preview.code)}
          onClick={() => actions.join(preview.code, true)}>
          {actions.busy ? 'Joining…' : 'Join and start quiz'} <Icon name="arrowRight" />
        </button>
      </div>
    </QuizDialog>}
  </section>;
}

function JoinCard({ busy, onJoin, error }: { busy: string | null; onJoin: (code: string) => void; error: string | null }) {
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!ROOM_CODE.test(clean)) {
      setInvalid(true);
      input.current?.focus();
      return;
    }
    setInvalid(false);
    onJoin(clean);
  }

  return <form className="room-preview" onSubmit={submit} noValidate>
    <label className="field">Room code
      <input ref={input} className="input input--code" value={code} autoComplete="off" autoCapitalize="characters"
        spellCheck={false} placeholder="e.g. K7QM4P" aria-invalid={invalid || undefined}
        aria-describedby={invalid ? 'join-code-error' : undefined}
        onChange={event => { setCode(event.target.value.replace(/\s/g, '').slice(0, 6)); setInvalid(false); }} />
    </label>
    {invalid && <div id="join-code-error"><Alert>Enter a six-character room code. Codes exclude I, O, 0 and 1.</Alert></div>}
    {error && <Alert>{error}</Alert>}
    <button className="btn btn--primary" disabled={busy !== null}>
      {busy ? 'Opening…' : <>Join room <Icon name="arrowRight" /></>}
    </button>
  </form>;
}
