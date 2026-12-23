import { Keyboard } from 'lucide-react';
import Modal from './Modal.jsx';

const GROUPS = [
  {
    title: 'General & Navigation',
    items: [
      { keys: ['Ctrl/⌘', 'K'], desc: 'Open command palette' },
      { keys: ['?'], desc: 'Open or close keyboard shortcuts' },
      { keys: ['Esc'], desc: 'Close dialogs/menus or exit Focus mode' },
    ],
  },
  {
    title: 'Flashcards',
    items: [
      { keys: ['Space'], desc: 'Flip current card' },
      { keys: ['←', '→'], desc: 'Previous / next card' },
      { keys: ['1'], desc: 'Mark “Still learning”' },
      { keys: ['2'], desc: 'Mark “Mastered”' },
      { keys: ['S'], desc: 'Shuffle deck' },
    ],
  },
  {
    title: 'Quiz & Learn Questions',
    items: [
      { keys: ['1–4'], desc: 'Choose option A–D (or A–D keys)' },
      { keys: ['T', 'F'], desc: 'Choose True / False on T/F items' },
      { keys: ['Enter'], desc: 'Advance to next question' },
    ],
  },
  {
    title: 'Active Recall',
    items: [
      { keys: ['Enter'], desc: 'Check answer or advance to next item' },
      { keys: ['←', '→'], desc: 'Previous / next recall item (outside text box)' },
    ],
  },
];

/** Compact keyboard shortcuts reference modal. */
export default function ShortcutsModal({ open, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" size="md">
      <div className="space-y-5">
        <p className="flex items-center gap-2 text-xs text-stone-500">
          <Keyboard className="h-3.5 w-3.5 text-ink-600" />
          Shortcuts are disabled automatically while typing inside an input or chat box.
        </p>

        {GROUPS.map((group) => (
          <section key={group.title}>
            <h3 className="mb-2 font-sans text-xs font-semibold uppercase tracking-wide text-stone-500">{group.title}</h3>
            <div className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-stone-50/50">
              {group.items.map((item) => (
                <div key={item.desc} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
                  <span className="text-stone-700">{item.desc}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((k) => (
                      <kbd
                        key={k}
                        className="min-w-[1.5rem] rounded-md border border-stone-300 bg-white px-1.5 py-0.5 text-center font-sans text-[11px] font-medium text-stone-700 shadow-sm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Modal>
  );
}
