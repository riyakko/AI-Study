import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, csvToStudyText, jsonToStudyText } from '../src/services/fileParser.js';

test('parseCsv handles quoted fields and escaped quotes', () => {
  const rows = parseCsv('Term,Definition\n"ATP","The ""energy currency"" of the cell, used everywhere."');
  assert.equal(rows.length, 2);
  assert.equal(rows[1][0], 'ATP');
  assert.equal(rows[1][1], 'The "energy currency" of the cell, used everywhere.');
});

test('csvToStudyText detects term/definition columns and headerless pairs', () => {
  const named = csvToStudyText('Term,Definition\nOsmosis,Diffusion of water across a membrane');
  assert.equal(named, 'Osmosis: Diffusion of water across a membrane');

  const headerless = csvToStudyText('Mitosis,Cell division producing two identical cells');
  assert.equal(headerless, 'Mitosis: Cell division producing two identical cells');
});

test('jsonToStudyText converts term/definition arrays into study lines', () => {
  const text = jsonToStudyText([
    { term: 'Enzyme', definition: 'A biological catalyst that speeds up chemical reactions.' },
    { term: 'Substrate', definition: 'The reactant molecule an enzyme acts upon.' },
  ]);
  assert.ok(text.includes('Enzyme: A biological catalyst'));
  assert.ok(text.includes('Substrate: The reactant molecule'));
});
