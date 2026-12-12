import { useMemo, useRef, useState, useCallback } from 'react';
import { ArrowLeft, ArrowRight, RotateCcw, CheckCircle2, XCircle, ListChecks } from 'lucide-react';
import QuestionCard from './QuestionCard.jsx';
import { LevelBadge, DeltaBadge, ProgressReport } from './LearningBits.jsx';
import { topicProgress, learningProgress, pct } from '../../services/progress.js';
import { shuffle } from '../../services/textUtils.js';

export const SESSION_SIZE = 10;

/**
 * Choose the questions for one practice round: questions the learner missed
 * before first, then unseen ones, then ones they already know — so repeat
 * rounds target weak spots instead of replaying the same easy items.
 */
export function selectSession(topic, progress, size = SESSION_SIZE) {
  const seen = progress.topics?.[topic.id]?.seen || {};
  const weight = (q) => (seen[q.id] ? (seen[q.id].correct ? 1 : 3) : 2) + Math.random() * 0.9;
  const picked = [...topic.questions].sort((a, b) => weight(b) - weight(a)).slice(0, Math.min(size, topic.questions.length));
  return shuffle(picked);
}

/**
 * A practice run over one topic, or over every topic in turn (learning path).
 * Each finished topic is recorded immediately; the last screen shows the
 * full progress report.
 */
