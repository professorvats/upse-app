import { useEffect, useState } from 'react';

export type QuizTab = 'home' | 'global' | 'mine' | 'library';

export type Route =
  | { name: 'home'; tab: QuizTab }
  | { name: 'solo' }
  | { name: 'admin' }
  | { name: 'history' }
  | { name: 'quiz'; quizId: string }
  | { name: 'room'; code: string }
  | { name: 'missing' };

function readPath(hash: string) {
  return hash.replace(/^#/, '').split('?')[0] || '/';
}

function parse(hash: string): Route {
  const parts = readPath(hash).split('/').filter(Boolean);
  if (parts.length === 2) {
    if (parts[0] === 'room') return { name: 'room', code: parts[1].toUpperCase() };
    if (parts[0] === 'quiz' || parts[0] === 'play') {
      try {
        return { name: 'quiz', quizId: decodeURIComponent(parts[1]) };
      } catch {
        return { name: 'missing' };
      }
    }
  }
  if (parts.length === 1) {
    if (parts[0] === 'results') return { name: 'history' };
    if (parts[0] === 'solo-quiz') return { name: 'solo' };
    if (parts[0] === 'quizzes') return { name: 'home', tab: 'library' };
    if (parts[0] === 'rooms') return { name: 'home', tab: 'global' };
    if (parts[0] === 'my-rooms') return { name: 'home', tab: 'mine' };
    if (parts[0] === 'create-room') return { name: 'home', tab: 'home' };
  }
  return parts.length ? { name: 'missing' } : { name: 'home', tab: 'home' };
}

export function useRoute() {
  const [location, setLocation] = useState(() => ({ hash: window.location.hash }));
  useEffect(() => {
    // Joining an invitation can change the screen without changing its URL.
    const onChange = () => setLocation({ hash: window.location.hash });
    window.addEventListener('hashchange', onChange);
    onChange();
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const hash = location.hash;
  const admin = import.meta.env.MODE !== 'telegram' && /^\/admin\/?$/.test(window.location.pathname);
  return { route: admin ? { name: 'admin' } as const : parse(hash), path: admin ? '/admin' : readPath(hash), query: new URLSearchParams(hash.split('?')[1]) };
}

export const href = {
  home: () => '#/',
  browse: (tab: QuizTab, query?: URLSearchParams) => {
    const path = { home: '#/', library: '#/quizzes', mine: '#/my-rooms', global: '#/rooms' }[tab];
    return query?.size ? `${path}?${query}` : path;
  },
  rankings: () => '#/results?view=rankings',
  history: () => '#/results',
  soloQuiz: () => '#/solo-quiz',
  quiz: (quizId: string) => `#/quiz/${encodeURIComponent(quizId)}`,
  room: (code: string) => `#/room/${code}`,
};

export function navigate(to: string) {
  if (window.location.hash === to) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else window.location.hash = to;
}

export function inviteLink(code: string) {
  if (import.meta.env.MODE === 'telegram') {
    const username = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'QuizBattleStudyBot';
    return `https://t.me/${username}?startapp=room_${encodeURIComponent(code)}`;
  }
  return `${window.location.origin}${window.location.pathname}${href.room(code)}`;
}
