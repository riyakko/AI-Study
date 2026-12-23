import { Menu, Plus, Settings, Sparkles, Cpu, Maximize2, Moon, Sun, Search, Home, Library } from 'lucide-react';
import PomodoroTimer from '../common/PomodoroTimer.jsx';

function ParallaxLogo() {
  return (
    <svg viewBox="0 0 32 32" fill="none" className="h-8 w-8 shrink-0" aria-hidden="true">
      <rect width="32" height="32" rx="9" className="fill-ink-700 dark:fill-ink-500" />
      <rect x="6" y="10" width="14" height="14" rx="3.5" className="fill-ink-300/60 dark:fill-ink-200/50" />
      <rect x="12" y="8" width="14" height="14" rx="3.5" className="fill-paper dark:fill-white" />
      <path d="M15.5 13h7M15.5 16.5h4.5" stroke="#1F3D74" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function Header({
  hidden = false,
  view = 'home',
  setCount = 0,
  engine,
  pomodoro,
  onHome,
  onOpenLibrary,
  onNew,
  onOpenSettings,
  onToggleSidebar,
  showSidebarToggle = false,
  hasActiveSet,
  focusMode,
  onToggleFocus,
  onOpenShortcuts,
  onOpenPalette,
  darkMode,
  onToggleDarkMode,
}) {
  const isAi = engine.mode === 'ai';
  return (
    <header className={`sticky top-0 z-30 border-b border-stone-200/90 bg-paper/90 backdrop-blur-md dark:border-stone-800/90 dark:bg-stone-950/90 ${hidden ? 'hidden' : ''}`}>
      <div className="flex h-14 items-center gap-2 px-3 sm:px-5">
        {showSidebarToggle && (
          <button className="btn-ghost p-2 lg:hidden" onClick={onToggleSidebar} aria-label="Open study sets">
            <Menu className="h-5 w-5" />
          </button>
        )}

        <a
          href="/"
          className="group flex items-center gap-2.5"
          onClick={(e) => {
            e.preventDefault();
            onHome?.();
          }}
        >
          <ParallaxLogo />
          <span className="font-serif text-lg font-semibold tracking-tight text-stone-900 transition-colors group-hover:text-ink-700 dark:text-stone-100 dark:group-hover:text-ink-300">
            Parallax
          </span>
        </a>

        <nav className="ml-2 hidden items-center gap-1 sm:flex" aria-label="Primary">
          <button
            type="button"
            onClick={onHome}
            className={`btn-ghost btn-sm ${
              view === 'home' ? 'bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-stone-100' : ''
            }`}
          >
            <Home className="h-3.5 w-3.5" /> Home
          </button>
          <button
            type="button"
            onClick={onOpenLibrary}
            className={`btn-ghost btn-sm ${
              view === 'library' ? 'bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-stone-100' : ''
            }`}
          >
            <Library className="h-3.5 w-3.5" /> Study sets
            {setCount > 0 && (
              <span className="rounded-full bg-stone-200/80 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-stone-700 dark:bg-stone-700 dark:text-stone-200">
                {setCount}
              </span>
            )}
          </button>
        </nav>

        <button
          onClick={onOpenSettings}
          className={`ml-1 hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors xl:inline-flex ${
            isAi
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/70 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
              : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-stone-700/80 dark:bg-stone-900 dark:text-stone-300 dark:hover:bg-stone-800'
          }`}
          title="Switch between Local AI and Gemini AI"
        >
          {isAi ? <Sparkles className="h-3.5 w-3.5" /> : <Cpu className="h-3.5 w-3.5" />}
          <span className="max-w-[220px] truncate">{engine.label}</span>
        </button>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          {onOpenPalette && (
            <button
              className="btn-secondary btn-sm hidden items-center gap-2 text-stone-500 md:inline-flex dark:text-stone-400"
              onClick={onOpenPalette}
              title="Command palette (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="text-xs">Search…</span>
              <kbd className="rounded border border-stone-200 bg-stone-50 px-1 py-0.5 font-sans text-[10px] text-stone-400 dark:border-stone-700 dark:bg-stone-800">
                ⌘K
              </kbd>
            </button>
          )}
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
          <PomodoroTimer pomodoro={pomodoro} />
          <button
            className="btn-ghost hidden h-8 w-8 p-0 sm:inline-flex"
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
          <button className="btn-ghost p-2" onClick={onOpenSettings} aria-label="Study engine settings" title="Study engine (Local AI / Gemini)">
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
