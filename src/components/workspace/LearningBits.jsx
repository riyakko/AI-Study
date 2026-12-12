import { TrendingUp, TrendingDown, Minus, Target, Flag } from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import { learningProgress, pct } from '../../services/progress.js';

const LEVEL_STYLES = {
  stone: 'bg-stone-100 text-stone-600',
  rose: 'bg-rose-50 text-rose-700',
  amber: 'bg-amber-50 text-amber-800',
  ink: 'bg-ink-50 text-ink-700',
  green: 'bg-emerald-50 text-emerald-800',
};
const BAR_TONE = { stone: 'ink', rose: 'amber', amber: 'amber', ink: 'ink', green: 'green' };

export const barToneFor = (level) => BAR_TONE[level.tone] || 'ink';

export function LevelBadge({ level }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEVEL_STYLES[level.tone]}`}>{level.label}</span>;
}

/** "+20%" / "−10%" / "no change" pill. `delta` is a fraction (−1…1). */
export function DeltaBadge({ delta }) {
  if (delta === null || delta === undefined) return null;
  const points = Math.round(delta * 100);
  if (points === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-500">
        <Minus className="h-3 w-3" /> no change
      </span>
    );
  }
  const up = points > 0;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${up ? 'text-emerald-700' : 'text-rose-700'}`}>
      {up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
      {up ? '+' : '−'}
      {Math.abs(points)}%
    </span>
  );
}

/** Count of questions per difficulty as subtle chips. */
export function DifficultyMix({ questions }) {
  const counts = { easy: 0, medium: 0, hard: 0 };
  questions.forEach((q) => {
    counts[q.difficulty] = (counts[q.difficulty] || 0) + 1;
  });
  return (
    <span className="flex flex-wrap gap-1 text-[11px] text-stone-500">
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50/70 px-2 py-0.5 text-emerald-700 ring-1 ring-inset ring-emerald-200/70">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
        {counts.easy} easy
      </span>
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50/70 px-2 py-0.5 text-amber-800 ring-1 ring-inset ring-amber-200/70">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
        {counts.medium} medium
      </span>
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50/70 px-2 py-0.5 text-rose-700 ring-1 ring-inset ring-rose-200/70">
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden="true" />
        {counts.hard} hard
      </span>
    </span>
  );
}

/**
 * End-of-practice progress report: how far the learner has come across ALL
 * topics, what changed this session, and what to do next.
 * @param {object} props
 * @param {object} props.set  latest study set (already includes this session's attempts)
 * @param {object} props.before  learningProgress() snapshot taken when the session began
 * @param {object[]} props.results  per-topic results from this session
 */
export function ProgressReport({ set, before, results }) {
  const now = learningProgress(set);
  const sessionTotal = results.reduce((s, r) => s + r.total, 0);
  const sessionScore = results.reduce((s, r) => s + r.score, 0);
  const byDifficulty = { easy: [0, 0], medium: [0, 0], hard: [0, 0] };
  results.forEach((r) => Object.entries(r.byDifficulty || {}).forEach(([d, [c, t]]) => {
    byDifficulty[d][0] += c;
    byDifficulty[d][1] += t;
  }));
  const practicedIds = new Set(results.map((r) => r.topicId));
  const weakest = [...now.items].filter((i) => i.attempts > 0).sort((a, b) => a.score - b.score)[0];
  const untouched = now.items.find((i) => i.attempts === 0);
  const overallDelta = now.overall - before.overall;

  return (
    <section className="card overflow-hidden" aria-label="Learning progress report">
      <div className="border-b border-stone-200 bg-ink-50/50 px-5 py-4 sm:px-6">
        <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-ink-700">
          <Flag className="h-3.5 w-3.5" /> Progress report
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-serif text-4xl font-semibold text-stone-900">{pct(now.overall)}</p>
            <p className="text-sm text-stone-600">
              of “{set.title}” learned · {now.started}/{now.topicCount} topics started · {now.mastered} mastered
            </p>
          </div>
          <div className="text-right text-sm">
            <p className="text-stone-500">
              Before this session: <span className="font-semibold tabular-nums text-stone-800">{pct(before.overall)}</span>
            </p>
            <DeltaBadge delta={overallDelta} />
          </div>
        </div>
        <ProgressBar value={now.overall} size="md" className="mt-3" ariaLabel="Overall learning progress" />
      </div>

      <div className="px-5 py-4 sm:px-6">
        <p className="mb-3 text-sm text-stone-700">
          This session: <strong>{sessionScore}/{sessionTotal}</strong> correct ({pct(sessionTotal ? sessionScore / sessionTotal : 0)})
          {' · '}
          {Object.entries(byDifficulty)
            .filter(([, [, t]]) => t > 0)
            .map(([d, [c, t]]) => `${d} ${c}/${t}`)
            .join(' · ')}
        </p>

        <ul className="divide-y divide-stone-100">
          {now.items.map((item) => {
            const prev = before.items.find((b) => b.topicId === item.topicId);
            const practiced = practicedIds.has(item.topicId);
            return (
              <li key={item.topicId} className="py-3">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-sm ${practiced ? 'font-semibold text-stone-900' : 'text-stone-600'}`}>{item.title}</span>
                  <span className="flex items-center gap-3">
                    {practiced && <DeltaBadge delta={item.score - (prev?.score || 0)} />}
                    <LevelBadge level={item.level} />
                    <span className="w-10 text-right text-sm font-semibold tabular-nums text-stone-800">{item.attempts ? pct(item.score) : '—'}</span>
                  </span>
                </div>
                <ProgressBar value={item.score} size="sm" tone={barToneFor(item.level)} ariaLabel={`${item.title} progress`} />
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex items-start gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700">
          <Target className="mt-0.5 h-4 w-4 shrink-0 text-ink-600" />
          <p>
            {weakest && weakest.score < 0.7 ? (
              <>
                Next, revisit <strong>{weakest.title}</strong> ({pct(weakest.score)}).{' '}
              </>
            ) : null}
            {untouched ? (
              <>
                You haven’t started <strong>{untouched.title}</strong> yet.
              </>
            ) : weakest && weakest.score >= 0.7 ? (
              <>All topics are in good shape — keep them fresh with another round on the lowest score, <strong>{weakest.title}</strong>.</>
            ) : null}
          </p>
        </div>
      </div>
    </section>
  );
}
