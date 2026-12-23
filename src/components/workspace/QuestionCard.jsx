import { useEffect } from 'react';
import { CheckCircle2, XCircle, ArrowRight, Flag, MessagesSquare } from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import SourceReference from '../common/SourceReference.jsx';

const DIFFICULTY_STYLES = {
  easy: {
    pill: 'bg-emerald-50/90 text-emerald-700 ring-emerald-200/80',
    dot: 'bg-emerald-500',
  },
  medium: {
    pill: 'bg-amber-50/90 text-amber-800 ring-amber-200/80',
    dot: 'bg-amber-500',
  },
  hard: {
    pill: 'bg-rose-50/90 text-rose-700 ring-rose-200/80',
    dot: 'bg-rose-500',
  },
};

export function DifficultyBadge({ difficulty }) {
  if (!difficulty) return null;
  const style = DIFFICULTY_STYLES[difficulty] || DIFFICULTY_STYLES.medium;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ring-1 ring-inset ${style.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {difficulty}
    </span>
  );
}

/**
 * One multiple-choice / true-false question with instant feedback.
 * Keys: 1–4 or A–D choose · T / F for True/False · Enter → next.
 *
 * @param {object} props
 * @param {{question:string,options:string[],answerIndex:number,explanation?:string,difficulty?:string}} props.q
 * @param {number|undefined} props.chosen  index the learner picked (undefined = unanswered)
 * @param {(i:number)=>void} props.onChoose
 * @param {()=>void} props.onNext
 * @param {string} props.nextLabel
 * @param {number} props.index   zero-based position
 * @param {number} props.total
 * @param {string} [props.eyebrow]  small label above the progress bar (e.g. topic name)
 * @param {number} [props.score]
 * @param {boolean} [props.flagged]
 * @param {()=>void} [props.onToggleFlag]
 * @param {(prompt:string)=>void} [props.onAskTutor]
 */
