import { BookOpenCheck, Menu, Plus, Settings, Sparkles, Cpu } from 'lucide-react';
import PomodoroTimer from '../common/PomodoroTimer.jsx';

export default function Header({ engine, onNew, onOpenSettings, onToggleSidebar, onFocusComplete, onNotify }) {
  const isAi = engine.mode === 'ai';
  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-paper/90 backdrop-blur">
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

        <div className="ml-auto flex items-center gap-2">
          <PomodoroTimer onFocusComplete={onFocusComplete} onNotify={onNotify} />
          <button className="btn-ghost p-2" onClick={onOpenSettings} aria-label="AI settings">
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
