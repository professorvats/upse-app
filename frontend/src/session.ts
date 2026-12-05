// Guest tokens live in sessionStorage: one tab is one player, so two tabs
// (or two browser profiles) can play against each other.

const key = (code: string) => `upsc-prep:room:${code.toUpperCase()}`;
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
