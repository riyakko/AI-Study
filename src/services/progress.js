/**
 * Progress maths shared by the sidebar, workspace header, learning view and tutor.
 */

/* ------------------------------------------------------------------------ */
/* Topic learning progress                                                  */
/* ------------------------------------------------------------------------ */

export const LEVELS = [
  { id: 'new', label: 'Not started', min: -1, tone: 'stone' },
  { id: 'beginner', label: 'Beginner', min: 0, tone: 'rose' },
  { id: 'developing', label: 'Developing', min: 0.4, tone: 'amber' },
  { id: 'proficient', label: 'Proficient', min: 0.7, tone: 'ink' },
  { id: 'mastered', label: 'Mastered', min: 0.9, tone: 'green' },
];

export function levelFor(score, attempts) {
  if (!attempts) return LEVELS[0];
  return [...LEVELS].reverse().find((l) => l.min <= score && l.id !== 'new') || LEVELS[1];
}

const ratio = (a) => (a && a.total ? a.score / a.total : 0);

/**
 * Learning progress for one topic.
 * `score` is the average of the last two attempts, so it moves with improvement
 * but one lucky/unlucky try doesn't define it.
 */
export function topicProgress(topic, progress) {
  const rec = progress.topics?.[topic.id] || { attempts: [], seen: {} };
  const attempts = rec.attempts || [];
  const recent = attempts.slice(-2);
  const score = recent.length ? recent.reduce((s, a) => s + ratio(a), 0) / recent.length : 0;
  const last = attempts[attempts.length - 1] || null;
  const prev = attempts.length > 1 ? attempts[attempts.length - 2] : null;
  const first = attempts[0] || null;
  const seenIds = Object.keys(rec.seen || {}).filter((id) => topic.questions.some((q) => q.id === id));
  const correctIds = seenIds.filter((id) => rec.seen[id].correct);
  return {
    topicId: topic.id,
    title: topic.title,
    bankSize: topic.questions.length,
    attempts: attempts.length,
    score,
    best: attempts.reduce((b, a) => Math.max(b, ratio(a)), 0),
    last: last ? ratio(last) : null,
    previous: prev ? ratio(prev) : null,
    first: first ? ratio(first) : null,
    change: last && prev ? ratio(last) - ratio(prev) : null,
    seen: seenIds.length,
    secure: correctIds.length,
    level: levelFor(score, attempts.length),
  };
}

/** Roll-up across every topic of a set. */
export function learningProgress(set) {
  const topics = set.reviewer.topics || [];
  const items = topics.map((t) => topicProgress(t, set.progress));
  const started = items.filter((i) => i.attempts > 0);
  return {
    items,
    topicCount: items.length,
    started: started.length,
    mastered: items.filter((i) => i.level.id === 'mastered').length,
    // Untouched topics count as 0, so the bar shows progress through the WHOLE subject.
    overall: items.length ? items.reduce((s, i) => s + i.score, 0) / items.length : 0,
    totalAttempts: items.reduce((s, i) => s + i.attempts, 0),
    weakest: [...started].sort((a, b) => a.score - b.score)[0] || null,
    nextUp: items.find((i) => i.attempts === 0) || [...started].sort((a, b) => a.score - b.score)[0] || null,
  };
}

/* ------------------------------------------------------------------------ */
/* Whole-set progress                                                       */
/* ------------------------------------------------------------------------ */

export function computeProgress(set) {
  const { reviewer, progress } = set;
  const cardsTotal = reviewer.flashcards.length;
  const cardsMastered = reviewer.flashcards.filter((c) => progress.cards[c.id] === 'mastered').length;
  const cardsLearning = reviewer.flashcards.filter((c) => progress.cards[c.id] === 'learning').length;

  const attempts = progress.quizAttempts || [];
  const quizBest = attempts.reduce((best, a) => Math.max(best, a.total ? a.score / a.total : 0), 0);
  const quizLast = attempts.length ? attempts[attempts.length - 1] : null;

  const clozeTotal = reviewer.cloze.length;
  const clozeCorrect = reviewer.cloze.filter((c) => progress.cloze[c.id]?.correct).length;

  const learning = learningProgress(set);

  const parts = [];
  if (cardsTotal) parts.push({ value: cardsMastered / cardsTotal, weight: 2 });
  if (learning.topicCount) parts.push({ value: learning.overall, weight: 3 });
  if (reviewer.quiz.length) parts.push({ value: quizBest, weight: 1 });
  if (clozeTotal) parts.push({ value: clozeCorrect / clozeTotal, weight: 1 });
  const weightSum = parts.reduce((s, p) => s + p.weight, 0);
  const overall = weightSum ? parts.reduce((s, p) => s + p.value * p.weight, 0) / weightSum : 0;

  return {
    cardsTotal,
    cardsMastered,
    cardsLearning,
    cardsUnseen: cardsTotal - cardsMastered - cardsLearning,
    cardMastery: cardsTotal ? cardsMastered / cardsTotal : 0,
    quizAttempts: attempts.length,
    quizBest,
    quizLast,
    clozeTotal,
    clozeCorrect,
    learning,
    overall,
  };
}

/** Items the learner is currently weak on — used by the tutor and weak-spot chips. */
export function findWeakSpots(set) {
  const { reviewer, progress } = set;
  const learningCards = reviewer.flashcards.filter((c) => progress.cards[c.id] === 'learning');
  const missedQuiz = reviewer.quiz.filter((q) => progress.quizAnswers[q.id] !== undefined && progress.quizAnswers[q.id] !== q.answerIndex);
  const missedCloze = reviewer.cloze.filter((c) => progress.cloze[c.id] && !progress.cloze[c.id].correct);
  const weakTopics = learningProgress(set)
    .items.filter((i) => i.attempts > 0 && i.score < 0.7)
    .sort((a, b) => a.score - b.score);
  return {
    learningCards,
    missedQuiz,
    missedCloze,
    weakTopics,
    total: learningCards.length + missedQuiz.length + missedCloze.length + weakTopics.length,
  };
}

export function pct(value) {
  return `${Math.round((value || 0) * 100)}%`;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}
