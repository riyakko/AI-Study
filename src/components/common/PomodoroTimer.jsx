import { useEffect, useRef, useState } from 'react';
import { Timer, Play, Pause, RotateCcw } from 'lucide-react';
import { POMODORO_PRESETS } from '../../hooks/usePomodoro.js';

/**
 * Pomodoro timer popover living in the header (or Focus bar).
 * Consumes shared state from usePomodoro().
 */
export default function PomodoroTimer({ pomodoro }) {
  const [open, setOpen] = useState(false);
  const popRef = useRef(null);
  const { mode, remaining, total, progress, running, completed, formatted, toggle, switchMode } = pomodoro;

  // Close popover on outside click.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (popRef.current && !popRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div className="relative" ref={popRef}>
      <button
        className={`btn-secondary btn-sm tabular-nums ${
          running ? 'border-ink-300 bg-ink-50 text-ink-800 dark:border-ink-700 dark:bg-ink-950/70 dark:text-ink-200' : ''
        }`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Pomodoro timer"
      >
        <Timer className="h-4 w-4" />
        <span className={running ? '' : 'hidden sm:inline'}>{running || remaining !== total ? formatted : 'Timer'}</span>
      </button>

      {open && (
        <div className="animate-scale-in fixed right-3 top-16 z-40 w-[min(18rem,calc(100vw-1.5rem))] rounded-2xl border border-stone-200 bg-white p-4 shadow-xl dark:border-stone-800 dark:bg-stone-900 sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-72">
          <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
            {Object.entries(POMODORO_PRESETS).map(([id, p]) => (
              <button
                key={id}
                className={`rounded-lg px-2 py-1 text-xs font-medium ${
                  mode === id
                    ? 'bg-white text-ink-800 shadow-sm dark:bg-stone-700 dark:text-ink-200'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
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
              <span className="font-serif text-3xl font-semibold tabular-nums text-stone-900 dark:text-stone-100">{formatted}</span>
              <span className="text-xs text-stone-500 dark:text-stone-400">{POMODORO_PRESETS[mode].label}</span>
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
          <p className="mt-3 text-center text-xs text-stone-500 dark:text-stone-400">
            {completed} focus session{completed === 1 ? '' : 's'} this visit · logged to the open study set
          </p>
        </div>
      )}
    </div>
  );
}
