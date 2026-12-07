type Entry<T> = { data: T; expires: number };

const prefix = 'quizbattel:public:v1:';
const maxEntries = 80;
const pending = new Map<string, Promise<unknown>>();

export function readPublicCache<T>(key: string): T | undefined {
  try {
    const item = window.localStorage.getItem(prefix + key);
    if (!item) return;
    const entry = JSON.parse(item) as Entry<T>;
    if (entry.expires > Date.now()) return entry.data;
    window.localStorage.removeItem(prefix + key);
  } catch {
    // Storage may be unavailable in private or embedded browsers.
  }
}

function writePublicCache<T>(key: string, entry: Entry<T>) {
  try {
    const storage = window.localStorage;
    const keys = Object.keys(storage).filter(item => item.startsWith(prefix));
    storage.removeItem(prefix + key);
    for (const item of keys) {
      const saved = JSON.parse(storage.getItem(item) ?? '{}') as Partial<Entry<unknown>>;
      if (!saved.expires || saved.expires <= Date.now()) storage.removeItem(item);
    }
    const remaining = Object.keys(storage).filter(item => item.startsWith(prefix) && item !== prefix + key);
    for (const item of remaining.slice(0, Math.max(0, remaining.length - maxEntries + 1))) storage.removeItem(item);
    storage.setItem(prefix + key, JSON.stringify(entry));
  } catch {
    // The request still succeeds if storage is blocked or full.
  }
}

export function cachedPublic<T>(key: string, load: () => Promise<T>, expires: (data: T) => number): Promise<T> {
  const saved = readPublicCache<T>(key);
  if (saved !== undefined) return Promise.resolve(saved);
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  const request = load().then(data => {
    writePublicCache(key, { data, expires: expires(data) });
    return data;
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
