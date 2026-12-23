import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  FileText,
  BookOpen,
  Layers,
  GraduationCap,
  ListChecks,
  MessagesSquare,
  Plus,
  Moon,
  Sun,
  Maximize2,
  Minimize2,
  Settings,
  Keyboard,
  Timer,
  Home,
  Library,
} from 'lucide-react';

/**
 * Keyboard-first Command Palette (Ctrl+K / Cmd+K) for jumping between study sets,
 * switching study modes, and triggering common actions.
 */
export default function CommandPalette({
  open,
  onClose,
  sets,
  activeSet,
  darkMode,
  focusMode,
  pomodoro,
  onHome,
  onOpenLibrary,
  onSelectSet,
  onSwitchMode,
  onNew,
  onToggleDarkMode,
  onToggleFocus,
  onOpenSettings,
  onOpenShortcuts,
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setQuery('');
    setSelectedIndex(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(id);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  const commands = useMemo(() => {
    const list = [];

    if (activeSet) {
      [
        { id: 'guide', label: 'Study Guide', icon: BookOpen },
        { id: 'cards', label: 'Flashcards', icon: Layers },
        { id: 'learn', label: 'Learn (Topics)', icon: GraduationCap },
        { id: 'quiz', label: 'Practice Quiz & Recall', icon: ListChecks },
        { id: 'tutor', label: 'AI Study Tutor', icon: MessagesSquare },
      ].forEach((m) => {
        list.push({
          id: `mode:${m.id}`,
          group: 'Study Modes',
          label: `Switch to ${m.label}`,
          hint: activeSet.title,
          icon: m.icon,
          run: () => onSwitchMode(m.id),
        });
      });
    }

    sets.forEach((s) => {
      list.push({
        id: `set:${s.id}`,
        group: 'Study Sets',
        label: s.title,
        hint: `${s.reviewer.flashcards.length} cards`,
        icon: FileText,
        run: () => onSelectSet(s.id),
      });
    });

    list.push(
      {
        id: 'nav:home',
        group: 'Navigation',
        label: 'Go to Home',
        icon: Home,
        run: onHome,
      },
      {
        id: 'nav:library',
        group: 'Navigation',
        label: 'View all Study sets',
        hint: `${sets.length} total`,
        icon: Library,
        run: onOpenLibrary,
      },
      {
        id: 'action:new',
        group: 'Actions',
        label: 'Create new study set',
        icon: Plus,
        run: onNew,
      },
    );

    if (activeSet) {
      list.push({
        id: 'action:focus',
        group: 'Actions',
        label: focusMode ? 'Exit Focus mode' : 'Enter Focus mode',
        icon: focusMode ? Minimize2 : Maximize2,
        run: onToggleFocus,
      });
    }

    if (pomodoro) {
      list.push({
        id: 'action:pomodoro',
        group: 'Actions',
        label: pomodoro.running ? `Pause Pomodoro timer (${pomodoro.formatted})` : `Start Pomodoro timer (${pomodoro.formatted})`,
        icon: Timer,
        run: pomodoro.toggle,
      });
    }

    list.push(
      {
        id: 'action:theme',
        group: 'Actions',
        label: darkMode ? 'Switch to light mode' : 'Switch to dark mode',
        icon: darkMode ? Sun : Moon,
        run: onToggleDarkMode,
      },
      {
        id: 'action:settings',
        group: 'Actions',
        label: 'Switch Study Engine (Local AI / Gemini)',
        icon: Settings,
        run: onOpenSettings,
      },
      {
        id: 'action:shortcuts',
        group: 'Actions',
        label: 'View keyboard shortcuts',
        icon: Keyboard,
        run: onOpenShortcuts,
      },
    );

    return list;
  }, [
    sets,
    activeSet,
    darkMode,
    focusMode,
    pomodoro,
    onHome,
    onOpenLibrary,
    onSelectSet,
    onSwitchMode,
    onNew,
    onToggleDarkMode,
    onToggleFocus,
    onOpenSettings,
    onOpenShortcuts,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        (c.hint || '').toLowerCase().includes(q),
    );
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const execute = (item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        execute(filtered[selectedIndex]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, selectedIndex, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh] print:hidden">
      <div className="animate-fade-in absolute inset-0 bg-stone-950/50 backdrop-blur-[3px]" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="animate-scale-in relative flex max-h-[70vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-stone-900"
      >
        <div className="flex items-center gap-2.5 border-b border-stone-200/90 px-4 py-3 dark:border-stone-800">
          <Search className="h-4 w-4 shrink-0 text-stone-400" />
          <input
            ref={inputRef}
            className="w-full bg-transparent text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none dark:text-stone-100"
            placeholder="Jump to a study set, mode, or action…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search commands"
          />
          <kbd className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-sans text-[10px] text-stone-400 dark:border-stone-700 dark:bg-stone-800">
            Esc
          </kbd>
        </div>

        <div className="overflow-y-auto p-2 scrollbar-thin">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-stone-500">No commands match “{query}”.</p>
          ) : (
            <ul role="listbox" className="space-y-0.5">
              {filtered.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === selectedIndex;
                const showGroup = idx === 0 || filtered[idx - 1].group !== item.group;
                return (
                  <li key={item.id}>
                    {showGroup && (
                      <p className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        {item.group}
                      </p>
                    )}
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => execute(item)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${
                        active
                          ? 'bg-ink-50 text-ink-900 dark:bg-ink-950/80 dark:text-ink-100'
                          : 'text-stone-700 hover:bg-stone-50 dark:text-stone-200 dark:hover:bg-stone-800/70'
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-ink-600 dark:text-ink-300' : 'text-stone-400'}`} />
                      <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                      {item.hint && <span className="max-w-[140px] truncate text-xs text-stone-400">{item.hint}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-stone-100 px-4 py-2 text-[11px] text-stone-400 dark:border-stone-800">
          <span>↑↓ navigate · Enter select</span>
          <span>Parallax Command Palette</span>
        </div>
      </div>
    </div>
  );
}
