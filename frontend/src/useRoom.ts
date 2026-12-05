import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, rooms, type Room, type RoomsClient, type Visibility } from './rooms';
import { clearToken } from './session';

const POLL_MS = 2000;

/** Keeps a room fresh (polling every 2 s) and exposes the player's actions. */
export function useRoom(code: string, token: string) {
  const [room, setRoom] = useState<Room | null>(null);
  const [offline, setOffline] = useState(false);
  const [lost, setLost] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const offset = useRef(0); // server time − local time, so countdowns follow the server's clock
  const revision = useRef(0); // ignores a poll that started before an action landed

  const actionPending = useRef(false);
  const transitioning = useRef(false);
  const feedbackTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);

  const accept = useCallback((next: Room) => {
    offset.current = next.serverTime - Date.now();
    setRoom(next);
    setOffline(false);
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const tick = async () => {
      if (actionPending.current || transitioning.current) {
        timer = window.setTimeout(tick, POLL_MS);
        return;
      }
      const before = revision.current;
      try {
        const client = await rooms();
        const next = await client.get(code, token);
        if (stopped) return;
        if (before === revision.current && !transitioning.current) accept(next);
        // Once the room has closed and nobody is still playing, nothing else can change.
        if (next.status === 'closed' && next.you.attempt !== 'playing' && (next.standings?.playing.length ?? 0) === 0) return;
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
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [code, token, accept]);

  const run = useCallback(async (action: (c: RoomsClient) => Promise<Room>) => {
    if (actionPending.current || transitioning.current) return;
    actionPending.current = true;
    revision.current += 1;
    setBusy(true);
    setActionError(null);
    try {
      const next = await action(await rooms());
      const feedback = next.feedback;
      if (!feedback) {
        accept(next);
        return;
      }
      transitioning.current = true;
      const receivedAt = Date.now();
      offset.current = next.serverTime - receivedAt;
      setRoom(previous => previous?.question?.id === feedback.questionId ? {
        ...previous,
        feedback,
        you: { ...previous.you, selectedOptionId: feedback.selectedOptionId },
        reveal: { correctOptionId: feedback.correctOptionId, explanation: feedback.explanation },
      } : previous);
      feedbackTimer.current = window.setTimeout(() => {
        revision.current += 1;
        transitioning.current = false;
        setRoom({ ...next, feedback: undefined });
      }, feedback.durationMs);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      actionPending.current = false;
      revision.current += 1;
      setBusy(false);
    }
  }, [accept]);

  const advance = useCallback((questionId: string) => run(c => c.advance(code, token, questionId)), [run, code, token]);
  return {
    room, offline, lost, busy, actionError,
    clearActionError: () => setActionError(null),
    serverNow: () => Date.now() + offset.current,
    refresh: () => run(c => c.get(code, token)),
    start: () => run(c => c.start(code, token)),
    answer: (questionId: string, optionId: string) => run(c => c.answer(code, token, questionId, optionId)),
    advance,
    setVisibility: (v: Visibility) => run(c => c.setVisibility(code, token, v)),
    close: () => run(c => c.close(code, token)),
  };
}

export type RoomGame = ReturnType<typeof useRoom>;

/** Re-renders every `ms` milliseconds while `active` is true. */
export function useTicker(active: boolean, ms = 250) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setTick(t => t + 1), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
}

/** "Closes in 23 h", "Closes in 45 min", "Closed". */
export function closesIn(closesAt: number, now = Date.now()) {
  const ms = closesAt - now;
  if (ms <= 0) return 'Closed';
  const min = Math.round(ms / 60000);
  if (min < 60) return `Closes in ${Math.max(min, 1)} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `Closes in ${h} h`;
  return `Closes in ${Math.round(h / 24)} days`;
}
