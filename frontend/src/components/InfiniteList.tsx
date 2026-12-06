import { useEffect, useRef, useState } from 'react';

export function useInfiniteList<T>(load: (offset: number) => Promise<{ items: T[]; next: number | null }>) {
  const [request, setRequest] = useState({ offset: 0 });
  const [result, setResult] = useState<{
    request: typeof request; items: T[]; next: number | null; error?: string;
  }>();

  useEffect(() => {
    let active = true;
    load(request.offset).then(({ items, next }) => {
      if (active) setResult(previous => ({ request, items: [...(previous?.items ?? []), ...items], next }));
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
    retry: () => { if (!pending) setRequest({ offset: request.offset }); },
  };
}

export function MoreResults({ label, pending, more, onMore }: {
  label: string; pending: boolean; more: boolean; onMore: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const load = useRef(onMore);
  useEffect(() => { load.current = onMore; }, [onMore]);
  useEffect(() => {
    const target = button.current;
    if (!target || pending || !more || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) load.current();
    }, { rootMargin: '24px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [pending, more]);

  if (!more) return null;
  return <div className="feed-more">
    <button ref={button} type="button" className="btn btn--secondary" aria-disabled={pending}
      onClick={() => { if (!pending) onMore(); }}> {pending ? 'Loading…' : `Load more ${label}`}</button>
  </div>;
}
