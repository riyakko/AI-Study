/**
 * Progress maths shared by the sidebar, workspace header and tutor.
 */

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

  // Overall = average of each mode that has content (flashcards weighted highest).
  const parts = [];
  if (cardsTotal) parts.push({ value: cardsMastered / cardsTotal, weight: 2 });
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
    overall,
  };
}

/** Items the learner is currently weak on — used by the tutor and weak-spot chips. */
export function findWeakSpots(set) {
  const { reviewer, progress } = set;
  const learningCards = reviewer.flashcards.filter((c) => progress.cards[c.id] === 'learning');
  const missedQuiz = reviewer.quiz.filter(
    (q) => progress.quizAnswers[q.id] !== undefined && progress.quizAnswers[q.id] !== q.answerIndex,
  );
  const missedCloze = reviewer.cloze.filter((c) => progress.cloze[c.id] && !progress.cloze[c.id].correct);
  return { learningCards, missedQuiz, missedCloze, total: learningCards.length + missedQuiz.length + missedCloze.length };
}

export function pct(value) {
  return `${Math.round(value * 100)}%`;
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
