import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Shuffle,
  RotateCcw,
  CheckCircle2,
  CircleDashed,
  Keyboard,
  ListRestart,
  MessagesSquare,
  Pencil,
  Check,
  X,
  Sparkles,
} from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import SourceReference from '../common/SourceReference.jsx';
import ConfirmModal from '../common/ConfirmModal.jsx';
import { dueCardCount, isCardDue, scheduleCardReview } from '../../services/progress.js';
import { shuffle } from '../../services/textUtils.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'due', label: 'Due now' },
  { id: 'learning', label: 'Still learning' },
  { id: 'unseen', label: 'Not rated' },
  { id: 'mastered', label: 'Mastered' },
];

/**
 * Interactive 3D flip flashcards.
 * Keys: Space/Enter flip · ←/→ navigate · 1 still learning · 2 mastered · S shuffle.
 */
export default function Flashcards({
  cards,
  statuses,
  cardReviews = {},
  onSetStatus,
  onEditCard,
  onResetStatuses,
  jumpFilter,
  onAskTutor,
}) {
  const [filter, setFilter] = useState('all');
  const [order, setOrder] = useState(() => cards.map((c) => c.id));
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editFront, setEditFront] = useState('');
  const [editBack, setEditBack] = useState('');
  const touchStartRef = useRef(null);

  // Re-sync order when the deck changes (e.g. regenerate/import).
  useEffect(() => {
    setOrder(cards.map((c) => c.id));
    setIndex(0);
    setFlipped(false);
  }, [cards]);

  // Apply filter requested from the interactive mastery bar.
  useEffect(() => {
    if (!jumpFilter?.filter) return;
    setFilter(jumpFilter.filter);
    setIndex(0);
    setFlipped(false);
  }, [jumpFilter]);

  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const visible = useMemo(
    () =>
      order
        .map((id) => byId.get(id))
        .filter(Boolean)
        .filter((c) => {
          const s = statuses[c.id];
          switch (filter) {
            case 'all':
              return true;
            case 'due':
              return isCardDue(cardReviews[c.id]);
            case 'unseen':
              return !s;
            default:
              return s === filter;
          }
        }),
    [order, byId, statuses, cardReviews, filter],
  );

  // Keep the index in range when filtering shrinks the list.
  useEffect(() => {
    if (index > visible.length - 1) setIndex(Math.max(0, visible.length - 1));
  }, [visible.length, index]);

  useEffect(() => {
    setEditing(false);
  }, [index, filter, cards]);

  const card = visible[index];
  const { mastered, learning } = useMemo(() => {
    let m = 0;
    let l = 0;
    cards.forEach((c) => {
      if (statuses[c.id] === 'mastered') m += 1;
      else if (statuses[c.id] === 'learning') l += 1;
    });
    return { mastered: m, learning: l };
  }, [cards, statuses]);
  const dueCount = useMemo(() => dueCardCount(cards, cardReviews), [cards, cardReviews]);

  const go = useCallback(
    (delta) => {
      if (!visible.length) return;
      setFlipped(false);
      setIndex((i) => (i + delta + visible.length) % visible.length);
    },
    [visible.length],
  );

  const mark = useCallback(
    (status) => {
      if (!card) return;
      const current = statuses[card.id];
      onSetStatus(card.id, current === status && filter !== 'due' ? null : status);
      // Auto-advance after rating, unless the filter will remove the card anyway.
      if (current !== status && filter === 'all') setTimeout(() => go(1), 180);
      else setFlipped(false);
    },
    [card, statuses, onSetStatus, filter, go],
  );

  const doShuffle = useCallback(() => {
    setOrder((o) => shuffle(o));
    setIndex(0);
    setFlipped(false);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[role="dialog"]')) return;
      if (e.key === ' ' || (e.key === 'Enter' && (tag !== 'BUTTON' || e.target.dataset.flashcard))) {
        // Space always flips; Enter flips unless another button has focus.
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(-1);
      } else if (e.key === '1') mark('learning');
      else if (e.key === '2') mark('mastered');
      else if (e.key.toLowerCase() === 's') doShuffle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, mark, doShuffle]);

  if (!cards.length) {
    return <div className="card p-10 text-center text-stone-500">No flashcards were generated for this set.</div>;
  }

  const status = card ? statuses[card.id] : null;
  const nextMasteredDays = card ? scheduleCardReview(cardReviews[card.id], 'mastered').intervalDays : 1;
  const nextLearningDays = card ? scheduleCardReview(cardReviews[card.id], 'learning').intervalDays : 1;

  const startEditing = () => {
    if (!card) return;
    setEditFront(card.front);
    setEditBack(card.back);
    setEditing(true);
  };

  const saveEdit = (e) => {
    e.preventDefault();
    const front = editFront.trim();
    const back = editBack.trim();
    if (!card || !front || !back) return;
    onEditCard?.(card.id, { front, back });
    setEditing(false);
  };

  return (
    <div className="mx-auto max-w-3xl">
      {/* Mastery header */}
      <div className="card mb-4 p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-semibold text-stone-900">
            Mastery <span className="font-normal tabular-nums text-stone-400">· {mastered}/{cards.length} cards</span>
          </span>
          <span className="flex gap-3 text-xs text-stone-500">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> {mastered} mastered
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> {learning} learning
            </span>
          </span>
        </div>
        <div className="flex h-2 w-full overflow-hidden rounded-full bg-stone-200" aria-hidden="true">
          <div className="bg-emerald-500 transition-all duration-500" style={{ width: `${(mastered / cards.length) * 100}%` }} />
          <div className="bg-amber-400 transition-all duration-500" style={{ width: `${(learning / cards.length) * 100}%` }} />
        </div>
        <ProgressBar value={mastered / cards.length} className="sr-only" label="Flashcard mastery" />
      </div>

      {/* Filters + tools */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 overflow-x-auto rounded-xl bg-stone-100 p-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className={`tab text-xs ${filter === f.id ? 'tab-active' : ''}`}
              onClick={() => {
                setFilter(f.id);
                setIndex(0);
                setFlipped(false);
              }}
            >
              {f.id === 'due' ? `${f.label} (${dueCount})` : f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <button className="btn-ghost btn-sm" onClick={doShuffle} title="Shuffle (S)">
            <Shuffle className="h-4 w-4" /> Shuffle
          </button>
          <button
            className="btn-ghost btn-sm"
            onClick={() => {
              setOrder(cards.map((c) => c.id));
              setIndex(0);
              setFlipped(false);
            }}
            title="Restore original order"
          >
            <ListRestart className="h-4 w-4" />
          </button>
          <button
            className="btn-ghost btn-sm"
            onClick={() => setConfirmReset(true)}
            title="Reset card statuses"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {card ? (
        <>
          {/* The card (or inline editor) */}
          {editing ? (
            <form className="card space-y-4 p-6 sm:p-7" onSubmit={saveEdit}>
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Edit flashcard</p>
                <button type="button" className="btn-ghost btn-sm p-1" onClick={() => setEditing(false)} aria-label="Cancel edit">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div>
                <label className="label" htmlFor="edit-card-front">
                  Front (Question / Term)
                </label>
                <textarea
                  id="edit-card-front"
                  rows={2}
                  className="input resize-y font-serif text-base"
                  value={editFront}
                  onChange={(e) => setEditFront(e.target.value)}
                  autoFocus
                />
              </div>
              <div>
                <label className="label" htmlFor="edit-card-back">
                  Back (Answer / Definition)
                </label>
                <textarea
                  id="edit-card-back"
                  rows={3}
                  className="input resize-y"
                  value={editBack}
                  onChange={(e) => setEditBack(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary btn-sm" disabled={!editFront.trim() || !editBack.trim()}>
                  <Check className="h-3.5 w-3.5" /> Save card
                </button>
              </div>
            </form>
          ) : (
            <div
              className="perspective"
              onTouchStart={(e) => {
                const t = e.changedTouches?.[0];
                if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
              }}
              onTouchEnd={(e) => {
                const start = touchStartRef.current;
                const t = e.changedTouches?.[0];
                touchStartRef.current = null;
                if (!start || !t) return;
                const dx = t.clientX - start.x;
                const dy = t.clientY - start.y;
                if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                  e.preventDefault();
                  go(dx < 0 ? 1 : -1);
                }
              }}
            >
              <button
                data-flashcard="true"
                onClick={() => setFlipped((f) => !f)}
                aria-label={flipped ? 'Showing answer. Click to show question.' : 'Showing question. Click to reveal answer.'}
                className="relative block h-[280px] w-full touch-pan-y text-left sm:h-[340px]"
              >
                <div
                  className={`preserve-3d relative h-full w-full transition-transform duration-500 ease-out ${flipped ? 'rotate-y-180' : ''}`}
                >
                  {/* Front */}
                  <div className="backface-hidden card absolute inset-0 flex flex-col p-5 sm:p-8">
                    <CardMeta index={index} total={visible.length} tag={card.tag} status={status} side="Question" />
                    <div className="flex flex-1 items-center justify-center overflow-y-auto">
                      <p className="text-center font-serif text-xl font-semibold leading-snug text-stone-900 sm:text-2xl">
                        {card.front}
                      </p>
                    </div>
                    <p className="text-center text-xs text-stone-400">
                      <span className="sm:hidden">Tap to flip · Swipe to navigate</span>
                      <span className="hidden sm:inline">Click or press Space to flip</span>
                    </p>
                  </div>
                  {/* Back */}
                  <div className="backface-hidden rotate-y-180 absolute inset-0 flex flex-col rounded-2xl border border-ink-200 bg-ink-50/70 p-5 shadow-card dark:border-ink-800 dark:bg-ink-950/75 dark:shadow-none sm:p-8">
                    <CardMeta index={index} total={visible.length} tag={card.tag} status={status} side="Answer" />
                    <div className="flex flex-1 items-center justify-center overflow-y-auto">
                      <p className="text-center text-base leading-relaxed text-stone-800 sm:text-lg">{card.back}</p>
                    </div>
                    <p className="text-center text-xs text-stone-400">How well did you know it?</p>
                  </div>
                </div>
              </button>
            </div>
          )}

          {/* Controls */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button className="btn-secondary px-3" onClick={() => go(-1)} aria-label="Previous card (Left arrow)">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex flex-1 justify-center gap-2">
              <button
                className={`btn flex-1 border sm:flex-none ${
                  status === 'learning'
                    ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/80 dark:bg-amber-950/70 dark:text-amber-200'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-amber-50 dark:border-stone-700 dark:bg-stone-800/90 dark:text-stone-200 dark:hover:border-amber-800 dark:hover:bg-amber-950/40'
                }`}
                onClick={() => mark('learning')}
                aria-pressed={status === 'learning'}
              >
                <CircleDashed className="h-4 w-4" />
                <span>Still learning</span>
                <span className="rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums dark:bg-white/10">
                  {nextLearningDays}d
                </span>
              </button>
              <button
                className={`btn flex-1 border sm:flex-none ${
                  status === 'mastered'
                    ? 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/80 dark:bg-emerald-950/70 dark:text-emerald-200'
                    : 'border-stone-300 bg-white text-stone-700 hover:bg-emerald-50 dark:border-stone-700 dark:bg-stone-800/90 dark:text-stone-200 dark:hover:border-emerald-800 dark:hover:bg-emerald-950/40'
                }`}
                onClick={() => mark('mastered')}
                aria-pressed={status === 'mastered'}
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Mastered</span>
                <span className="rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums dark:bg-white/10">
                  {nextMasteredDays}d
                </span>
              </button>
            </div>
            <button className="btn-secondary px-3" onClick={() => go(1)} aria-label="Next card (Right arrow)">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {onEditCard && !editing && (
              <button type="button" className="btn-ghost btn-sm" onClick={startEditing}>
                <Pencil className="h-3.5 w-3.5" /> Edit card
              </button>
            )}
            {onAskTutor && (
              <button
                type="button"
                className="btn-ghost btn-sm text-ink-700 hover:bg-ink-50"
                onClick={() =>
                  onAskTutor(
                    `Help me understand this flashcard and give a concise example:\n\nFront: ${card.front}\nBack: ${card.back}`,
                  )
                }
              >
                <MessagesSquare className="h-3.5 w-3.5" /> Ask Tutor about this
              </button>
            )}
          </div>
          <div className="mt-3 flex justify-center"><SourceReference reference={card.sourceRef} /></div>
        </>
      ) : filter === 'due' ? (
        <div className="card p-10 text-center">
          <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Sparkles className="h-5 w-5" />
          </span>
          <p className="font-serif text-xl font-semibold text-stone-900">All caught up!</p>
          <p className="mt-1 text-sm text-stone-500">Every card in this deck is scheduled for a future review.</p>
          <button
            type="button"
            className="btn-secondary btn-sm mt-4"
            onClick={() => {
              setFilter('all');
              setIndex(0);
            }}
          >
            Browse all {cards.length} cards
          </button>
        </div>
      ) : (
        <div className="card p-10 text-center">
          <p className="font-serif text-lg text-stone-800">No cards in this view.</p>
          <p className="mt-1 text-sm text-stone-500">
            {filter === 'learning' ? 'Nothing marked “Still learning” — nice work.' : 'Try another filter.'}
          </p>
        </div>
      )}

      <p className="mt-5 hidden items-center justify-center gap-2 text-xs text-stone-400 sm:flex">
        <Keyboard className="h-3.5 w-3.5" />
        <Kbd>Space</Kbd> flip · <Kbd>←</Kbd> <Kbd>→</Kbd> navigate · <Kbd>1</Kbd> still learning · <Kbd>2</Kbd> mastered ·{' '}
        <Kbd>S</Kbd> shuffle
      </p>

      <ConfirmModal
        open={confirmReset}
        title="Reset card statuses?"
        message="Clear all Mastered and Still learning marks (and spaced-repetition intervals) for this deck?"
        confirmLabel="Reset cards"
        danger
        onConfirm={onResetStatuses}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}

function CardMeta({ index, total, tag, status, side }) {
  return (
    <div className="mb-2 flex items-center justify-between text-xs">
      <span className="font-medium uppercase tracking-wide text-stone-400">
        {side} <span className="font-normal tabular-nums">· {index + 1}/{total}</span>
      </span>
      <span className="flex items-center gap-2">
        {tag && <span className="max-w-[160px] truncate rounded-md bg-stone-100/80 px-2 py-0.5 text-[11px] text-stone-400">{tag}</span>}
        {status === 'mastered' && <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">Mastered</span>}
        {status === 'learning' && <span className="rounded-md bg-amber-100 px-2 py-0.5 font-medium text-amber-800">Learning</span>}
      </span>
    </div>
  );
}

function Kbd({ children }) {
  return <kbd className="rounded border border-stone-300 bg-white px-1.5 py-0.5 font-sans text-[10px] text-stone-600">{children}</kbd>;
}
