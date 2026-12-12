import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Trophy,
  ListChecks,
  PenLine,
  Lightbulb,
  Eye,
  Flag,
  MessagesSquare,
  ClipboardCheck,
} from 'lucide-react';
import ProgressBar from '../common/ProgressBar.jsx';
import QuestionCard from './QuestionCard.jsx';
import SourceReference from '../common/SourceReference.jsx';
import { isAnswerCorrect, shuffle } from '../../services/textUtils.js';
import { pct } from '../../services/progress.js';

/** Practice: multiple-choice quiz + fill-in-the-blank active recall. */
export default function PracticeQuiz({
  quiz,
  cloze,
  progress,
  onQuizFinished,
  onClozeResult,
  onResetCloze,
  jumpRequest,
  onConsumeJump,
  onSubModeChange,
  onAskTutor,
}) {
  const [mode, setMode] = useState(() => jumpRequest?.subMode || (quiz.length ? 'mcq' : 'cloze'));

  useEffect(() => {
    if (!jumpRequest?.subMode) return;
    setMode(jumpRequest.subMode);
  }, [jumpRequest]);

  useEffect(() => {
    onSubModeChange?.(mode);
  }, [mode, onSubModeChange]);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex gap-1 rounded-xl bg-stone-100 p-1" role="tablist" aria-label="Practice mode">
        <button
          role="tab"
          aria-selected={mode === 'mcq'}
          className={`tab flex-1 justify-center ${mode === 'mcq' ? 'tab-active' : ''}`}
          onClick={() => setMode('mcq')}
        >
          <ListChecks className="h-4 w-4" /> Mixed quiz{' '}
          <span className="text-xs font-normal text-stone-400">({quiz.length})</span>
        </button>
        <button
          role="tab"
          aria-selected={mode === 'cloze'}
          className={`tab flex-1 justify-center ${mode === 'cloze' ? 'tab-active' : ''}`}
          onClick={() => setMode('cloze')}
        >
          <PenLine className="h-4 w-4" /> Active recall{' '}
          <span className="text-xs font-normal text-stone-400">({cloze.length})</span>
        </button>
      </div>
      {mode === 'mcq' ? (
        <McqQuiz
          quiz={quiz}
          attempts={progress.quizAttempts}
          savedAnswers={progress.quizAnswers}
          onFinished={onQuizFinished}
          jumpRequest={jumpRequest}
          onConsumeJump={onConsumeJump}
          onAskTutor={onAskTutor}
        />
      ) : (
        <ClozeRecall
          items={cloze}
          results={progress.cloze}
          onResult={onClozeResult}
          onReset={onResetCloze}
          jumpRequest={jumpRequest}
          onConsumeJump={onConsumeJump}
          onAskTutor={onAskTutor}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Multiple choice                                                          */
/* ------------------------------------------------------------------------ */

function McqQuiz({ quiz, attempts, savedAnswers, onFinished, jumpRequest, onConsumeJump, onAskTutor }) {
  const [round, setRound] = useState(0); // bump to restart with a new order
  const [onlyIds, setOnlyIds] = useState(null); // array of ids for targeted retry
  const [flagged, setFlagged] = useState({}); // id → true
  const [reviewFilter, setReviewFilter] = useState('review'); // 'review' | 'missed' | 'flagged' | 'all'
  const handledJumpRef = useRef(null);

  // Jump straight to previously missed questions when clicked from the Mastery bar.
  useEffect(() => {
    if (!jumpRequest?.nonce || jumpRequest.nonce === handledJumpRef.current) return;
    if (jumpRequest.subMode !== 'mcq' || !jumpRequest.focusMissed) return;
    handledJumpRef.current = jumpRequest.nonce;
    const prevMissed = quiz
      .filter((q) => savedAnswers?.[q.id] !== undefined && savedAnswers[q.id] !== q.answerIndex)
      .map((q) => q.id);
    if (prevMissed.length > 0) {
      setOnlyIds(prevMissed);
      setRound((r) => r + 1);
    } else {
      setOnlyIds(null);
    }
    onConsumeJump?.();
  }, [jumpRequest, quiz, savedAnswers, onConsumeJump]);

  const questions = useMemo(() => {
    const base = onlyIds ? quiz.filter((q) => onlyIds.includes(q.id)) : quiz;
    return round === 0 ? base : shuffle(base);
  }, [quiz, round, onlyIds]);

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

  const toggleFlag = (id) =>
    setFlagged((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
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
      onFinished({ score, total: questions.length, answers, full: !onlyIds });
    }
  }

  if (finished) {
    const missed = questions.filter((x) => answers[x.id] !== x.answerIndex);
    const flaggedItems = questions.filter((x) => flagged[x.id]);
    const retryIds = Array.from(new Set([...missed.map((m) => m.id), ...flaggedItems.map((f) => f.id)]));
    const best = attempts.reduce((b, a) => Math.max(b, a.total ? a.score / a.total : 0), 0);

    const reviewItems = questions.filter((item) => {
      const isMissed = answers[item.id] !== item.answerIndex;
      const isFlagged = Boolean(flagged[item.id]);
      if (reviewFilter === 'missed') return isMissed;
      if (reviewFilter === 'flagged') return isFlagged;
      if (reviewFilter === 'review') return isMissed || isFlagged;
      return true;
    });

    const retryLabel =
      missed.length > 0 && flaggedItems.length > 0
        ? `Retry ${retryIds.length} missed & flagged`
        : flaggedItems.length > 0
          ? `Retry ${flaggedItems.length} flagged`
          : `Retry ${missed.length} missed`;

    return (
      <div className="space-y-4">
        <div className="card p-6 text-center sm:p-8">
          <Trophy className={`mx-auto mb-3 h-10 w-10 ${score / questions.length >= 0.8 ? 'text-amber-500' : 'text-stone-300'}`} />
          <p className="font-serif text-4xl font-semibold text-stone-900">
            {score}/{questions.length}
          </p>
          <p className="mt-1 text-stone-600">
            {score === questions.length
              ? flaggedItems.length
                ? 'Perfect score! Review your flagged items below.'
                : 'Perfect score!'
              : score / questions.length >= 0.7
                ? 'Solid — review any missed or flagged items below.'
                : 'Keep going — focus on the missed and flagged items below.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="pill">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {score} correct
            </span>
            <span className="pill">
              <XCircle className="h-3.5 w-3.5 text-rose-600" /> {missed.length} missed
            </span>
            <span className="pill">
              <Flag className="h-3.5 w-3.5 text-amber-600" /> {flaggedItems.length} flagged
            </span>
          </div>
          <p className="mt-2.5 text-xs text-stone-400">
            Best: {pct(best)} · Attempts: {attempts.length}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {retryIds.length > 0 && (
              <button
                className="btn-primary"
                onClick={() => {
                  setOnlyIds(retryIds);
                  setRound((r) => r + 1);
                }}
              >
                <RotateCcw className="h-4 w-4" /> {retryLabel}
              </button>
            )}
            <button
              className="btn-secondary"
              onClick={() => {
                setOnlyIds(null);
                setRound((r) => r + 1);
              }}
            >
              New attempt (shuffled)
            </button>
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-3">
            <h3 className="text-base font-semibold">Review</h3>
            <div className="flex gap-1 rounded-lg bg-stone-100 p-0.5 text-xs">
              {[
                { id: 'review', label: `Needs review (${retryIds.length})` },
                { id: 'missed', label: `Missed (${missed.length})` },
                { id: 'flagged', label: `Flagged (${flaggedItems.length})` },
                { id: 'all', label: `All (${questions.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    reviewFilter === t.id ? 'bg-white text-ink-800 shadow-sm' : 'text-stone-500 hover:text-stone-800'
                  }`}
                  onClick={() => setReviewFilter(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {reviewItems.length > 0 ? (
            <div className="divide-y divide-stone-100">
              {reviewItems.map((m) => {
                const ok = answers[m.id] === m.answerIndex;
                const isFlagged = Boolean(flagged[m.id]);
                return (
                  <div key={m.id} className="px-5 py-4 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-medium text-stone-900">{m.question}</p>
                      <button
                        type="button"
                        onClick={() => toggleFlag(m.id)}
                        aria-pressed={isFlagged}
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          isFlagged ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-stone-200 text-stone-400 hover:text-stone-700'
                        }`}
                      >
                        <Flag className={`mr-1 inline h-3 w-3 ${isFlagged ? 'fill-amber-400 text-amber-600' : ''}`} />
                        {isFlagged ? 'Flagged' : 'Flag'}
                      </button>
                    </div>
                    {!ok ? (
                      <p className="mt-1.5 text-rose-700">
                        <XCircle className="mr-1 inline h-3.5 w-3.5" />
                        Your answer: {m.options[answers[m.id]] ?? '—'}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-emerald-700">
                        <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                        Your answer was correct
                      </p>
                    )}
                    <p className="text-emerald-700">
                      <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                      Correct: {m.options[m.answerIndex]}
                    </p>
                    {m.explanation && <p className="mt-1.5 text-stone-500">{m.explanation}</p>}
                    {onAskTutor && (
                      <button
                        type="button"
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-ink-700 hover:underline"
                        onClick={() =>
                          onAskTutor(
                            `Help me review this quiz question:\n\n${m.question}\nMy answer: ${m.options[answers[m.id]] ?? '—'}\nCorrect answer: ${m.options[m.answerIndex]}${m.explanation ? `\nExplanation: ${m.explanation}` : ''}`,
                          )
                        }
                      >
                        <MessagesSquare className="h-3.5 w-3.5" /> Ask Tutor about this
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="px-5 py-8 text-center text-sm text-stone-500">
              No items in this view — switch to “All” to inspect every question.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {onlyIds && (
        <div className="flex items-center justify-between rounded-xl border border-ink-200 bg-ink-50/60 px-3.5 py-2 text-xs text-ink-800">
          <span>Reviewing {questions.length} missed/flagged question{questions.length === 1 ? '' : 's'}</span>
          <button
            type="button"
            className="font-semibold hover:underline"
            onClick={() => {
              setOnlyIds(null);
              setRound((r) => r + 1);
            }}
          >
            Back to full quiz
          </button>
        </div>
      )}
      <QuestionCard
        q={q}
        chosen={chosen}
        onChoose={choose}
        onNext={next}
        nextLabel={index < questions.length - 1 ? 'Next question' : 'See results'}
        index={index}
        total={questions.length}
        eyebrow={onlyIds ? 'Review round' : undefined}
        score={score}
        flagged={Boolean(flagged[q.id])}
        onToggleFlag={() => toggleFlag(q.id)}
        onAskTutor={onAskTutor}
      />
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Active recall (cloze)                                                    */
/* ------------------------------------------------------------------------ */

function ClozeRecall({ items, results, onResult, onReset, jumpRequest, onConsumeJump, onAskTutor }) {
  const [filter, setFilter] = useState('all'); // 'all' | 'review'
  const [reviewIds, setReviewIds] = useState([]);
  const [flagged, setFlagged] = useState({}); // id → true
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState('');
  const [state, setState] = useState(null); // null | 'correct' | 'wrong' | 'revealed'
  const [showHint, setShowHint] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const handledJumpRef = useRef(null);

  const reviewItems = useMemo(
    () => items.filter((c) => !results[c.id]?.correct || flagged[c.id]),
    [items, results, flagged],
  );
  const visible = useMemo(
    () => (filter === 'review' ? items.filter((c) => reviewIds.includes(c.id)) : items),
    [filter, reviewIds, items],
  );

  // Apply deep-link jump from Mastery bar ("Recall correct") to unmastered items.
  useEffect(() => {
    if (!jumpRequest?.nonce || jumpRequest.nonce === handledJumpRef.current) return;
    if (jumpRequest.subMode !== 'cloze' || !jumpRequest.focusUnmastered) return;
    handledJumpRef.current = jumpRequest.nonce;
    const unmastered = items.filter((c) => !results[c.id]?.correct).map((c) => c.id);
    if (unmastered.length > 0) {
      setReviewIds(unmastered);
      setFilter('review');
    } else {
      setFilter('all');
    }
    setIndex(0);
    setShowSummary(false);
    onConsumeJump?.();
  }, [jumpRequest, items, results, onConsumeJump]);

  // Keep index bounded if filter list shrinks.
  useEffect(() => {
    if (index > visible.length - 1) setIndex(Math.max(0, visible.length - 1));
  }, [visible.length, index]);

  const item = visible[index];
  const correctCount = items.filter((c) => results[c.id]?.correct).length;
  const flaggedCount = items.filter((c) => flagged[c.id]).length;
  const missedCount = items.filter((c) => results[c.id] && !results[c.id].correct).length;

  useEffect(() => {
    setValue('');
    setState(null);
    setShowHint(false);
  }, [index, filter, item?.id]);

  const go = useCallback(
    (delta) => {
      if (!visible.length) return;
      setIndex((i) => (i + delta + visible.length) % visible.length);
    },
    [visible.length],
  );

  useEffect(() => {
    if (showSummary || !visible.length) return undefined;
    const onKey = (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        go(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSummary, visible.length, go]);

  if (!items.length) return <Empty text="No recall items were generated for this set." />;

  const toggleFlag = (id) =>
    setFlagged((prev) => {
      const next = { ...prev };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
    });

  const check = (e) => {
    e.preventDefault();
    if (!item) return;
    if (state) {
      if (index < visible.length - 1) setIndex(index + 1);
      else setShowSummary(true);
      return;
    }
    if (!value.trim()) return;
    const ok = isAnswerCorrect(value, item.answer);
    setState(ok ? 'correct' : 'wrong');
    onResult(item.id, ok);
  };

  const reveal = () => {
    if (!item) return;
    setState('revealed');
    onResult(item.id, false);
  };

  const headerCard = (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-stone-900">
          Recall score{' '}
          <span className="font-normal tabular-nums text-stone-400">
            · {correctCount}/{items.length} correct
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex rounded-lg bg-stone-100 p-0.5 text-xs">
            <button
              type="button"
              className={`rounded-md px-2 py-1 font-medium ${filter === 'all' ? 'bg-white text-ink-800 shadow-sm' : 'text-stone-500'}`}
              onClick={() => {
                setFilter('all');
                setShowSummary(false);
                setIndex(0);
              }}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              className={`rounded-md px-2 py-1 font-medium ${filter === 'review' ? 'bg-white text-ink-800 shadow-sm' : 'text-stone-500'}`}
              onClick={() => {
                setReviewIds(reviewItems.map((c) => c.id));
                setFilter('review');
                setShowSummary(false);
                setIndex(0);
              }}
            >
              Needs review ({reviewItems.length})
            </button>
          </div>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setShowSummary((s) => !s)}>
            <ClipboardCheck className="h-3.5 w-3.5" /> {showSummary ? 'Practice' : 'Summary'}
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => {
              if (window.confirm('Clear your recall results?')) {
                onReset();
                setFlagged({});
                setFilter('all');
                setShowSummary(false);
                setIndex(0);
              }
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
      </div>
      <ProgressBar value={correctCount / items.length} tone="green" size="sm" className="mt-2" />
      {visible.length > 0 && !showSummary && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Jump to item">
          {visible.map((c, i) => {
            const r = results[c.id];
            const isFlagged = Boolean(flagged[c.id]);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Item ${i + 1}${r ? (r.correct ? ', correct' : ', needs review') : ''}${isFlagged ? ', flagged' : ''}`}
                className={`relative h-7 w-7 rounded-md text-xs font-medium tabular-nums ring-1 ${
                  i === index ? 'ring-2 ring-ink-500' : 'ring-stone-200'
                } ${r?.correct ? 'bg-emerald-100 text-emerald-800' : r ? 'bg-rose-100 text-rose-800' : 'bg-white text-stone-500'}`}
              >
                {i + 1}
                {isFlagged && (
                  <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  if (showSummary) {
    const summaryItems = items.filter((c) => flagged[c.id] || (results[c.id] && !results[c.id].correct));
    return (
      <div className="space-y-4">
        {headerCard}
        <div className="card p-6 text-center sm:p-8">
          <Trophy className={`mx-auto mb-3 h-10 w-10 ${correctCount === items.length ? 'text-amber-500' : 'text-stone-300'}`} />
          <p className="font-serif text-4xl font-semibold text-stone-900">
            {correctCount}/{items.length}
          </p>
          <p className="mt-1 text-stone-600">
            {correctCount === items.length
              ? 'All recall items answered correctly!'
              : 'Review your missed and flagged recall items below.'}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs">
            <span className="pill">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {correctCount} correct
            </span>
            <span className="pill">
              <XCircle className="h-3.5 w-3.5 text-rose-600" /> {missedCount} missed
            </span>
            <span className="pill">
              <Flag className="h-3.5 w-3.5 text-amber-600" /> {flaggedCount} flagged
            </span>
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {reviewItems.length > 0 && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setReviewIds(reviewItems.map((c) => c.id));
                  setFilter('review');
                  setIndex(0);
                  setShowSummary(false);
                }}
              >
                <RotateCcw className="h-4 w-4" /> Practice {reviewItems.length} needing review
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setFilter('all');
                setIndex(0);
                setShowSummary(false);
              }}
            >
              Continue practicing
            </button>
          </div>
        </div>

        {summaryItems.length > 0 && (
          <div className="card divide-y divide-stone-100">
            <h3 className="px-5 py-3 text-base font-semibold">Flagged & missed items ({summaryItems.length})</h3>
            {summaryItems.map((c) => {
              const isFlagged = Boolean(flagged[c.id]);
              return (
                <div key={c.id} className="px-5 py-4 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium text-stone-900">{c.sentence.replace('_____', `【${c.answer}】`)}</p>
                    <button
                      type="button"
                      onClick={() => toggleFlag(c.id)}
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        isFlagged ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-stone-200 text-stone-400 hover:text-stone-700'
                      }`}
                    >
                      <Flag className={`mr-1 inline h-3 w-3 ${isFlagged ? 'fill-amber-400 text-amber-600' : ''}`} />
                      {isFlagged ? 'Flagged' : 'Flag'}
                    </button>
                  </div>
                  <p className="mt-1 text-emerald-700">
                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" /> Answer: {c.answer}
                  </p>
                  {onAskTutor && (
                    <button
                      type="button"
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-ink-700 hover:underline"
                      onClick={() =>
                        onAskTutor(
                          `Help me remember and understand this active recall concept:\n\n${c.sentence.replace('_____', `[${c.answer}]`)}\nAnswer: ${c.answer}`,
                        )
                      }
                    >
                      <MessagesSquare className="h-3.5 w-3.5" /> Ask Tutor about this
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (!item) {
    return (
      <div className="space-y-4">
        {headerCard}
        <div className="card p-10 text-center">
          <p className="font-serif text-lg text-stone-800">Nothing left to review here.</p>
          <p className="mt-1 text-sm text-stone-500">All recall items are answered correctly and unflagged.</p>
          <button
            type="button"
            className="btn-secondary mt-4"
            onClick={() => {
              setFilter('all');
              setIndex(0);
            }}
          >
            Show all items
          </button>
        </div>
      </div>
    );
  }

  const [before, after] = item.sentence.split('_____');
  const isFlagged = Boolean(flagged[item.id]);

  return (
    <div className="space-y-4">
      {headerCard}

      <form className="card p-5 sm:p-7" onSubmit={check}>
        <div className="mb-4 flex items-center justify-between gap-2 text-xs">
          <p className="font-medium uppercase tracking-wide text-stone-400">
            Fill in the blank{' '}
            <span className="font-normal tabular-nums text-stone-500">
              · {index + 1} of {visible.length}
            </span>
          </p>
          <button
            type="button"
            onClick={() => toggleFlag(item.id)}
            aria-pressed={isFlagged}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              isFlagged
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-stone-200 bg-white text-stone-500 hover:border-stone-300 hover:text-stone-800'
            }`}
          >
            <Flag className={`h-3 w-3 ${isFlagged ? 'fill-amber-400 text-amber-600' : ''}`} />
            {isFlagged ? 'Flagged' : 'Flag for review'}
          </button>
        </div>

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
        <div className="mt-2"><SourceReference reference={item.sourceRef} /></div>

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
              index < visible.length - 1 ? (
                <>
                  Next <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  Finish & review <ArrowRight className="h-4 w-4" />
                </>
              )
            ) : (
              'Check'
            )}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {!state && (
              <>
                <button type="button" className="btn-ghost btn-sm" onClick={() => setShowHint(true)} disabled={showHint}>
                  <Lightbulb className="h-3.5 w-3.5" /> {showHint ? item.hint : 'Hint'}
                </button>
                <button type="button" className="btn-ghost btn-sm" onClick={reveal}>
                  <Eye className="h-3.5 w-3.5" /> Reveal
                </button>
              </>
            )}
            {onAskTutor && (
              <button
                type="button"
                className="btn-ghost btn-sm text-ink-700 hover:bg-ink-50"
                onClick={() =>
                  onAskTutor(
                    `Help me understand this fill-in-the-blank concept:\n\n${item.sentence}${state ? `\nAnswer: ${item.answer}` : ''}`,
                  )
                }
              >
                <MessagesSquare className="h-3.5 w-3.5" /> Ask Tutor about this
              </button>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className="btn-ghost btn-sm px-2" onClick={() => go(-1)} aria-label="Previous recall item">
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="btn-ghost btn-sm px-2" onClick={() => go(1)} aria-label="Next recall item">
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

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

        <p className="mt-4 hidden text-center text-xs text-stone-400 sm:block">
          Keys: Enter to check / advance · ← → to navigate (outside input)
        </p>
      </form>
    </div>
  );
}

function Empty({ text }) {
  return <div className="card p-10 text-center text-stone-500">{text}</div>;
}
