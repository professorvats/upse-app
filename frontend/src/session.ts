import type { Joined } from './rooms';
import type { ProfileSession } from './api';

// Guest tokens live in sessionStorage: one tab is one player, so two tabs
// (or two browser profiles) can play against each other.

const namespace = import.meta.env.MODE === 'telegram'
  ? `quizbattel:telegram:${window.Telegram?.WebApp?.initDataUnsafe?.user?.id ?? 'guest'}`
  : 'upsc-prep';
const key = (code: string) => `${namespace}:room:${code.toUpperCase()}`;
const NAME_KEY = 'upsc-prep:name';

export function saveToken(code: string, token: string) {
  try { sessionStorage.setItem(key(code), token); } catch { /* storage unavailable */ }
}

export function loadToken(code: string): string | null {
  try { return sessionStorage.getItem(key(code)); } catch { return null; }
}

export function clearToken(code: string) {
  try { sessionStorage.removeItem(key(code)); } catch { /* storage unavailable */ }
}

export function saveName(name: string) {
  try { localStorage.setItem(NAME_KEY, name); } catch { /* storage unavailable */ }
}

export function loadName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; }
}

const PROFILE_KEY = `${namespace}:profile`;

export function saveProfile(profile: ProfileSession) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch { /* storage unavailable */ }
}

export function loadProfile(): ProfileSession | null {
  try {
    const value = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null') as ProfileSession | null;
    return typeof value?.token === 'string' && typeof value?.profile?.id === 'string' &&
      typeof value.profile.name === 'string' ? value : null;
  } catch {
    return null;
  }
}

const ACTIVE_ROOM_KEY = `${namespace}:active-room`;

export function activeRoomCode(): string | null {
  try { return sessionStorage.getItem(ACTIVE_ROOM_KEY); } catch { return null; }
}

export function rememberRoom(code: string, active: boolean) {
  try {
    if (active) sessionStorage.setItem(ACTIVE_ROOM_KEY, code);
    else if (activeRoomCode() === code) sessionStorage.removeItem(ACTIVE_ROOM_KEY);
  } catch { /* The room link also works without session storage. */ }
}


// The admission response already contains the first question. Use it while room polling starts.
let latestAdmission: (Joined & { receivedAt: number }) | undefined;

export function saveAdmission(joined: Joined) {
  latestAdmission = { ...joined, receivedAt: performance.now() };
  saveToken(joined.room.code, joined.token);
}

export function recentAdmission(code: string, token: string) {
  if (latestAdmission?.room.code === code && latestAdmission.token === token &&
    performance.now() - latestAdmission.receivedAt < 3000) return latestAdmission;
}
