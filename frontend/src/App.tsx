import { appName } from './brand';
import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, type MutableRefObject, type ReactNode } from 'react';
import { InviteInbox } from './components/GlobalInvites';
import { AppBar } from './components/ui';
import { href, useRoute } from './router';
import { ProfileProvider } from './profile';
import { Home } from './screens/Home';

const Admin = lazy(() => import('./screens/Admin').then(module => ({ default: module.Admin })));
const SoloQuiz = lazy(() => import('./screens/SoloQuiz').then(module => ({ default: module.SoloQuiz })));
const QuizPage = lazy(() => import('./screens/QuizPage').then(module => ({ default: module.QuizPage })));
const RoomRoute = lazy(() => import('./screens/Room').then(module => ({ default: module.RoomRoute })));

class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <div className="container">
        <AppBar />
        <main id="main-content" tabIndex={-1} className="card center-card">
          <h1 className="hero__title">This screen couldn’t load</h1>
          <div className="inline">
            <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>Reload page</button>
            <a className="btn btn--secondary" href={href.home()}>Back to home</a>
          </div>
        </main>
      </div>
    ) : this.props.children;
  }
}

function RouteFocus({ path, previous }: { path: string; previous: MutableRefObject<string> }) {
  useLayoutEffect(() => {
    if (previous.current === path) return;
    previous.current = path;
    window.scrollTo(0, 0);
    const main = document.getElementById('main-content');
    main?.scrollTo(0, 0);
    main?.focus({ preventScroll: true });
  }, [path, previous]);
  return null;
}

export function App() {
  const { route, path, query } = useRoute();
  const previousPath = useRef(path);
  const title = route.name === 'home'
    ? { home: '', global: 'Live rooms', mine: 'My rooms', library: 'Quiz library' }[route.tab]
    : route.name === 'history' && query.get('view') === 'rankings' ? 'Leaderboard'
    : { admin: 'Question bank coverage', solo: 'Solo quiz', history: 'Quiz history', quiz: 'Quiz details', room: 'Quiz room', missing: 'Page not found' }[route.name];
  useEffect(() => {
    document.title = title ? `${title} · ${appName}` : appName;
  }, [title]);
  return (
    <ProfileProvider>
      {route.name !== 'admin' && <InviteInbox currentRoom={route.name === 'room' ? route.code : undefined} showPractice={import.meta.env.MODE !== 'telegram' && route.name !== 'room' && route.name !== 'missing'} />}
      <ScreenBoundary key={route.name}>
        <Suspense fallback={<div className="container"><p role="status">Loading…</p></div>}>
          {route.name === 'admin' ? <Admin />
            : route.name === 'quiz' ? <QuizPage key={route.quizId} quizId={route.quizId} />
            : route.name === 'room' ? <RoomRoute key={route.code} code={route.code} />
            : route.name === 'solo' ? <SoloQuiz />
            : route.name === 'history' ? <Home tab="results" query={query} />
            : route.name === 'home' ? <Home tab={route.tab} query={query} />
            : <div className="container">
                <AppBar />
                <main id="main-content" tabIndex={-1} className="card center-card">
                  <h1 className="hero__title">Page not found</h1>
                  <p className="sub">Check the link or browse the quiz library.</p>
                  <div><a className="btn btn--primary" href={href.browse('library')}>Browse quizzes</a></div>
                </main>
              </div>}
          <RouteFocus path={path} previous={previousPath} />
        </Suspense>
      </ScreenBoundary>
    </ProfileProvider>
  );
}
