// Share in-flight reads and keep a bounded number of recent results.
export function readCache({ now, ttl, max }) {
  const entries = new Map();
  return (key, read) => {
    const cached = entries.get(key);
    if (cached && cached.expires > now()) return cached.value;

    entries.delete(key);
    if (entries.size >= max) entries.delete(entries.keys().next().value);

    const entry = { expires: Infinity };
    entry.value = Promise.resolve().then(read).then(result => {
      entry.expires = now() + ttl;
      return result;
    }, error => {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    });
    entries.set(key, entry);
    return entry.value;
  };
}
