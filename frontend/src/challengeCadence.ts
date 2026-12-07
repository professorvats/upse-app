import { useEffect, useRef, useState } from 'react';

const firstDelay = 30_000;
const minDelay = 120_000;
const maxDelay = 480_000;
const sessionKey = 'quizbattel:challenge-countdown-v1';

const opponents = [
  { id: 'demo-riya', name: 'Riya' },
  { id: 'demo-kabir', name: 'Kabir' },
  { id: 'demo-meera', name: 'Meera' },
  { id: 'demo-arjun', name: 'Arjun' },
  { id: 'demo-diya', name: 'Diya' },
  { id: 'demo-aman', name: 'Aman' },
];
type Opponent = typeof opponents[number];

function savedDelay() {
  try {
    const saved = sessionStorage.getItem(sessionKey);
    const value = saved === null ? firstDelay : Number(saved);
    if (Number.isFinite(value) && value >= 0 && value <= maxDelay) return value;
  } catch { /* A timer can still run without storage. */ }
  return firstDelay;
}

export function useChallengeCadence(eligible: boolean, clearOffer: boolean) {
  const timeLeft = useRef<number>();
  const lastOpponent = useRef<Opponent>();
  const [offer, setOffer] = useState<Opponent>();
  const dismiss = () => setOffer(undefined);

  useEffect(() => {
    if (clearOffer) setOffer(undefined);
  }, [clearOffer]);

  useEffect(() => {
    if (!eligible) return;
    timeLeft.current ??= savedDelay();
    let timeout: number | undefined;
    let startedAt: number | undefined;

    function save() {
      try { sessionStorage.setItem(sessionKey, String(timeLeft.current)); } catch { /* Keep the timer in memory. */ }
    }

    function pause() {
      window.clearTimeout(timeout);
      if (startedAt !== undefined) {
        timeLeft.current = Math.max(0, timeLeft.current! - (performance.now() - startedAt));
        startedAt = undefined;
        save();
      }
    }

    function resume() {
      if (document.visibilityState !== 'visible' || startedAt !== undefined) return;
      startedAt = performance.now();
      timeout = window.setTimeout(() => {
        startedAt = undefined;
        const choices = opponents.filter(opponent => opponent !== lastOpponent.current);
        const opponent = choices[Math.floor(Math.random() * choices.length)];
        lastOpponent.current = opponent;
        setOffer(opponent);
        timeLeft.current = minDelay + Math.floor(Math.random() * (maxDelay - minDelay + 1));
        save();
        resume();
      }, timeLeft.current);
    }

    function visibilityChanged() {
      if (document.visibilityState === 'visible') resume();
      else pause();
    }

    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', resume);
    resume();
    return () => {
      pause();
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', resume);
    };
  }, [eligible]);

  return { offer, dismiss };
}
