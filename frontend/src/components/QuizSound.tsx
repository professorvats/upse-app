import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

const key = 'quizbattel:sound';
type Cue = 'select' | 'correct' | 'incorrect' | 'timeout' | 'challenge';

let preference = false;
const preferenceEvent = 'quizbattel:sound-change';

function soundEnabled() {
  try { return localStorage.getItem(key) === 'on'; } catch { return preference; }
}

function subscribe(listener: () => void) {
  window.addEventListener(preferenceEvent, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(preferenceEvent, listener);
    window.removeEventListener('storage', listener);
  };
}

export function useQuizSound(listenForChallenges = false) {
  const enabled = useSyncExternalStore(subscribe, soundEnabled);
  const context = useRef<AudioContext>();
  useEffect(() => () => { void context.current?.close().catch(() => {}); context.current = undefined; }, []);

  useEffect(() => {
    if (!listenForChallenges) return;
    function unlock() {
      try {
        const audio = context.current ??= new AudioContext();
        if (audio.state === 'suspended') void audio.resume().catch(() => {});
      } catch { /* The challenge card remains visible without audio. */ }
    }
    window.addEventListener('click', unlock, { capture: true, once: true });
    window.addEventListener('keydown', unlock, { capture: true, once: true });
    return () => {
      window.removeEventListener('click', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, [listenForChallenges]);

  const tone = useCallback((cue: Cue) => {
    try {
      // An invite detected by polling cannot unlock browser audio itself.
      if (cue === 'challenge' && context.current?.state !== 'running') return;
      const audio = context.current ??= new AudioContext();
      if (audio.state === 'suspended') void audio.resume().catch(() => {});
      const notes = { select: [440, 520], correct: [520, 780], incorrect: [300, 230], timeout: [390, 260] };
      const sequence = cue === 'challenge' ? [[523, 523], [659, 659], [784, 784]] : [notes[cue]];
      sequence.forEach(([from, to], index) => {
        const start = audio.currentTime + index * 0.14;
        const wave = audio.createOscillator();
        const gain = audio.createGain();
        wave.frequency.setValueAtTime(from, start);
        wave.frequency.exponentialRampToValueAtTime(to, start + 0.11);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.07, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
        wave.connect(gain).connect(audio.destination);
        wave.start(start);
        wave.stop(start + 0.16);
      });
    } catch { /* Visual feedback remains available on devices without audio. */ }
  }, []);
  function toggle() {
    preference = !enabled;
    try { localStorage.setItem(key, enabled ? 'off' : 'on'); } catch { /* Session preference still works. */ }
    window.dispatchEvent(new Event(preferenceEvent));
    if (!enabled) tone('select');
  }
  const play = useCallback((cue: Cue) => {
    if (cue !== 'challenge') {
      if (soundEnabled()) tone(cue);
      return;
    }
    try {
      if (localStorage.getItem(key) !== 'off') tone(cue);
    } catch {
      if (preference) tone(cue);
    }
  }, [tone]);
  return { enabled, toggle, play };
}

export function SoundToggle({ sound }: { sound: ReturnType<typeof useQuizSound> }) {
  return <button type="button" aria-label="Quiz sounds" aria-pressed={sound.enabled}
    className="btn btn--secondary btn--sm" onClick={sound.toggle}>Sound {sound.enabled ? 'on' : 'off'}</button>;
}
