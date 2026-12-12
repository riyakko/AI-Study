import { useEffect } from 'react';
import { CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';

const DIFFICULTY_STYLES = {
  easy: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  medium: 'bg-amber-50 text-amber-800 ring-amber-200',
  hard: 'bg-rose-50 text-rose-800 ring-rose-200',
};

export function DifficultyBadge({ difficulty }) {
  if (!difficulty) return null;
  return (
    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold capitalize ring-1 ${DIFFICULTY_STYLES[difficulty] || DIFFICULTY_STYLES.medium}`}>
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
 */
export default function QuestionCard({ q, chosen, onChoose, onNext, nextLabel, index, total, eyebrow, score }) {
  const answered = chosen !== undefined;
  const isTrueFalse = q.options.length === 2 && /^true$/i.test(q.options[0]) && /^false$/i.test(q.options[1]);

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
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
      <div className="mb-4 flex items-center justify-between gap-3 text-xs text-stone-500">
        <span className="min-w-0 truncate font-medium uppercase tracking-wide">
          {eyebrow ? `${eyebrow} · ` : ''}Question {index + 1} of {total}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <DifficultyBadge difficulty={q.difficulty} />
          {score !== undefined && <span className="tabular-nums">Score {score}</span>}
        </span>
      </div>
      <ProgressBar value={(index + (answered ? 1 : 0)) / total} size="sm" className="mb-5" ariaLabel="Question progress" />

      <h3 className="mb-5 font-serif text-xl font-semibold leading-snug">{q.question}</h3>

      <div className={isTrueFalse ? 'grid gap-2.5 sm:grid-cols-2' : 'space-y-2.5'} role="radiogroup" aria-label="Answer options">
        {q.options.map((opt, i) => {
          const isCorrect = i === q.answerIndex;
          const isChosen = i === chosen;
          let cls = 'border-stone-200 bg-white hover:border-ink-300 hover:bg-ink-50/40';
          if (answered) {
            if (isCorrect) cls = 'border-emerald-300 bg-emerald-50 text-emerald-900';
            else if (isChosen) cls = 'border-rose-300 bg-rose-50 text-rose-900';
            else cls = 'border-stone-200 bg-white opacity-60';
          }
          return (
            <button
              key={i}
              role="radio"
              aria-checked={isChosen}
              disabled={answered}
              onClick={() => onChoose(i)}
              className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors disabled:cursor-default ${cls}`}
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-current/20 text-[11px] font-semibold opacity-70">
                {isTrueFalse ? opt[0].toUpperCase() : String.fromCharCode(65 + i)}
              </span>
              <span className="flex-1">{opt}</span>
              {answered && isCorrect && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />}
              {answered && isChosen && !isCorrect && <XCircle className="h-4 w-4 shrink-0 text-rose-600" />}
            </button>
          );
        })}
      </div>

      {answered && (
        <div
          className={`mt-5 rounded-xl border p-4 text-sm ${chosen === q.answerIndex ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/60'}`}
          aria-live="polite"
        >
          <p className="font-semibold text-stone-900">
            {chosen === q.answerIndex ? 'Correct!' : `Not quite — the answer is ${isTrueFalse ? q.options[q.answerIndex] : String.fromCharCode(65 + q.answerIndex)}.`}
          </p>
          {q.explanation && <p className="mt-1 text-stone-700">{q.explanation}</p>}
        </div>
      )}

      <div className="mt-5 flex items-center justify-between">
        <p className="hidden text-xs text-stone-400 sm:block">Keys: {isTrueFalse ? 'T / F' : '1–4'} to answer · Enter for next</p>
        <button className="btn-primary ml-auto" disabled={!answered} onClick={onNext}>
          {nextLabel} <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
