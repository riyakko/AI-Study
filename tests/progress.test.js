import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProgress,
  scheduleCardReview,
  isCardDue,
  dueCardCount,
  topicMasteryTrend,
  findWeakSpots,
} from '../src/services/progress.js';

test('scheduleCardReview progresses SM-2-style intervals and resets on learning', () => {
  const t0 = '2026-01-01T00:00:00.000Z';
  const r1 = scheduleCardReview(null, 'mastered', t0);
  assert.equal(r1.repetitions, 1);
  assert.equal(r1.intervalDays, 1);

  const r2 = scheduleCardReview(r1, 'mastered', t0);
  assert.equal(r2.repetitions, 2);
  assert.equal(r2.intervalDays, 3);

  const r3 = scheduleCardReview(r2, 'mastered', t0);
  assert.equal(r3.repetitions, 3);
  assert.equal(r3.intervalDays, 6);

  const reset = scheduleCardReview(r3, 'learning', t0);
  assert.equal(reset.repetitions, 0);
  assert.equal(reset.intervalDays, 1);
});

test('isCardDue and dueCardCount respect due timestamps', () => {
  const now = Date.parse('2026-01-05T12:00:00.000Z');
  const cards = [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }];
  const reviews = {
    c1: { dueAt: '2026-01-04T00:00:00.000Z' },
    c2: { dueAt: '2026-01-09T00:00:00.000Z' },
  };
  assert.equal(isCardDue(reviews.c1, now), true);
  assert.equal(isCardDue(reviews.c2, now), false);
  assert.equal(isCardDue(undefined, now), true);
  assert.equal(dueCardCount(cards, reviews, now), 2);
});

test('computeProgress, topicMasteryTrend, and findWeakSpots roll up set metrics', () => {
  const set = {
    reviewer: {
      flashcards: [{ id: 'c1', front: 'A', back: 'B' }, { id: 'c2', front: 'C', back: 'D' }],
      quiz: [{ id: 'q1', question: 'Q?', options: ['x', 'y'], answerIndex: 0 }],
      cloze: [{ id: 'z1', sentence: '_____ is x', answer: 'x' }],
      topics: [{ id: 't1', title: 'Topic 1', questions: [{ id: 'tq1' }, { id: 'tq2' }] }],
    },
    progress: {
      cards: { c1: 'mastered', c2: 'learning' },
      cardReviews: {},
      quizAttempts: [{ score: 1, total: 1, at: '2026-01-05T10:00:00.000Z' }],
      quizAnswers: { q1: 1 },
      cloze: { z1: { correct: false, attempts: 1 } },
      topics: {
        t1: {
          attempts: [{ score: 1, total: 2, at: '2026-01-05T10:00:00.000Z' }],
          seen: { tq1: { correct: true, n: 1 }, tq2: { correct: false, n: 1 } },
        },
      },
      activity: [],
    },
  };

  const p = computeProgress(set);
  assert.equal(p.cardsMastered, 1);
  assert.equal(p.cardsLearning, 1);
  assert.equal(p.quizBest, 1);
  assert.equal(p.learning.overall, 0.5);

  const weak = findWeakSpots(set);
  assert.equal(weak.learningCards.length, 1);
  assert.equal(weak.missedQuiz.length, 1);
  assert.equal(weak.missedCloze.length, 1);
  assert.equal(weak.weakTopics.length, 1);

  const trend = topicMasteryTrend(set, 7, new Date('2026-01-05T12:00:00.000Z'));
  assert.equal(trend.topics[0].points.length, 1);
  assert.equal(trend.topics[0].points[0].score, 0.5);
});
