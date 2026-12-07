import { useEffect, useState } from 'react';

export function useInfiniteList<T>(load: (offset: number) => Promise<{ items: T[]; next: number | null }>) {
  const [request, setRequest] = useState({ offset: 0 });
  const [result, setResult] = useState<{
    request: typeof request; items: T[]; next: number | null; error?: string;
  }>();

  useEffect(() => {
    let active = true;
    load(request.offset).then(({ items, next }) => {
      if (active) setResult(previous => ({ request, items: request.offset ? [...(previous?.items ?? []), ...items] : items, next }));
    }).catch((error: Error) => {
      if (active) setResult(previous => ({
        request, items: previous?.items ?? [], next: previous?.next ?? null, error: error.message,
      }));
    });
    return () => { active = false; };
  }, [load, request]);

  const pending = result?.request !== request;
  return {
    items: result?.items,
    pending,
    error: pending ? undefined : result.error,
    more: result?.next != null,
    next: () => {
      if (!pending && result.next !== null) setRequest({ offset: result.next });
    },
    refreshFirst: () => { if (!pending && request.offset === 0) setRequest({ offset: 0 }); },
    retry: () => { if (!pending) setRequest({ offset: request.offset }); },
  };
}

export function MoreResults({ label, pending, more, onMore }: {
  label: string; pending: boolean; more: boolean; onMore: () => void;
}) {
  if (!more) return null;
  return <div className="feed-more">
    <button type="button" className="btn btn--secondary" aria-disabled={pending}
      onClick={() => { if (!pending) onMore(); }}> {pending ? 'Loading…' : `Load more ${label}`}</button>
  </div>;
}
