import { useEffect, useState } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'setup'; quizId: string; mode: 'solo' | 'multiplayer' }
  | { name: 'room'; code: string };

function parse(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'play' && parts[1]) {
    const mode = new URLSearchParams(query).get('mode') === 'solo' ? 'solo' : 'multiplayer';
    return { name: 'setup', quizId: decodeURIComponent(parts[1]), mode };
  }
  if (parts[0] === 'room' && parts[1]) return { name: 'room', code: parts[1].toUpperCase() };
  return { name: 'home' };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parse(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export const href = {
  home: () => '#/',
  setup: (quizId: string, mode: 'solo' | 'multiplayer') => `#/play/${encodeURIComponent(quizId)}?mode=${mode}`,
  room: (code: string) => `#/room/${code}`,
};

export function navigate(to: string) {
  window.location.hash = to;
}
