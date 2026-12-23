import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FileUp,
  Trash2,
  X,
  Library,
  Search,
  MoreHorizontal,
  Pencil,
  Copy,
  RotateCcw,
  Download,
  Check,
} from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import ConfirmModal from '../common/ConfirmModal.jsx';
import { computeProgress, timeAgo } from '../../services/progress.js';
import { exportStudySet } from '../../services/storage.js';

/**
 * Library of recent study sets. Static column on desktop, slide-over drawer on mobile.
 */
export default function Sidebar({
  sets,
  activeId,
  onSelect,
  onRename,
  onDuplicate,
  onResetProgress,
  onDelete,
  onImportFile,
  open,
  onClose,
}) {
  const fileRef = useRef(null);
  const [query, setQuery] = useState('');
  const [menuId, setMenuId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmAction, setConfirmAction] = useState(null);

  const sorted = useMemo(() => [...sets].sort((a, b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt)), [sets]);

  const progressById = useMemo(
    () => new Map(sets.map((s) => [s.id, computeProgress(s)])),
    [sets],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (s) => s.title.toLowerCase().includes(q) || (s.source?.name || '').toLowerCase().includes(q),
    );
  }, [sorted, query]);

  useEffect(() => {
    if (sets.length <= 1 && query) setQuery('');
  }, [sets.length, query]);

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

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h2 className="flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-wide text-stone-500">
          <Library className="h-3.5 w-3.5" /> Study sets
          {sets.length > 0 && <span className="font-normal text-stone-400">({sets.length})</span>}
        </h2>
        <button className="btn-ghost p-1.5 lg:hidden" onClick={onClose} aria-label="Close study sets">
          <X className="h-4 w-4" />
        </button>
      </div>

      {sets.length > 1 && (
        <div className="px-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              className="input py-1.5 pl-8 pr-7 text-xs"
              placeholder="Filter study sets…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter study sets"
            />
            {query && (
              <button
                type="button"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-3 scrollbar-thin">
        {sorted.length === 0 && (
          <p className="rounded-xl border border-dashed border-stone-300 px-3 py-6 text-center text-xs text-stone-500">
            Your generated study sets will appear here and are saved in this browser.
          </p>
        )}

        {sorted.length > 0 && filtered.length === 0 && (
          <div className="rounded-xl border border-dashed border-stone-200 px-3 py-5 text-center text-xs text-stone-500">
            <p>No study sets match “{query}”.</p>
            <button className="mt-2 font-medium text-ink-700 hover:underline" onClick={() => setQuery('')}>
              Clear filter
            </button>
          </div>
        )}

        {filtered.map((set) => {
          const p = progressById.get(set.id) || computeProgress(set);
          const active = set.id === activeId;
          const menuOpen = menuId === set.id;
          const isRenaming = renamingId === set.id;

          return (
            <div
              key={set.id}
              className={`group relative rounded-xl border px-3 py-2.5 transition-all ${
                active
                  ? 'border-ink-200 bg-white shadow-sm ring-1 ring-ink-100 dark:border-ink-700/80 dark:bg-stone-900 dark:ring-ink-900/80'
                  : 'border-transparent hover:border-stone-200/90 hover:bg-white/90 dark:hover:border-stone-800 dark:hover:bg-stone-900/70'
              }`}
            >
              {active && (
                <span
                  className="absolute inset-y-2.5 left-0 w-1 rounded-r-full bg-ink-600 dark:bg-ink-400"
                  aria-hidden="true"
                />
              )}
              {isRenaming ? (
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitRename(set.id);
                  }}
                >
                  <input
                    className="input py-1 text-xs"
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
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  className="block w-full text-left"
                  onClick={() => {
                    onSelect(set.id);
                    onClose();
                  }}
                >
                  <span className="flex items-start gap-2">
                    <FileText className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-ink-600' : 'text-stone-400'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate pr-7 text-sm font-medium text-stone-800">{set.title}</span>
                      <span className="block text-xs text-stone-500">
                        {set.reviewer.flashcards.length} cards · {timeAgo(set.lastStudiedAt)}
                      </span>
                    </span>
                  </span>
                  <ProgressBar value={p.overall} size="sm" className="mt-2" label={undefined} />
                </button>
              )}

              {!isRenaming && (
                <>
                  <button
                    className={`absolute right-2 top-2 rounded-md p-1 text-stone-400 transition-opacity hover:bg-stone-100 hover:text-stone-700 ${
                      menuOpen ? 'bg-stone-100 text-stone-700 opacity-100' : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100'
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuId(menuOpen ? null : set.id);
                    }}
                    aria-label={`Actions for ${set.title}`}
                    aria-expanded={menuOpen}
                    aria-haspopup="menu"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>

                  {menuOpen && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setMenuId(null)} aria-hidden="true" />
                      <div
                        className="absolute right-2 top-8 z-30 w-44 rounded-xl border border-stone-200 bg-white p-1 shadow-xl"
                        role="menu"
                      >
                        <SidebarMenuItem
                          icon={Pencil}
                          onClick={() => {
                            setMenuId(null);
                            setRenameDraft(set.title);
                            setRenamingId(set.id);
                          }}
                        >
                          Rename
                        </SidebarMenuItem>
                        <SidebarMenuItem
                          icon={Copy}
                          onClick={() => {
                            setMenuId(null);
                            onDuplicate(set.id);
                            onClose();
                          }}
                        >
                          Duplicate
                        </SidebarMenuItem>
                        <SidebarMenuItem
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
                        </SidebarMenuItem>
                        <SidebarMenuItem
                          icon={Download}
                          onClick={() => {
                            setMenuId(null);
                            exportStudySet(set);
                          }}
                        >
                          Export JSON
                        </SidebarMenuItem>
                        <div className="my-1 border-t border-stone-100" role="separator" />
                        <SidebarMenuItem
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
                        </SidebarMenuItem>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-stone-200 p-3">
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
        <button className="btn-secondary w-full" onClick={() => fileRef.current?.click()}>
          <FileUp className="h-4 w-4" /> Import study set (.json)
        </button>
      </div>
    </div>
  );

  return (
    <>
      {sets.length > 0 && (
        <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-72 shrink-0 border-r border-stone-200/90 bg-stone-50/70 dark:border-stone-800/90 dark:bg-stone-950/60 lg:block">
          {content}
        </aside>
      )}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-stone-950/45 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 w-80 max-w-[85vw] bg-paper shadow-2xl dark:bg-stone-950">{content}</aside>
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
    </>
  );
}

function SidebarMenuItem({ icon: Icon, children, onClick, danger }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium ${
        danger ? 'text-rose-700 hover:bg-rose-50' : 'text-stone-700 hover:bg-stone-100'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {children}
    </button>
  );
}
