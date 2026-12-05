import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type Room } from './api';
import { clearToken } from './session';

const POLL_MS = 1000;

/** Polls room state about once a second until the game finishes. */
export function useRoom(code: string, token: string | null) {
  const [room, setRoom] = useState<Room | null>(null);
  const [offline, setOffline] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // serverTime − local time, so the countdown follows the server's clock.
  const offset = useRef(0);
  const actionRevision = useRef(0);

  const accept = useCallback((next: Room) => {
    offset.current = next.serverTime - Date.now();
    setRoom(next);
    setOffline(false);
  }, []);

  useEffect(() => {
    if (!token) return;
    let stopped = false;
    let timer: number | undefined;
    const tick = async () => {
      const beforeAction = actionRevision.current;
      try {
        const next = await api.room(code, token);
        if (stopped) return;
        if (beforeAction === actionRevision.current) {
          accept(next);
          if (next.status === 'finished') return;
        }
      } catch (error) {
        if (stopped) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 404)) {
          clearToken(code);
          setLost(error.message);
          return;
        }
        setOffline(true);
      }
      timer = window.setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [code, token, accept]);

  const run = useCallback(
    async (action: (token: string) => Promise<Room>) => {
      if (!token) return;
      actionRevision.current += 1;
      setBusy(true);
      setActionError(null);
      try {
        accept(await action(token));
      } catch (error) {
        setActionError(error instanceof Error ? error.message : 'Something went wrong.');
      } finally {
        actionRevision.current += 1;
        setBusy(false);
      }
    },
    [token, accept],
  );

  return {
    room,
    offline,
    lost,
    busy,
    actionError,
    clearActionError: () => setActionError(null),
    serverNow: () => Date.now() + offset.current,
    start: () => run(t => api.start(code, t)),
    answer: (questionId: string, optionId: string) => run(t => api.answer(code, t, questionId, optionId)),
    advance: (questionId: string) => run(t => api.advance(code, t, questionId)),
  };
}

/** Re-renders every `ms` milliseconds while `active` is true. */
export function useTicker(active: boolean, ms = 250) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setTick(t => t + 1), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
}
