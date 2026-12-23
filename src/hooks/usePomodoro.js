import { useCallback, useEffect, useState } from 'react';
import { Coffee, Brain } from 'lucide-react';

export const POMODORO_PRESETS = {
  focus: { label: 'Focus', minutes: 25, icon: Brain },
  short: { label: 'Short break', minutes: 5, icon: Coffee },
  long: { label: 'Long break', minutes: 15, icon: Coffee },
};

/** Gentle three-note chime via Web Audio (no asset needed). */
function chime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    [660, 880, 990].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = 'sine';
      const t = ctx.currentTime + i * 0.22;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch {
    /* audio unavailable */
  }
}

export function formatPomodoro(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Shared Pomodoro timer state so both Header and Focus mode stay in sync.
 * Uses an end-timestamp so it remains accurate in background tabs.
 */
export function usePomodoro({ onFocusComplete, onNotify } = {}) {
  const [mode, setMode] = useState('focus');
  const [remaining, setRemaining] = useState(POMODORO_PRESETS.focus.minutes * 60000);
  const [endsAt, setEndsAt] = useState(null);
  const [completed, setCompleted] = useState(0);
  const running = endsAt !== null;

  const switchMode = useCallback((next) => {
    setMode(next);
    setEndsAt(null);
    setRemaining(POMODORO_PRESETS[next].minutes * 60000);
  }, []);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => {
      const left = endsAt - Date.now();
      if (left <= 0) {
        clearInterval(id);
        setEndsAt(null);
        chime();
        if (mode === 'focus') {
          const n = completed + 1;
          setCompleted(n);
          onFocusComplete?.(POMODORO_PRESETS.focus.minutes);
          onNotify?.(`Focus session complete — take a ${n % 4 === 0 ? 'long' : 'short'} break.`);
          switchMode(n % 4 === 0 ? 'long' : 'short');
        } else {
          onNotify?.('Break over — ready for another focus session?');
          switchMode('focus');
        }
      } else setRemaining(left);
    }, 250);
    return () => clearInterval(id);
  }, [running, endsAt, mode, completed, onFocusComplete, onNotify, switchMode]);

  // Show the countdown in the tab title while running.
  useEffect(() => {
    const base = 'Parallax — AI Study Companion';
    document.title = running ? `${formatPomodoro(remaining)} · ${POMODORO_PRESETS[mode].label} — Parallax` : base;
    return () => {
      document.title = base;
    };
  }, [running, remaining, mode]);

  const toggle = useCallback(() => {
    if (running) {
      setRemaining(Math.max(0, endsAt - Date.now()));
      setEndsAt(null);
    } else {
      setEndsAt(Date.now() + remaining);
    }
  }, [running, endsAt, remaining]);

  const total = POMODORO_PRESETS[mode].minutes * 60000;
  const progress = 1 - remaining / total;

  return {
    mode,
    remaining,
    total,
    progress,
    running,
    completed,
    formatted: formatPomodoro(remaining),
    toggle,
    switchMode,
  };
}
