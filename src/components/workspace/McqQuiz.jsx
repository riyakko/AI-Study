import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, XCircle, RotateCcw, Trophy, Flag, MessagesSquare } from 'lucide-react';
import QuestionCard from './QuestionCard.jsx';
import { shuffle } from '../../services/textUtils.js';
import { pct } from '../../services/progress.js';

/** Multiple-choice practice quiz with flagging, targeted retries, and review filters. */
export default function McqQuiz({ quiz, attempts, savedAnswers, onFinished, jumpRequest, onConsumeJump, onAskTutor }) {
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

  if (!quiz.length) {
    return <div className="card p-10 text-center text-stone-500">No multiple-choice questions were generated for this set.</div>;
  }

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
          <span>
            Reviewing {questions.length} missed/flagged question{questions.length === 1 ? '' : 's'}
          </span>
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
