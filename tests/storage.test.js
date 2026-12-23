import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudySet, saveLibrary, loadLibrary, importStudySet, EXPORT_SCHEMA, EXPORT_VERSION } from '../src/services/storage.js';

function mockLocalStorage() {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  return mem;
}

test('storage offloads source text when storedInIdb is true while preserving references and citations', () => {
  const mem = mockLocalStorage();
  const set = createStudySet({
    source: {
      text: 'Mitosis produces two genetically identical daughter cells. Meiosis produces four gametes.',
      name: 'biology.pdf',
      type: 'pdf',
      references: [{ text: 'Mitosis produces two genetically identical daughter cells.', sourceName: 'biology.pdf', location: 'Page 1' }],
    },
    reviewer: {
      title: 'Cell Division',
      studyGuide: {
        summary: 'Mitosis and meiosis are forms of cell division.',
        summarySource: { sourceName: 'biology.pdf', location: 'Page 1', quote: 'Mitosis produces two genetically identical daughter cells.' },
        takeaways: [],
        sections: [],
        glossary: [],
        keyTerms: [],
      },
      flashcards: [
        {
          id: 'c1',
          front: 'Mitosis',
          back: 'Produces two identical daughter cells.',
          sourceRef: { sourceName: 'biology.pdf', location: 'Page 1', quote: 'Mitosis produces two genetically identical daughter cells.' },
        },
      ],
      quiz: [],
      cloze: [],
      topics: [],
    },
  });

  set.source.storedInIdb = true;
  const saved = saveLibrary({ sets: [set], activeId: set.id });
  assert.equal(saved.ok, true);

  const raw = JSON.parse(mem.get('ai-reviewer:library:v1'));
  assert.equal(raw.sets[0].source.text, '');
  assert.equal(raw.sets[0].source.references.length, 1);

  const loaded = loadLibrary();
  assert.equal(loaded.sets.length, 1);
  assert.equal(loaded.sets[0].source.references.length, 1);
  assert.equal(loaded.sets[0].reviewer.flashcards[0].sourceRef?.location, 'Page 1');
});

test('importStudySet validates schema and assigns a fresh set id', () => {
  const set = createStudySet({
    source: { text: 'Osmosis is water diffusion.', name: 'notes.txt', type: 'txt' },
    reviewer: {
      title: 'Osmosis',
      studyGuide: { summary: 'Water diffusion.', takeaways: [], sections: [], glossary: [], keyTerms: [] },
      flashcards: [{ id: 'c1', front: 'Osmosis', back: 'Water diffusion.' }],
      quiz: [],
      cloze: [],
      topics: [],
    },
  });
  const imported = importStudySet({ schema: EXPORT_SCHEMA, version: EXPORT_VERSION, set });
  assert.notEqual(imported.id, set.id);
  assert.equal(imported.title, 'Osmosis');
  assert.throws(() => importStudySet({ schema: 'wrong' }), /Parallax study-set export/);
});
