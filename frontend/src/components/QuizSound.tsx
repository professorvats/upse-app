import { useEffect, useRef, useState } from 'react';

const key = 'quizbattel:sound';
type Cue = 'select' | 'correct' | 'incorrect' | 'timeout';

export function useQuizSound() {
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(key) === 'on'; } catch { return false; }
  });
  const context = useRef<AudioContext>();
  useEffect(() => () => { void context.current?.close().catch(() => {}); context.current = undefined; }, []);

  function tone(cue: Cue) {
    try {
      const audio = context.current ??= new AudioContext();
      if (audio.state === 'suspended') void audio.resume().catch(() => {});
      const wave = audio.createOscillator();
      const gain = audio.createGain();
      const start = audio.currentTime;
      const notes = { select: [440, 520], correct: [520, 780], incorrect: [300, 230], timeout: [390, 260] };
      const [from, to] = notes[cue];
      wave.frequency.setValueAtTime(from, start);
      wave.frequency.exponentialRampToValueAtTime(to, start + 0.11);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.07, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
      wave.connect(gain).connect(audio.destination);
      wave.start();
      wave.stop(start + 0.16);
    } catch { /* Visual feedback remains available on devices without audio. */ }
  }
  function toggle() {
    setEnabled(!enabled);
    try { localStorage.setItem(key, enabled ? 'off' : 'on'); } catch { /* Session preference still works. */ }
    if (!enabled) tone('select');
  }
  return { enabled, toggle, play: (cue: Cue) => { if (enabled) tone(cue); } };
}

export function SoundToggle({ sound }: { sound: ReturnType<typeof useQuizSound> }) {
  return <button type="button" aria-label="Quiz sounds" aria-pressed={sound.enabled}
    className="btn btn--secondary btn--sm" onClick={sound.toggle}>Sound {sound.enabled ? 'on' : 'off'}</button>;
}
