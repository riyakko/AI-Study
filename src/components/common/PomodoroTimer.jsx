import { useCallback, useEffect, useRef, useState } from 'react';
import { Timer, Play, Pause, RotateCcw, Coffee, Brain } from 'lucide-react';

const PRESETS = {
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

const fmt = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/**
 * Pomodoro timer living in the header. Uses an end-timestamp (not tick
 * counting) so it stays accurate when the tab is in the background.
 * Calls onFocusComplete(minutes) after each finished focus session.
 */
export default function PomodoroTimer({ onFocusComplete, onNotify }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('focus');
  const [remaining, setRemaining] = useState(PRESETS.focus.minutes * 60000);
  const [endsAt, setEndsAt] = useState(null);
  const [completed, setCompleted] = useState(0);
  const popRef = useRef(null);
  const running = endsAt !== null;

  const switchMode = useCallback((next) => {
    setMode(next);
    setEndsAt(null);
    setRemaining(PRESETS[next].minutes * 60000);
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
          onFocusComplete?.(PRESETS.focus.minutes);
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
    document.title = running ? `${fmt(remaining)} · ${PRESETS[mode].label} — Parallax` : base;
    return () => {
      document.title = base;
    };
  }, [running, remaining, mode]);

  // Close popover on outside click.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const toggle = () => {
    if (running) {
      setRemaining(endsAt - Date.now());
      setEndsAt(null);
    } else setEndsAt(Date.now() + remaining);
  };

  const total = PRESETS[mode].minutes * 60000;
  const progress = 1 - remaining / total;

  return (
    <div className="relative" ref={popRef}>
      <button
        className={`btn-secondary btn-sm tabular-nums ${running ? 'border-ink-300 bg-ink-50 text-ink-800' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Pomodoro timer"
      >
        <Timer className="h-4 w-4" />
        <span className={running ? '' : 'hidden sm:inline'}>{running || remaining !== total ? fmt(remaining) : 'Timer'}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-2xl border border-stone-200 bg-white p-4 shadow-xl">
          <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1">
            {Object.entries(PRESETS).map(([id, p]) => (
              <button
                key={id}
                className={`rounded-lg px-2 py-1 text-xs font-medium ${mode === id ? 'bg-white text-ink-800 shadow-sm' : 'text-stone-600'}`}
                onClick={() => switchMode(id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="relative mx-auto my-2 h-36 w-36">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
              <circle cx="50" cy="50" r="44" fill="none" className="stroke-stone-200 dark:stroke-stone-700" strokeWidth="6" />
              <circle
                cx="50"
                cy="50"
                r="44"
                fill="none"
                stroke={mode === 'focus' ? '#3563B0' : '#10B981'}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 44}
                strokeDashoffset={2 * Math.PI * 44 * (1 - progress)}
                className="transition-[stroke-dashoffset] duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-serif text-3xl font-semibold tabular-nums text-stone-900">{fmt(remaining)}</span>
              <span className="text-xs text-stone-500">{PRESETS[mode].label}</span>
            </div>
          </div>
          <div className="mt-2 flex justify-center gap-2">
            <button className="btn-primary btn-sm" onClick={toggle}>
              {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {running ? 'Pause' : 'Start'}
            </button>
            <button className="btn-secondary btn-sm" onClick={() => switchMode(mode)} aria-label="Reset timer">
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-3 text-center text-xs text-stone-500">
            {completed} focus session{completed === 1 ? '' : 's'} this visit · logged to the open study set
          </p>
        </div>
      )}
    </div>
  );
}
