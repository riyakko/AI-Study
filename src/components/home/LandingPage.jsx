import { useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  Layers,
  GraduationCap,
  MessagesSquare,
  Plus,
  Library,
  Sparkles,
  FileText,
  Clock,
  Play,
} from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import { computeProgress, dueCardCount, pct, timeAgo } from '../../services/progress.js';

const FEATURES = [
  {
    icon: BookOpen,
    title: 'Structured Study Guides',
    desc: 'Executive summaries, outlines, and searchable glossaries with verbatim page & slide citations.',
  },
  {
    icon: Layers,
    title: '3D Spaced-Repetition Cards',
    desc: 'Flip flashcards with keyboard shortcuts, inline editing, and SM-2 review scheduling.',
  },
  {
    icon: GraduationCap,
    title: 'Topic Mastery & Quizzes',
    desc: 'Mixed-difficulty topic banks, active-recall fill-in-the-blank, and 14-day mastery trends.',
  },
  {
    icon: MessagesSquare,
    title: 'Grounded Study Tutor',
    desc: 'Ask questions or drill weak spots with a tutor grounded strictly in your uploaded material.',
  },
];

/**
 * Startup landing page for Parallax: clear entry actions (Start learning,
 * Add new study set, Study sets), recent-set resume strip, and feature overview.
 */
export default function LandingPage({ sets, onStartLearning, onAddNew, onOpenLibrary, onSelectSet }) {
  const recentSets = useMemo(
    () =>
      [...sets]
        .sort((a, b) => b.lastStudiedAt.localeCompare(a.lastStudiedAt))
        .slice(0, 3)
        .map((set) => ({
          set,
          progress: computeProgress(set),
          due: dueCardCount(set.reviewer.flashcards, set.progress.cardReviews),
        })),
    [sets],
  );

  const latest = recentSets[0]?.set || null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-16">
      {/* Hero */}
      <section className="animate-fade-up relative overflow-hidden rounded-3xl border border-stone-200/90 bg-white px-6 py-10 shadow-card dark:border-stone-800 dark:bg-stone-900/90 dark:shadow-none sm:px-10 sm:py-14">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-ink-100/70 blur-3xl dark:bg-ink-900/35"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-amber-100/50 blur-3xl dark:bg-ink-950/60"
          aria-hidden="true"
        />

        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink-200/80 bg-ink-50/90 px-3 py-1 text-xs font-semibold text-ink-700 dark:border-ink-800 dark:bg-ink-950/80 dark:text-ink-300">
            <Sparkles className="h-3.5 w-3.5" /> Parallax · AI Study Companion
          </span>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.12] tracking-tight text-stone-900 dark:text-stone-100 sm:text-5xl">
            See your notes from every angle.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600 dark:text-stone-400 sm:text-lg">
            Turn lecture slides, PDFs, documents, and notes into structured study guides, spaced-repetition flashcards,
            topic-by-topic quizzes, and a grounded tutor—right in your browser.
          </p>

          <div className="mt-7 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              className="btn-primary w-full px-5 py-3 text-sm sm:w-auto sm:text-base"
              onClick={onStartLearning}
            >
              <Play className="h-4 w-4" />
              {latest ? 'Start learning' : 'Start learning'}
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              className="btn-secondary w-full px-5 py-3 text-sm sm:w-auto sm:text-base"
              onClick={onAddNew}
            >
              <Plus className="h-4 w-4" />
              Add new study set
            </button>

            {sets.length > 0 && (
              <button
                type="button"
                className="btn-ghost w-full px-4 py-3 text-sm sm:w-auto sm:text-base"
                onClick={onOpenLibrary}
              >
                <Library className="h-4 w-4" />
                Study sets
                <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-xs font-semibold tabular-nums text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                  {sets.length}
                </span>
              </button>
            )}
          </div>

          {latest && (
            <p className="mt-4 flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
              <Clock className="h-3.5 w-3.5" />
              Start learning resumes <span className="font-medium text-stone-700 dark:text-stone-200">“{latest.title}”</span>
            </p>
          )}
        </div>
      </section>

      {/* Continue studying strip when user has sets */}
      {recentSets.length > 0 && (
        <section className="animate-fade-up stagger-1 mt-10">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-100">Continue studying</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">Pick up right where you left off</p>
            </div>
            <button type="button" className="btn-ghost btn-sm text-ink-700 dark:text-ink-300" onClick={onOpenLibrary}>
              View all {sets.length} study sets <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {recentSets.map(({ set, progress, due }, i) => (
              <button
                key={set.id}
                type="button"
                onClick={() => onSelectSet(set.id)}
                className={`card-interactive animate-fade-up stagger-${i + 1} flex flex-col justify-between p-5 text-left`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-50 text-ink-700 dark:bg-ink-950/80 dark:text-ink-300">
                      <FileText className="h-4 w-4" />
                    </span>
                    <span className="text-xs text-stone-400">{timeAgo(set.lastStudiedAt)}</span>
                  </div>
                  <h3 className="mt-3 line-clamp-2 font-serif text-lg font-semibold leading-snug text-stone-900 dark:text-stone-100">
                    {set.title}
                  </h3>
                  <p className="mt-1 truncate text-xs text-stone-500 dark:text-stone-400">
                    {set.reviewer.flashcards.length} cards · {set.reviewer.topics?.length || 0} topics
                    {due > 0 ? ` · ${due} due` : ''}
                  </p>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="text-stone-500 dark:text-stone-400">Overall mastery</span>
                    <span className="font-semibold tabular-nums text-stone-800 dark:text-stone-200">{pct(progress.overall)}</span>
                  </div>
                  <ProgressBar value={progress.overall} size="sm" ariaLabel={`${set.title} mastery`} />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Feature pillars */}
      <section className="mt-10">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, desc }, i) => (
            <div key={title} className={`card animate-fade-up stagger-${i + 2} p-5`}>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink-50 text-ink-700 dark:bg-ink-950/80 dark:text-ink-300">
                <Icon className="h-4 w-4" />
              </span>
              <h3 className="mt-3 font-sans text-sm font-semibold text-stone-900 dark:text-stone-100">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-500 dark:text-stone-400">{desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