export default function TopicSession({ set, queue, mode, onRecord, onExit, onAskTutor }) {
  const [topics] = useState(() => queue.map((id) => set.reviewer.topics.find((t) => t.id === id)).filter(Boolean));
  const before = useRef(learningProgress(set));
  const [qi, setQi] = useState(0);
  const [questions, setQuestions] = useState(() => selectSession(topics[0], set.progress));
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [phase, setPhase] = useState('question'); // 'question' | 'result'
  const [results, setResults] = useState([]);

  const topic = topics[qi];
  const q = questions[idx];
  const chosen = q ? answers[q.id] : undefined;
  const score = questions.filter((x) => answers[x.id] === x.answerIndex).length;
  const isLast = qi === topics.length - 1;
  const lastResult = results.find((r) => r.topicId === topic.id);

  const choose = useCallback(
    (i) => {
      if (!q) return;
      setAnswers((a) => (a[q.id] !== undefined ? a : { ...a, [q.id]: i }));
    },
    [q],
  );

  const finish = useCallback(() => {
    const byDifficulty = { easy: [0, 0], medium: [0, 0], hard: [0, 0] };
    const correctById = {};
    questions.forEach((x) => {
      const ok = answers[x.id] === x.answerIndex;
      correctById[x.id] = ok;
      const d = byDifficulty[x.difficulty] ? x.difficulty : 'medium';
      byDifficulty[d][1] += 1;
      if (ok) byDifficulty[d][0] += 1;
    });
    const attempt = { score: questions.filter((x) => correctById[x.id]).length, total: questions.length, at: new Date().toISOString(), byDifficulty, correctById };

    // Level before / after (the stored progress updates asynchronously, so project it here).
    const prevRec = set.progress.topics?.[topic.id] || { attempts: [], seen: {} };
    const projected = {
      ...set.progress,
      topics: { ...set.progress.topics, [topic.id]: { attempts: [...prevRec.attempts, attempt], seen: { ...prevRec.seen, ...Object.fromEntries(questions.map((x) => [x.id, { correct: correctById[x.id], n: (prevRec.seen[x.id]?.n || 0) + 1 }])) } } },
    };
    const was = topicProgress(topic, set.progress);
    const now = topicProgress(topic, projected);

    onRecord(topic.id, attempt);
    setResults((r) => [
      ...r.filter((x) => x.topicId !== topic.id),
      { topicId: topic.id, title: topic.title, score: attempt.score, total: attempt.total, byDifficulty, was, now, missed: questions.filter((x) => !correctById[x.id]).map((x) => ({ ...x, picked: answers[x.id] })) },
    ]);
    setPhase('result');
  }, [questions, answers, set.progress, topic, onRecord]);

  const next = useCallback(() => {
    if (idx < questions.length - 1) setIdx((i) => i + 1);
    else finish();
  }, [idx, questions.length, finish]);

  const startTopic = (i) => {
    setQi(i);
    setQuestions(selectSession(topics[i], set.progress));
    setIdx(0);
    setAnswers({});
    setPhase('question');
  };

  const header = useMemo(
    () => (
      <div className="mb-4 flex items-center justify-between gap-3">
        <button className="btn-ghost btn-sm -ml-2" onClick={onExit}>
          <ArrowLeft className="h-4 w-4" /> All topics
        </button>
        {mode === 'path' && (
          <span className="pill">
            Topic {qi + 1} of {topics.length}
          </span>
        )}
      </div>
    ),
    [onExit, mode, qi, topics.length],
  );

  if (!topic || !questions.length) {
    return (
      <div className="card mx-auto max-w-3xl p-8 text-center text-stone-500">
        This topic has no questions yet.
        <div className="mt-4">
          <button className="btn-secondary" onClick={onExit}>
            Back to topics
          </button>
        </div>
      </div>
    );
  }

  /* ----------------------------- topic result ----------------------------- */
  if (phase === 'result' && lastResult) {
    const r = lastResult;
    const ratio = r.total ? r.score / r.total : 0;
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        {header}
        <div className="card p-6 text-center sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-stone-500">{topic.title}</p>
          <p className="mt-2 font-serif text-5xl font-semibold text-stone-900">
            {r.score}/{r.total}
          </p>
          <p className="mt-1 text-stone-600">
            {ratio >= 0.9 ? 'Excellent — this topic is solid.' : ratio >= 0.7 ? 'Good work — a few gaps to close.' : ratio >= 0.4 ? 'You’re getting there — review the misses below.' : 'Tough round — review the misses and try again.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm">
            <span className="text-stone-500">Topic level</span>
            <LevelBadge level={r.was.level} />
            <ArrowRight className="h-4 w-4 text-stone-400" />
            <LevelBadge level={r.now.level} />
            <DeltaBadge delta={r.now.score - r.was.score} />
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs text-stone-500">
            {Object.entries(r.byDifficulty)
              .filter(([, [, t]]) => t > 0)
              .map(([d, [c, t]]) => (
                <span key={d} className="rounded-md bg-stone-100 px-2 py-1 capitalize">
                  {d}: {c}/{t}
                </span>
              ))}
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {!isLast && (
              <button className="btn-primary" onClick={() => startTopic(qi + 1)}>
                Next topic: {topics[qi + 1].title} <ArrowRight className="h-4 w-4" />
              </button>
            )}
            <button className="btn-secondary" onClick={() => startTopic(qi)}>
              <RotateCcw className="h-4 w-4" /> Practise this topic again
            </button>
            <button className="btn-secondary" onClick={onExit}>
              <ListChecks className="h-4 w-4" /> All topics
            </button>
          </div>
        </div>

        {r.missed.length > 0 && (
          <div className="card divide-y divide-stone-100">
            <h3 className="px-5 py-3 text-base font-semibold">Review ({r.missed.length} missed)</h3>
            {r.missed.map((m) => (
              <div key={m.id} className="px-5 py-4 text-sm">
                <p className="font-medium text-stone-900">{m.question}</p>
                <p className="mt-1 text-rose-700">
                  <XCircle className="mr-1 inline h-3.5 w-3.5" />
                  Your answer: {m.options[m.picked] ?? '—'}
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

        {/* The very end of practice: how much progress has been made overall. */}
        {isLast && <ProgressReport set={set} before={before.current} results={results} />}
        {!isLast && results.length > 0 && (
          <p className="text-center text-xs text-stone-500">
            Overall so far: {pct(learningProgress(set).overall)} of the subject · your full progress report appears after the last topic.
          </p>
        )}
      </div>
    );
  }

  /* ------------------------------- question ------------------------------- */
  return (
    <div className="mx-auto max-w-3xl">
      {header}
      <QuestionCard
        key={`${topic.id}-${q.id}`}
        q={q}
        chosen={chosen}
        onChoose={choose}
        onNext={next}
        nextLabel={idx < questions.length - 1 ? 'Next question' : 'Finish topic'}
        index={idx}
        total={questions.length}
        eyebrow={topic.title}
        score={score}
        onAskTutor={onAskTutor}
      />
    </div>
  );
}
