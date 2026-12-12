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

/** Schedule a card review using a small SM-2-style interval progression. */
export function scheduleCardReview(previous, rating, at = new Date().toISOString()) {
  const repetitions = rating === 'mastered' ? (previous?.repetitions || 0) + 1 : 0;
  let intervalDays = 1;
  if (rating === 'mastered' && repetitions === 2) intervalDays = 3;
  else if (rating === 'mastered' && repetitions > 2) intervalDays = Math.min(30, Math.max(1, (previous?.intervalDays || 1) * 2));
  const reviewedAt = new Date(at);
  const dueAt = new Date(reviewedAt.getTime() + intervalDays * 86400000).toISOString();
  return { dueAt, lastReviewedAt: reviewedAt.toISOString(), intervalDays, repetitions, lastRating: rating };
}

export function isCardDue(review, now = Date.now()) {
  if (!review?.dueAt) return true;
  const dueTime = Date.parse(review.dueAt);
  return !Number.isFinite(dueTime) || dueTime <= (now instanceof Date ? now.getTime() : now);
}

export function dueCardCount(cards, reviews = {}, now = Date.now()) {
  return cards.filter((card) => isCardDue(reviews[card.id], now)).length;
}

export function appendStudyActivity(activity, event = {}) {
  return [...(activity || []), { ...event, at: event.at || new Date().toISOString() }].slice(-500);
}

/** Seven-day study activity and practice accuracy, including legacy attempt records. */
export function progressTrend(set, dayCount = 7, now = new Date()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (dayCount - index - 1));
    return { date, label: date.toLocaleDateString(undefined, { weekday: 'short' }), events: 0, correct: 0, total: 0 };
  });
  const events = [...(set.progress.activity || [])];
  const eventKeys = new Set(events.map((event) => `${event.type}:${event.at}:${event.score ?? ''}:${event.total ?? ''}:${event.cardId || ''}:${event.topicId || ''}`));
  const addLegacy = (event) => {
    const key = `${event.type}:${event.at}:${event.score ?? ''}:${event.total ?? ''}:${event.cardId || ''}:${event.topicId || ''}`;
    if (event.at && !eventKeys.has(key)) {
      events.push(event);
      eventKeys.add(key);
    }
  };
  (set.progress.quizAttempts || []).forEach((attempt) => addLegacy({ ...attempt, type: 'quiz' }));
  Object.entries(set.progress.topics || {}).forEach(([topicId, topic]) =>
    (topic.attempts || []).forEach((attempt) => addLegacy({ ...attempt, type: 'topic', topicId })),
  );
  Object.entries(set.progress.cardReviews || {}).forEach(([cardId, review]) => {
    if (review.lastReviewedAt) addLegacy({ at: review.lastReviewedAt, type: 'card', cardId });
  });
  events.forEach((event) => {
    const timestamp = Date.parse(event.at);
    if (!Number.isFinite(timestamp)) return;
    const date = new Date(timestamp);
    date.setHours(0, 0, 0, 0);
    const day = days.find((item) => item.date.getTime() === date.getTime());
    if (!day) return;
    day.events += 1;
    if (event.type !== 'card' && Number.isFinite(event.score) && Number.isFinite(event.total)) {
      day.correct += event.score;
      day.total += event.total;
    }
  });
  return days.map((day) => ({
    ...day,
    accuracy: day.total ? day.correct / day.total : null,
    date: `${day.date.getFullYear()}-${String(day.date.getMonth() + 1).padStart(2, '0')}-${String(day.date.getDate()).padStart(2, '0')}`,
  }));
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Rolling two-attempt mastery history for each topic across the last N days. */
export function topicMasteryTrend(set, dayCount = 14, now = new Date()) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: dayCount }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (dayCount - index - 1));
    return { date: localDateKey(date), label: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
  });
  const firstDay = new Date(today);
  firstDay.setDate(today.getDate() - (dayCount - 1));
  firstDay.setHours(0, 0, 0, 0);
  const endDay = new Date(today);
  endDay.setHours(23, 59, 59, 999);

  const topics = (set.reviewer.topics || []).map((topic) => {
    const recent = [];
    const pointsByDay = new Map();
    const attempts = [...(set.progress.topics?.[topic.id]?.attempts || [])]
      .filter((attempt) => Number.isFinite(Date.parse(attempt.at)))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

    attempts.forEach((attempt) => {
      recent.push(ratio(attempt));
      if (recent.length > 2) recent.shift();
      const date = new Date(attempt.at);
      if (date >= firstDay && date <= endDay) {
        pointsByDay.set(localDateKey(date), recent.reduce((sum, score) => sum + score, 0) / recent.length);
      }
    });

    const current = topicProgress(topic, set.progress);
    return {
      topicId: topic.id,
      title: topic.title,
      score: current.score,
      points: days.flatMap((day, index) => (pointsByDay.has(day.date) ? [{ index, date: day.date, score: pointsByDay.get(day.date) }] : [])),
    };
  });
  return { days, topics };
}

export function nextStudyRecommendation(set) {
  const topic = learningProgress(set).nextUp;
  if (!topic) return null;
  let reason = 'This is your lowest-scoring topic. A quick round will help keep it fresh.';
  if (!topic.attempts) reason = 'Not started yet. Begin here to cover every topic.';
  else if (topic.score < 0.7) reason = `Recent mastery is ${pct(topic.score)}. Review this topic next.`;
  return { topicId: topic.topicId, title: topic.title, reason };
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
