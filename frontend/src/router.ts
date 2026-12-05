import { useEffect, useState } from 'react';

export type QuizTab = 'global' | 'mine' | 'library';

export type Route =
  | { name: 'home'; tab: QuizTab }
  | { name: 'solo' }
  | { name: 'history' }
  | { name: 'quiz'; quizId: string }
  | { name: 'room'; code: string };

function parse(hash: string): Route {
  const parts = hash.replace(/^#/, '').split('?')[0].split('/').filter(Boolean);
  if (parts[0] === 'results') return { name: 'history' };
  if (parts[0] === 'solo-quiz') return { name: 'solo' };
  if ((parts[0] === 'quiz' || parts[0] === 'play') && parts[1]) return { name: 'quiz', quizId: decodeURIComponent(parts[1]) };
  if (parts[0] === 'room' && parts[1]) return { name: 'room', code: parts[1].toUpperCase() };
  return { name: 'home', tab: parts[0] === 'quizzes' ? 'library' : parts[0] === 'my-rooms' ? 'mine' : 'global' };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      if (window.location.hash === '#/create-room') window.history.replaceState(null, '', '#/');
      setRoute(parse(window.location.hash));
      window.scrollTo(0, 0);
    };
    if (window.location.hash === '#/create-room') onChange();
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export const href = {
  home: () => '#/',
  browse: (tab: QuizTab) => tab === 'library' ? '#/quizzes' : tab === 'mine' ? '#/my-rooms' : '#/',
  history: () => '#/results',
  soloQuiz: () => '#/solo-quiz',
  quiz: (quizId: string) => `#/quiz/${encodeURIComponent(quizId)}`,
  room: (code: string) => `#/room/${code}`,
};

export function navigate(to: string) {
  // Navigating to the current hash fires no hashchange, so announce it ourselves to re-render.
  if (window.location.hash === to) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else window.location.hash = to;
}

export function inviteLink(code: string) {
  return `${window.location.origin}${window.location.pathname}${href.room(code)}`;
}
