import test from 'node:test';
import assert from 'node:assert/strict';
import { extractLocally } from '../src/services/localExtractor.js';
import { SAMPLE_SETS } from '../src/data/sampleSets.js';

test('extractLocally deterministically builds study guide, flashcards, quiz, cloze, and topics', () => {
  const sample = SAMPLE_SETS[0];
  const a = extractLocally(sample.text);
  const b = extractLocally(sample.text);

  assert.equal(a.studyGuide.summary, b.studyGuide.summary);
  assert.ok(a.studyGuide.summary.length > 40);
  assert.ok(a.studyGuide.glossary.length >= 3);
  assert.ok(a.flashcards.length >= 5);
  assert.ok(a.quiz.length >= 5);
  assert.ok(a.cloze.length >= 3);
  assert.ok(a.topics.length >= 2);
  a.quiz.forEach((q) => {
    assert.ok(q.options.length >= 2);
    assert.ok(q.answerIndex >= 0 && q.answerIndex < q.options.length);
  });
});
