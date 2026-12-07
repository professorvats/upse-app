import { useCallback, useEffect, useRef, useState } from 'react';

export function useInfiniteList<T>(load: (offset: number) => Promise<{ items: T[]; next: number | null }>) {
  const [request, setRequest] = useState({ offset: 0 });
  const [result, setResult] = useState<{
    request: typeof request; items: T[]; next: number | null; error?: string;
  }>();
  const viewport = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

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
  const next = pending || result?.error ? null : result?.next;
  useEffect(() => {
    const root = viewport.current;
    const target = sentinel.current;
    if (!root || !target || next == null) return;
    const observer = new IntersectionObserver(entries => {
      if (root.clientHeight > 0 && entries.some(entry => entry.isIntersecting)) {
        setRequest(current => current === request ? { offset: next } : current);
      }
    }, { root, rootMargin: '0px 0px 112px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [next, request, result]);

  const refreshFirst = useCallback(() => {
    if (!pending && request.offset === 0) setRequest(current => current === request ? { offset: 0 } : current);
  }, [pending, request]);

  return {
    items: result?.items,
    pending,
    error: pending ? undefined : result.error,
    viewport,
    sentinel,
    refreshFirst,
    retry: () => { if (!pending) setRequest({ offset: request.offset }); },
  };
}

export function FeedEnd({ feed }: { feed: Pick<ReturnType<typeof useInfiniteList>, 'sentinel' | 'pending'> }) {
  return <div className="feed-end" ref={feed.sentinel} aria-hidden="true">
    {feed.pending && <div className="skeleton feed-skeleton" />}
  </div>;
}
