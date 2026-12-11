import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle, ArrowRight, RotateCcw, Trophy, ListChecks, PenLine, Lightbulb, Eye } from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import { isAnswerCorrect, shuffle } from '../../services/textUtils.js';
import { pct } from '../../services/progress.js';

/** Practice: multiple-choice quiz + fill-in-the-blank active recall. */
export default function PracticeQuiz({ quiz, cloze, progress, onQuizFinished, onClozeResult, onResetCloze }) {
  const [mode, setMode] = useState(quiz.length ? 'mcq' : 'cloze');
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex gap-1 rounded-xl bg-stone-100 p-1" role="tablist" aria-label="Practice mode">
        <button role="tab" aria-selected={mode === 'mcq'} className={`tab flex-1 justify-center ${mode === 'mcq' ? 'tab-active' : ''}`} onClick={() => setMode('mcq')}>
          <ListChecks className="h-4 w-4" /> Multiple choice <span className="text-xs text-stone-400">({quiz.length})</span>
        </button>
        <button role="tab" aria-selected={mode === 'cloze'} className={`tab flex-1 justify-center ${mode === 'cloze' ? 'tab-active' : ''}`} onClick={() => setMode('cloze')}>
          <PenLine className="h-4 w-4" /> Active recall <span className="text-xs text-stone-400">({cloze.length})</span>
        </button>
      </div>
      {mode === 'mcq' ? (
        <McqQuiz quiz={quiz} attempts={progress.quizAttempts} onFinished={onQuizFinished} />
      ) : (
        <ClozeRecall items={cloze} results={progress.cloze} onResult={onClozeResult} onReset={onResetCloze} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Multiple choice                                                          */
/* ------------------------------------------------------------------------ */

function McqQuiz({ quiz, attempts, onFinished }) {
  const [round, setRound] = useState(0); // bump to restart with a new order
  const [onlyMissed, setOnlyMissed] = useState(null); // array of ids for "retry missed"
  const questions = useMemo(() => {
    const base = onlyMissed ? quiz.filter((q) => onlyMissed.includes(q.id)) : quiz;
    return round === 0 ? base : shuffle(base);
  }, [quiz, round, onlyMissed]);

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({}); // id → chosen index
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    setIndex(0);
    setAnswers({});
    setFinished(false);
  }, [questions]);

  const q = questions[index];
  const chosen = q ? answers[q.id] : undefined;
  const answered = chosen !== undefined;
  const score = questions.filter((x) => answers[x.id] === x.answerIndex).length;

  // Keyboard: 1–4 / A–D choose, Enter → next.
  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || finished || !q) return;
      const k = e.key.toLowerCase();
      const idx = '1234'.indexOf(k) !== -1 ? Number(k) - 1 : 'abcd'.indexOf(k);
      if (idx >= 0 && idx < q.options.length && !answered) choose(idx);
      else if (e.key === 'Enter' && answered) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!quiz.length) return <Empty text="No multiple-choice questions were generated for this set." />;

  function choose(i) {
    if (answered) return;
    setAnswers((a) => ({ ...a, [q.id]: i }));
  }

  function next() {
    if (index < questions.length - 1) setIndex(index + 1);
    else {
      setFinished(true);
      onFinished({ score, total: questions.length, answers, full: !onlyMissed });
    }
  }

  if (finished) {
    const missed = questions.filter((x) => answers[x.id] !== x.answerIndex);
    const best = attempts.reduce((b, a) => Math.max(b, a.total ? a.score / a.total : 0), 0);
    return (
      <div className="space-y-4">
        <div className="card p-6 text-center sm:p-8">
          <Trophy className={`mx-auto mb-3 h-10 w-10 ${score / questions.length >= 0.8 ? 'text-amber-500' : 'text-stone-300'}`} />
          <p className="font-serif text-4xl font-semibold text-stone-900">
            {score}/{questions.length}
          </p>
          <p className="mt-1 text-stone-600">
            {score === questions.length ? 'Perfect score!' : score / questions.length >= 0.7 ? 'Solid — review the misses below.' : 'Keep going — focus on the misses below.'}
          </p>
          <p className="mt-2 text-xs text-stone-500">
            Best: {pct(best)} · Attempts: {attempts.length}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {missed.length > 0 && (
              <button className="btn-primary" onClick={() => { setOnlyMissed(missed.map((m) => m.id)); setRound((r) => r + 1); }}>
                <RotateCcw className="h-4 w-4" /> Retry {missed.length} missed
              </button>
            )}
            <button className="btn-secondary" onClick={() => { setOnlyMissed(null); setRound((r) => r + 1); }}>
              New attempt (shuffled)
            </button>
          </div>
        </div>
        {missed.length > 0 && (
          <div className="card divide-y divide-stone-100">
            <h3 className="px-5 py-3 text-base font-semibold">Review</h3>
            {missed.map((m) => (
              <div key={m.id} className="px-5 py-4 text-sm">
                <p className="font-medium text-stone-900">{m.question}</p>
                <p className="mt-1 text-rose-700">
                  <XCircle className="mr-1 inline h-3.5 w-3.5" />
                  Your answer: {m.options[answers[m.id]] ?? '—'}
                </p>
                <p className="text-emerald-700">
                  <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                  Correct: {m.options[m.answerIndex]}
                </p>
                {m.explanation && <p className="mt-1 text-stone-500">{m.explanation}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="card p-5 sm:p-7">
      <div className="mb-4 flex items-center justify-between text-xs text-stone-500">
        <span className="font-medium uppercase tracking-wide">
          Question {index + 1} of {questions.length}
          {onlyMissed && ' · retrying missed'}
        </span>
        <span className="tabular-nums">Score {score}</span>
      </div>
      <ProgressBar value={(index + (answered ? 1 : 0)) / questions.length} size="sm" className="mb-5" />

      <h3 className="mb-5 font-serif text-xl font-semibold leading-snug">{q.question}</h3>

      <div className="space-y-2.5" role="radiogroup" aria-label="Answer options">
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
              onClick={() => choose(i)}
              className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors disabled:cursor-default ${cls}`}
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-current/20 text-[11px] font-semibold opacity-70">
                {String.fromCharCode(65 + i)}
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
          <p className="font-semibold text-stone-900">{chosen === q.answerIndex ? 'Correct!' : `Not quite — the answer is ${String.fromCharCode(65 + q.answerIndex)}.`}</p>
          {q.explanation && <p className="mt-1 text-stone-700">{q.explanation}</p>}
        </div>
      )}

      <div className="mt-5 flex items-center justify-between">
        <p className="hidden text-xs text-stone-400 sm:block">Keys: 1–4 to answer · Enter for next</p>
        <button className="btn-primary ml-auto" disabled={!answered} onClick={next}>
          {index < questions.length - 1 ? 'Next question' : 'See results'} <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Active recall (cloze)                                                    */
/* ------------------------------------------------------------------------ */

function ClozeRecall({ items, results, onResult, onReset }) {
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState('');
  const [state, setState] = useState(null); // null | 'correct' | 'wrong' | 'revealed'
  const [showHint, setShowHint] = useState(false);

  const item = items[index];
  const correctCount = items.filter((c) => results[c.id]?.correct).length;

  useEffect(() => {
    setValue('');
    setState(null);
    setShowHint(false);
  }, [index]);

  if (!items.length) return <Empty text="No recall items were generated for this set." />;

  const [before, after] = item.sentence.split('_____');

  const check = (e) => {
    e.preventDefault();
    if (state) {
      setIndex((i) => (i + 1) % items.length);
      return;
    }
    if (!value.trim()) return;
    const ok = isAnswerCorrect(value, item.answer);
    setState(ok ? 'correct' : 'wrong');
    onResult(item.id, ok);
  };

  const reveal = () => {
    setState('revealed');
    onResult(item.id, false);
  };

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-stone-800">
            Recall score <span className="tabular-nums text-stone-500">· {correctCount}/{items.length} correct</span>
          </span>
          <button className="btn-ghost btn-sm" onClick={() => { if (window.confirm('Clear your recall results?')) { onReset(); setIndex(0); } }}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
        <ProgressBar value={correctCount / items.length} tone="green" size="sm" className="mt-2" />
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Jump to item">
          {items.map((c, i) => {
            const r = results[c.id];
            return (
              <button
                key={c.id}
                onClick={() => setIndex(i)}
                aria-label={`Item ${i + 1}${r ? (r.correct ? ', correct' : ', needs review') : ''}`}
                className={`h-7 w-7 rounded-md text-xs font-medium tabular-nums ring-1 ${
                  i === index ? 'ring-2 ring-ink-500' : 'ring-stone-200'
                } ${r?.correct ? 'bg-emerald-100 text-emerald-800' : r ? 'bg-rose-100 text-rose-800' : 'bg-white text-stone-500'}`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      <form className="card p-5 sm:p-7" onSubmit={check}>
        <p className="mb-4 text-xs font-medium uppercase tracking-wide text-stone-500">
          Fill in the blank · {index + 1} of {items.length}
        </p>
        <p className="font-serif text-xl leading-relaxed text-stone-900">
          {before}
          <span
            className={`mx-1 inline-block min-w-[5rem] border-b-2 px-1 text-center font-sans font-semibold ${
              state === 'correct' ? 'border-emerald-500 text-emerald-700' : state ? 'border-rose-400 text-rose-700' : 'border-ink-400 text-ink-700'
            }`}
          >
            {state ? item.answer : ' '}
          </span>
          {after}
        </p>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="cloze-answer" className="sr-only">
            Your answer
          </label>
          <input
            id="cloze-answer"
            className="input flex-1"
            placeholder="Type the missing word or phrase…"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={Boolean(state)}
            autoComplete="off"
            autoFocus
          />
          <button type="submit" className="btn-primary" disabled={!state && !value.trim()}>
            {state ? (
              <>
                Next <ArrowRight className="h-4 w-4" />
              </>
            ) : (
              'Check'
            )}
          </button>
        </div>

        {!state && (
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn-ghost btn-sm" onClick={() => setShowHint(true)} disabled={showHint}>
              <Lightbulb className="h-3.5 w-3.5" /> {showHint ? item.hint : 'Hint'}
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={reveal}>
              <Eye className="h-3.5 w-3.5" /> Reveal
            </button>
          </div>
        )}

        {state && (
          <p
            className={`mt-4 rounded-xl border p-3 text-sm ${
              state === 'correct' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
            aria-live="polite"
          >
            {state === 'correct'
              ? 'Correct — nice recall.'
              : state === 'revealed'
                ? `The answer is “${item.answer}”. This item is marked for review.`
                : `You wrote “${value}”. The answer is “${item.answer}”.`}
          </p>
        )}
      </form>
    </div>
  );
}

function Empty({ text }) {
  return <div className="card p-10 text-center text-stone-500">{text}</div>;
}
