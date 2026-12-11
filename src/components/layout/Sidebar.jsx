import { useRef } from 'react';
import { FileText, FileUp, Trash2, X, Library } from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import { computeProgress, timeAgo } from '../../services/progress.js';

/**
 * Library of recent study sets. Static column on desktop, slide-over drawer on mobile.
 */
export default function Sidebar({ sets, activeId, onSelect, onDelete, onImportFile, open, onClose }) {
  const fileRef = useRef(null);
  const sorted = [...sets].sort((a, b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt));

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h2 className="flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-wide text-stone-500">
          <Library className="h-3.5 w-3.5" /> Study sets
        </h2>
        <button className="btn-ghost p-1.5 lg:hidden" onClick={onClose} aria-label="Close study sets">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-3 scrollbar-thin">
        {sorted.length === 0 && (
          <p className="rounded-xl border border-dashed border-stone-300 px-3 py-6 text-center text-xs text-stone-500">
            Your generated study sets will appear here and are saved in this browser.
          </p>
        )}
        {sorted.map((set) => {
          const p = computeProgress(set);
          const active = set.id === activeId;
          return (
            <div
              key={set.id}
              className={`group relative rounded-xl border px-3 py-2.5 transition-colors ${
                active ? 'border-ink-200 bg-white shadow-sm' : 'border-transparent hover:border-stone-200 hover:bg-white'
              }`}
            >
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
                    <span className="block truncate pr-6 text-sm font-medium text-stone-800">{set.title}</span>
                    <span className="block text-xs text-stone-500">
                      {set.reviewer.flashcards.length} cards · {timeAgo(set.lastStudiedAt)}
                    </span>
                  </span>
                </span>
                <ProgressBar value={p.overall} size="sm" className="mt-2" label={undefined} />
              </button>
              <button
                className="absolute right-2 top-2 rounded-md p-1 text-stone-400 opacity-100 hover:bg-rose-50 hover:text-rose-600 lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100"
                onClick={() => {
                  if (window.confirm(`Delete “${set.title}”? This removes its cards and progress.`)) onDelete(set.id);
                }}
                aria-label={`Delete ${set.title}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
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
      <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-72 shrink-0 border-r border-stone-200 bg-stone-50/60 lg:block">
        {content}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-stone-900/30" onClick={onClose} aria-hidden="true" />
          <aside className="absolute inset-y-0 left-0 w-80 max-w-[85vw] bg-paper shadow-xl">{content}</aside>
        </div>
      )}
    </>
  );
}
