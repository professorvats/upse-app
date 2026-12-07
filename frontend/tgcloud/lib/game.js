import { catalog, requireValue } from './catalog.js';
import { accessRoom, createRoom } from './room.js';
import { history, leaderboard, listRooms, presence } from './feeds.js';

function displayName(value) {
  requireValue(
    typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 32,
    400,
    'Choose a name of up to 32 characters.',
  );
  return value.trim();
}

export async function game(db, input, user, clock = Date.now) {
  requireValue(Number.isSafeInteger(user?.id) && user.id > 0, 401, 'Open Quiz Battle inside Telegram.');
  const { path, method = 'GET', query = {}, body = {} } = input ?? {};
  requireValue(typeof path === 'string' && query && body, 400, 'Invalid request.');
  const result = catalog(path, query, body, method);
  if (result) return result;
  const telegram = { ':tg': String(user.id) };
  if (path === '/leaderboard' && method === 'GET') return leaderboard(db, query, clock());
  const signingIn = path === '/session' && method === 'POST';
  if (signingIn || (path === '/profiles' && method === 'POST')) {
    const telegramName = (user.first_name?.trim() || user.username || 'Quiz player').slice(0, 32);
    await db.run(
      'INSERT INTO quiz_profiles(id,telegram,name) VALUES(lower(hex(randomblob(16))),:tg,:name) ON CONFLICT(telegram) DO NOTHING',
      { ...telegram, ':name': signingIn ? telegramName : displayName(body.name) },
    );
  }
  const profile = await db.get('SELECT id,name FROM quiz_profiles WHERE telegram=:tg', telegram);
  if (path === '/rooms/public' && method === 'GET')
    return listRooms(db, profile?.id ?? '', query, clock(), false);
  if (path === '/profiles/me' && method === 'GET') return profile ? { profile, token: profile.id } : null;
  requireValue(profile, 401, 'Choose a display name to start playing.');
  if (signingIn || (path === '/profiles' && method === 'POST')) return { profile, token: profile.id };
  if (path === '/profiles/me' && method === 'PATCH') {
    const name = displayName(body.name);
    await db.run('UPDATE quiz_profiles SET name=:name WHERE telegram=:tg', { ...telegram, ':name': name });
    return { profile: { ...profile, name } };
  }
  if (path === '/profiles/history' && method === 'GET') return history(db, profile.id, query);
  if (path === '/profiles/rooms' && method === 'GET') return listRooms(db, profile.id, query, clock(), true);
  if (path === '/global/presence' && method === 'POST')
    return presence(db, profile.id, body.available === true, clock());
  if ((path === '/rooms' || path === '/practice' || path === '/library/curated') && method === 'POST')
    return createRoom(db, profile, body, path === '/practice', clock(), path === '/library/curated');
  const match =
    /^\/rooms\/([A-HJ-NP-Z2-9]{6})(?:\/(join|start|answers|advance|close|invites|global-players))?$/.exec(
      path,
    );
  requireValue(match, 404, 'Route not found.');
  const [, code, action] = match;
  if (action)
    requireValue(method === (action === 'global-players' ? 'GET' : 'POST'), 405, 'Unsupported method.');
  else requireValue(['GET', 'PATCH'].includes(method), 405, 'Unsupported method.');
  return accessRoom(db, profile, code, action ?? (method === 'GET' ? 'read' : 'settings'), body, clock);
}