function buildQuestionTutorPrompt(q, chosen) {
  const letters = q.options.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n');
  const lines = [`Walk me through this question and explain why the right answer is correct:`, ``, q.question, letters];
  if (chosen !== undefined) {
    lines.push(``, `My choice: ${String.fromCharCode(65 + chosen)}. ${q.options[chosen]}`);
    lines.push(`Correct answer: ${String.fromCharCode(65 + q.answerIndex)}. ${q.options[q.answerIndex]}`);
  }
  return lines.join('\n');
}
export default function QuestionCard({
  q,
  chosen,
  onChoose,
  onNext,
  nextLabel,
  index,
  total,
  eyebrow,
  score,
  flagged = false,
  onToggleFlag,
  onAskTutor,
}) {
  const answered = chosen !== undefined;
  const isTrueFalse = q.options.length === 2 && /^true$/i.test(q.options[0]) && /^false$/i.test(q.options[1]);

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (e.key === 'Enter' && answered) {
        e.preventDefault();
        onNext();
        return;
      }
      if (answered) return;
      let idx = '1234'.indexOf(k) !== -1 ? Number(k) - 1 : 'abcd'.indexOf(k);
      if (isTrueFalse && k === 't') idx = 0;
      if (isTrueFalse && k === 'f') idx = 1;
      if (idx >= 0 && idx < q.options.length) onChoose(idx);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, isTrueFalse, q, onChoose, onNext]);

  return (
    <div className="card p-5 sm:p-7">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="min-w-0 truncate font-medium uppercase tracking-wide text-stone-400">
          {eyebrow ? `${eyebrow} · ` : ''}Question{' '}
          <span className="tabular-nums text-stone-500">
            {index + 1}/{total}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <DifficultyBadge difficulty={q.difficulty} />
          {score !== undefined && (
            <span className="rounded-md bg-stone-100/80 px-2 py-0.5 text-[11px] font-medium tabular-nums text-stone-500">
              Score {score}
            </span>
          )}
          {onToggleFlag && (
            <button
              type="button"
              onClick={onToggleFlag}
              aria-pressed={flagged}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                flagged
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-stone-200 bg-white text-stone-500 hover:border-stone-300 hover:text-stone-800'
              }`}
              title={flagged ? 'Remove review flag' : 'Flag for review'}
            >
              <Flag className={`h-3 w-3 ${flagged ? 'fill-amber-400 text-amber-600' : ''}`} />
              {flagged ? 'Flagged' : 'Flag for review'}
            </button>
          )}
        </span>
      </div>
      <ProgressBar value={(index + (answered ? 1 : 0)) / total} size="sm" className="mb-5" ariaLabel="Question progress" />

      <h3 className="mb-5 font-serif text-xl font-semibold leading-snug">{q.question}</h3>
      <div className="-mt-3 mb-4"><SourceReference reference={q.sourceRef} /></div>

      <div className={isTrueFalse ? 'grid gap-2.5 sm:grid-cols-2' : 'space-y-2.5'} role="radiogroup" aria-label="Answer options">
        {q.options.map((opt, i) => {
          const isCorrect = i === q.answerIndex;
          const isChosen = i === chosen;
          let cls = 'border-stone-200 bg-white hover:border-ink-300 hover:bg-ink-50/40';
          let keyCls = 'border-stone-300 bg-stone-50 text-stone-600';
          if (answered) {
            if (isCorrect) {
              cls = 'border-emerald-400 bg-emerald-50/90 text-emerald-950 ring-1 ring-emerald-300';
              keyCls = 'border-emerald-600 bg-emerald-600 text-white';
            } else if (isChosen) {
              cls = 'border-rose-400 bg-rose-50/90 text-rose-950 ring-1 ring-rose-300';
              keyCls = 'border-rose-600 bg-rose-600 text-white';
            } else {
              cls = 'border-stone-200 bg-stone-50/50 text-stone-500 opacity-60';
              keyCls = 'border-stone-200 bg-stone-100 text-stone-400';
            }
          }
          const letter = isTrueFalse ? opt[0].toUpperCase() : String.fromCharCode(65 + i);
          return (
            <button
              key={i}
              role="radio"
              aria-checked={isChosen}
              disabled={answered}
              onClick={() => onChoose(i)}
              className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all disabled:cursor-default ${cls}`}
            >
              <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold ${keyCls}`}>
                {letter}
              </span>
              <span className="flex-1 leading-relaxed">{opt}</span>
              {answered && (
                <span className="flex shrink-0 items-center gap-1.5">
                  {isChosen && (
                    <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-current/15">
                      Your choice
                    </span>
                  )}
                  {isCorrect && <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Correct answer" />}
                  {isChosen && !isCorrect && <XCircle className="h-4 w-4 text-rose-600" aria-label="Incorrect answer" />}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {answered && (
        <div
          className={`mt-5 rounded-xl border p-4 text-sm ${
            chosen === q.answerIndex ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/70'
          }`}
          aria-live="polite"
        >
          <p className="font-semibold text-stone-900">
            {chosen === q.answerIndex
              ? 'Correct!'
              : `Not quite — the correct answer is ${isTrueFalse ? q.options[q.answerIndex] : String.fromCharCode(65 + q.answerIndex)}.`}
          </p>
          {q.explanation && <p className="mt-1 leading-relaxed text-stone-700">{q.explanation}</p>}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <p className="hidden text-xs text-stone-400 sm:block">Keys: {isTrueFalse ? 'T / F' : '1–4'} to answer · Enter for next</p>
          {onAskTutor && (
            <button
              type="button"
              className="btn-ghost btn-sm text-ink-700 hover:bg-ink-50"
              onClick={() => onAskTutor(buildQuestionTutorPrompt(q, chosen))}
            >
              <MessagesSquare className="h-3.5 w-3.5" /> Ask Tutor about this
            </button>
          )}
        </div>
        <button className="btn-primary ml-auto" disabled={!answered} onClick={onNext}>
          {nextLabel} <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
