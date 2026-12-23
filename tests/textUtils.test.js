import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeText,
  splitSentences,
  isAnswerCorrect,
  levenshtein,
  keywordOverlap,
  stem,
  toBlocks,
} from '../src/services/textUtils.js';

test('normalizeText collapses spaces and normalises line endings', () => {
  assert.equal(normalizeText('  Hello   world\r\n\r\n\r\nNext\tline  '), 'Hello world\n\nNext line');
});

test('splitSentences respects common abbreviations', () => {
  const sentences = splitSentences('Dr. Smith studied cells, e.g. neurons. They fire rapidly!');
  assert.equal(sentences.length, 2);
  assert.equal(sentences[0], 'Dr. Smith studied cells, e.g. neurons.');
  assert.equal(sentences[1], 'They fire rapidly!');
});

test('isAnswerCorrect ignores case, articles, plurals, and minor typos', () => {
  assert.equal(isAnswerCorrect('the mitochondria', 'Mitochondria'), true);
  assert.equal(isAnswerCorrect('enzymes', 'enzyme'), true);
  assert.equal(isAnswerCorrect('photosynthesi', 'photosynthesis'), true);
  assert.equal(isAnswerCorrect('osmosis', 'mitosis'), false);
});

test('levenshtein and keywordOverlap compute expected distances and overlap', () => {
  assert.equal(levenshtein('kitten', 'sitting'), 3);
  assert.ok(keywordOverlap('diffusion of water across a membrane', 'The diffusion of water across a semipermeable membrane') >= 0.7);
  assert.equal(stem('running'), 'runn');
});

test('toBlocks parses headings, bullets, and paragraphs', () => {
  const blocks = toBlocks('# Cell Biology\n\n- ATP powers cells\n- DNA stores information\n\nCells divide by mitosis.');
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].text, 'Cell Biology');
  assert.equal(blocks[1].type, 'bullet');
  assert.equal(blocks[3].type, 'para');
  assert.equal(blocks[3].section, 'Cell Biology');
});
