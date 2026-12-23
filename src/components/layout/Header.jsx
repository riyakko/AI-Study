import { BookOpenCheck, Menu, Plus, Settings, Sparkles, Cpu, Maximize2, Moon, Sun } from 'lucide-react';
import PomodoroTimer from '../common/PomodoroTimer.jsx';

export default function Header({
  hidden = false,
  engine,
  onNew,
  onOpenSettings,
  onToggleSidebar,
  onFocusComplete,
  onNotify,
  hasActiveSet,
  focusMode,
  onToggleFocus,
  onOpenShortcuts,
  darkMode,
  onToggleDarkMode,
}) {
  const isAi = engine.mode === 'ai';
  return (
    <header className={`sticky top-0 z-30 border-b border-stone-200 bg-paper/90 backdrop-blur ${hidden ? 'hidden' : ''}`}>
      <div className="flex h-14 items-center gap-2 px-3 sm:px-5">
        <button className="btn-ghost p-2 lg:hidden" onClick={onToggleSidebar} aria-label="Open study sets">
          <Menu className="h-5 w-5" />
        </button>

        <a href="/" className="flex items-center gap-2" onClick={(e) => { e.preventDefault(); onNew(); }}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-700 text-white">
            <BookOpenCheck className="h-4 w-4" />
          </span>
          <span className="font-serif text-lg font-semibold tracking-tight text-stone-900">Reviewer</span>
        </a>

        <button
          onClick={onOpenSettings}
          className={`ml-2 hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium md:inline-flex ${
            isAi ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-stone-200 bg-white text-stone-600'
          }`}
          title="Change AI settings"
        >
          {isAi ? <Sparkles className="h-3.5 w-3.5" /> : <Cpu className="h-3.5 w-3.5" />}
          <span className="max-w-[220px] truncate">{engine.label}</span>
        </button>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {hasActiveSet && (
            <button
              className={`btn-secondary btn-sm ${focusMode ? 'border-ink-300 bg-ink-50 text-ink-800' : ''}`}
              onClick={onToggleFocus}
              aria-pressed={focusMode}
              title="Distraction-free Focus mode"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Focus</span>
            </button>
          )}
          <PomodoroTimer onFocusComplete={onFocusComplete} onNotify={onNotify} />
          <button
            className="btn-ghost h-8 w-8 p-0"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
          >
            <span className="flex h-4 w-4 items-center justify-center rounded-full border border-current text-[11px] font-semibold leading-none">
              ?
            </span>
          </button>
          <button
            className="btn-ghost h-8 w-8 p-0"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={darkMode}
            title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button className="btn-ghost p-2" onClick={onOpenSettings} aria-label="AI settings" title="AI settings">
            <Settings className="h-4 w-4" />
          </button>
          <button className="btn-primary btn-sm" onClick={onNew}>
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">New study set</span>
          </button>
        </div>
      </div>
    </header>
  );
}
