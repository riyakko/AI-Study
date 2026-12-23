import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FileUp,
  Plus,
  Search,
  X,
  MoreHorizontal,
  Pencil,
  Copy,
  RotateCcw,
  Download,
  Trash2,
  Check,
  Sparkles,
  Cpu,
  ArrowRight,
  Library,
  Clock,
} from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import ConfirmModal from '../common/ConfirmModal.jsx';
import { computeProgress, dueCardCount, pct, timeAgo } from '../../services/progress.js';
import { exportStudySet } from '../../services/storage.js';

const SORT_OPTIONS = [
  { id: 'recent', label: 'Recently studied' },
  { id: 'mastery', label: 'Highest mastery' },
  { id: 'title', label: 'Alphabetical' },
  { id: 'newest', label: 'Newest created' },
];

/**
 * Dedicated full-page Study Sets library with search, sorting, rich progress cards,
 * import/export, and inline management actions.
 */
export default function StudySetsPage({
  sets,
  activeId,
  onSelect,
  onNew,
  onRename,
  onDuplicate,
  onResetProgress,
  onDelete,
  onImportFile,
}) {
  const fileRef = useRef(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('recent');
  const [menuId, setMenuId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmAction, setConfirmAction] = useState(null);

  const enriched = useMemo(
    () =>
      sets.map((set) => ({
        set,
        progress: computeProgress(set),
        due: dueCardCount(set.reviewer.flashcards, set.progress.cardReviews),
      })),
    [sets],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? enriched.filter(
          ({ set }) =>
            set.title.toLowerCase().includes(q) || (set.source?.name || '').toLowerCase().includes(q),
        )
      : [...enriched];

    list.sort((a, b) => {
      switch (sortBy) {
        case 'mastery':
          return b.progress.overall - a.progress.overall;
        case 'title':
          return a.set.title.localeCompare(b.set.title);
        case 'newest':
          return (b.set.createdAt || '').localeCompare(a.set.createdAt || '');
        default:
          return (b.set.lastStudiedAt || '').localeCompare(a.set.lastStudiedAt || '');
      }
    });
    return list;
  }, [enriched, query, sortBy]);

  useEffect(() => {
    if (!menuId) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuId]);

  const commitRename = (id) => {
    const clean = renameDraft.trim();
    if (clean) onRename(id, clean);
    setRenamingId(null);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
      {/* Page header */}
      <div className="animate-fade-up mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-ink-600 dark:text-ink-300">
            <Library className="h-3.5 w-3.5" /> Library
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-stone-900 dark:text-stone-100">
            Study sets
            {sets.length > 0 && (
              <span className="ml-2.5 font-sans text-base font-medium tabular-nums text-stone-400">({sets.length})</span>
            )}
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            All of your generated study kits, saved locally in this browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportFile(file);
              e.target.value = '';
            }}
          />
          <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()}>
            <FileUp className="h-4 w-4" /> Import (.json)
          </button>
          <button type="button" className="btn-primary" onClick={onNew}>
            <Plus className="h-4 w-4" /> Add new study set
          </button>
        </div>
      </div>

      {/* Search & sort toolbar */}
      {sets.length > 0 && (
        <div className="animate-fade-up stagger-1 mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              className="input pl-9 pr-8"
              placeholder="Search study sets by title or source file…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search study sets"
            />
            {query && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="sort-sets" className="text-xs font-medium text-stone-500 dark:text-stone-400">
              Sort by
            </label>
            <select
              id="sort-sets"
              className="input w-auto py-1.5 pr-8 text-xs font-medium"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Empty library state */}
      {sets.length === 0 && (
        <div className="card animate-fade-up p-10 text-center sm:p-14">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-ink-50 text-ink-700 dark:bg-ink-950/80 dark:text-ink-300">
            <Library className="h-6 w-6" />
          </span>
          <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-100">No study sets yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-stone-500 dark:text-stone-400">
            Upload lecture slides, PDFs, or pasted notes to build your first study kit—or import an existing
            `.reviewer.json` export.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button type="button" className="btn-primary" onClick={onNew}>
              <Plus className="h-4 w-4" /> Add new study set
            </button>
            <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()}>
              <FileUp className="h-4 w-4" /> Import (.json)
            </button>
          </div>
        </div>
      )}

      {/* No search results */}
      {sets.length > 0 && visible.length === 0 && (
        <div className="card p-10 text-center">
          <p className="text-sm text-stone-600 dark:text-stone-300">No study sets match “{query}”.</p>
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => setQuery('')}>
            Clear search
          </button>
        </div>
      )}

      {/* Study set grid */}
      {visible.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map(({ set, progress, due }, idx) => {
            const isRenaming = renamingId === set.id;
            const menuOpen = menuId === set.id;
            const isActive = set.id === activeId;
            const isAi = set.meta?.engine && set.meta.engine !== 'local';
            const stagger = `stagger-${Math.min(6, (idx % 6) + 1)}`;

            return (
              <article
                key={set.id}
                className={`card-interactive animate-fade-up ${stagger} relative flex flex-col justify-between p-5 ${
                  isActive ? 'ring-1 ring-ink-300 dark:ring-ink-700' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-50 text-ink-700 dark:bg-ink-950/80 dark:text-ink-300">
                        <FileText className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs text-stone-500 dark:text-stone-400">{set.source?.name || 'Study notes'}</p>
                        <p className="flex items-center gap-1 text-[11px] text-stone-400">
                          <Clock className="h-3 w-3" /> {timeAgo(set.lastStudiedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="relative flex shrink-0 items-center gap-1">
                      <span
                        className="inline-flex items-center gap-1 rounded-full border border-stone-200/80 bg-stone-50 px-2 py-0.5 text-[10px] font-medium text-stone-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                        title={isAi ? `Generated with ${set.meta?.model || 'AI'}` : 'Generated with local extractor'}
                      >
                        {isAi ? <Sparkles className="h-2.5 w-2.5 text-emerald-600" /> : <Cpu className="h-2.5 w-2.5" />}
                        {isAi ? 'AI' : 'Local'}
                      </span>
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200"
                        onClick={() => setMenuId(menuOpen ? null : set.id)}
                        aria-label={`Actions for ${set.title}`}
                        aria-expanded={menuOpen}
                        aria-haspopup="menu"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {menuOpen && (
                        <>
                          <div className="fixed inset-0 z-20" onClick={() => setMenuId(null)} aria-hidden="true" />
                          <div
                            className="animate-scale-in absolute right-0 top-full z-30 mt-1 w-44 rounded-xl border border-stone-200 bg-white p-1 shadow-xl dark:border-stone-700 dark:bg-stone-900"
                            role="menu"
                          >
                            <MenuAction
                              icon={Pencil}
                              onClick={() => {
                                setMenuId(null);
                                setRenameDraft(set.title);
                                setRenamingId(set.id);
                              }}
                            >
                              Rename
                            </MenuAction>
                            <MenuAction
                              icon={Copy}
                              onClick={() => {
                                setMenuId(null);
                                onDuplicate(set.id);
                              }}
                            >
                              Duplicate
                            </MenuAction>
                            <MenuAction
                              icon={Download}
                              onClick={() => {
                                setMenuId(null);
                                exportStudySet(set);
                              }}
                            >
                              Export JSON
                            </MenuAction>
                            <MenuAction
                              icon={RotateCcw}
                              onClick={() => {
                                setMenuId(null);
                                setConfirmAction({
                                  title: 'Reset progress?',
                                  message: `Reset all progress (cards, quizzes, recall, and chat) for “${set.title}”?`,
                                  confirmLabel: 'Reset progress',
                                  danger: true,
                                  onConfirm: () => onResetProgress(set.id),
                                });
                              }}
                            >
                              Reset progress
                            </MenuAction>
                            <div className="my-1 border-t border-stone-100 dark:border-stone-800" role="separator" />
                            <MenuAction
                              icon={Trash2}
                              danger
                              onClick={() => {
                                setMenuId(null);
                                setConfirmAction({
                                  title: 'Delete study set?',
                                  message: `Delete “${set.title}”? This permanently removes its cards, quizzes, and progress.`,
                                  confirmLabel: 'Delete',
                                  danger: true,
                                  onConfirm: () => onDelete(set.id),
                                });
                              }}
                            >
                              Delete
                            </MenuAction>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Title or inline rename */}
                  {isRenaming ? (
                    <form
                      className="mt-3 flex items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitRename(set.id);
                      }}
                    >
                      <input
                        className="input py-1.5 text-sm"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => commitRename(set.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            setRenamingId(null);
                          }
                        }}
                        autoFocus
                        aria-label="Rename study set"
                      />
                      <button type="submit" className="btn-secondary p-1.5" aria-label="Save name">
                        <Check className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="mt-3 block w-full text-left"
                      onClick={() => onSelect(set.id)}
                    >
                      <h2 className="line-clamp-2 font-serif text-xl font-semibold leading-snug text-stone-900 transition-colors hover:text-ink-700 dark:text-stone-100 dark:hover:text-ink-300">
                        {set.title}
                      </h2>
                    </button>
                  )}

                  {/* Quick stat pills */}
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="pill">{set.reviewer.flashcards.length} cards</span>
                    <span className="pill">{set.reviewer.topics?.length || 0} topics</span>
                    {due > 0 && (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300">
                        {due} due
                      </span>
                    )}
                    {progress.quizAttempts > 0 && (
                      <span className="pill">Quiz best {pct(progress.quizBest)}</span>
                    )}
                  </div>
                </div>

                {/* Progress bar + Open CTA */}
                <div className="mt-5 border-t border-stone-100 pt-4 dark:border-stone-800/80">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-stone-500 dark:text-stone-400">Overall mastery</span>
                    <span className="font-semibold tabular-nums text-stone-800 dark:text-stone-200">{pct(progress.overall)}</span>
                  </div>
                  <ProgressBar value={progress.overall} size="sm" ariaLabel={`${set.title} mastery`} />
                  <button
                    type="button"
                    className="btn-secondary btn-sm mt-3.5 w-full justify-between"
                    onClick={() => onSelect(set.id)}
                  >
                    <span>Open study set</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        confirmLabel={confirmAction?.confirmLabel}
        danger={confirmAction?.danger}
        onConfirm={confirmAction?.onConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

function MenuAction({ icon: Icon, children, onClick, danger }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium ${
        danger
          ? 'text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/60'
          : 'text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {children}
    </button>
  );
}
